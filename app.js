import { getAllChats, getChat, putChat, removeChat, getSettings, putSettings, clearAllChats } from "./db.js";
import { listGeminiModels, streamGemini } from "./gemini.js";
import { gateway, signOut, currentUser, syncPull, syncPush, reportEvent, supabase, exchangeAuthHandoff } from "./cloud.js";
const $ = (s) => document.querySelector(s);
const APP_VERSION = "1.4.3";
const LATEST_RELEASE_API = "https://api.github.com/repos/Abolfazlsoltan/AI/releases/tags/android-latest";
const defaults = {provider:"abliterated",temperature:.7,thinking:false,reasoningEffort:"medium",systemPrompt:"تو یک دستیار هوشمند، دقیق، صمیمی و قابل‌اعتماد هستی. به زبان کاربر پاسخ بده. پاسخ‌ها را روشن و کاربردی بنویس و اگر مطمئن نیستی صادقانه بگو.",theme:"dark",cloudSync:true};
const state={chats:[],activeId:null,chat:null,settings:{},attachments:[],editingMessageId:null,controller:null,webSearch:false,webllm:null,webllmModel:null,puterPromise:null,recognition:null,streaming:false,user:null,authCallbackBusy:false};
let draftSaveTimer=null,streamSaveTimer=null;
const uid=()=>crypto.randomUUID?.()||"nava-"+Date.now()+"-"+Math.random().toString(16).slice(2);
const time=(v)=>new Intl.DateTimeFormat("fa-IR",{hour:"2-digit",minute:"2-digit"}).format(new Date(v||Date.now()));
const titleOf=(v)=>{v=(v||"گفتگوی جدید").replace(/\s+/g," ").trim();return v.length>39?v.slice(0,39)+"…":v||"گفتگوی جدید"};
const esc=(v)=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function inlineMD(v){
 let s=esc(v).replace(/\n/g,"<br>").replace(/\x60([^\x60]+)\x60/g,"<code>$1</code>").replace(/\*\*([^*]+)\*\*/g,"<strong>$1</strong>").replace(/__([^_]+)__/g,"<strong>$1</strong>").replace(/~~([^~]+)~~/g,"<del>$1</del>");
 s=s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,(_,label,rawUrl)=>{
  const candidate=String(rawUrl).replace(/&amp;/g,"&");
  try{const parsed=new URL(candidate);if(!["http:","https:"].includes(parsed.protocol))return label;return '<a href="'+esc(parsed.href)+'" target="_blank" rel="noopener noreferrer">'+label+"</a>";}catch{return label;}
 });
 return s;
}
function highlightCode(code,language){
 const lang=String(language||"").toLowerCase().replace(/[^a-z0-9_+-]/g,"");
 if(["html","htm","xml","svg","jsx","tsx","vue"].includes(lang)){
  return esc(String(code)).replace(/&lt;\/?[A-Za-z][\s\S]*?&gt;/g,token=>'<span class="tok-tag">'+token.replace(/(&quot;[^&]*?&quot;|&#39;[^&]*?&#39;)/g,'<span class="tok-string">$1</span>')+"</span>");
 }
 const sets={
  python:"def class return if elif else for while import from as try except finally with async await True False None lambda pass break continue in is and or not raise yield global nonlocal assert",
  py:"def class return if elif else for while import from as try except finally with async await True False None lambda pass break continue in is and or not raise yield global nonlocal assert",
  javascript:"const let var function return if else for while new class extends import export from async await try catch throw true false null undefined this typeof switch case break continue",
  js:"const let var function return if else for while new class extends import export from async await try catch throw true false null undefined this typeof switch case break continue",
  typescript:"const let var function return if else for while new class extends import export from async await try catch throw true false null undefined this typeof interface type enum implements public private readonly",
  ts:"const let var function return if else for while new class extends import export from async await try catch throw true false null undefined this typeof interface type enum",
  css:"@media @import @font-face important inherit initial unset display flex grid block none position relative absolute fixed sticky color background margin padding border width height",
  json:"true false null",
  bash:"if then else fi for do done function case esac export local echo cd",
  sql:"select from where join left right inner outer on as insert into values update set delete create table drop alter group by order limit"
 };
 const keywords=new Set((sets[lang]||sets.javascript).split(/\s+/));
 const token=/\/\*[\s\S]*?\*\/|\/\/[^\n]*|#[^\n]*|"""[\s\S]*?"""|'''[\s\S]*?'''|"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|\x60(?:\\.|[^\x60\\])*\x60|\b\d+(?:\.\d+)?\b|[A-Za-z_$][\w$]*/g;
 let out="",last=0,match;
 while((match=token.exec(String(code)))){
  out+=esc(String(code).slice(last,match.index));
  const value=match[0];let cls="";
  if(value.startsWith("//")||value.startsWith("#")||value.startsWith("/*"))cls="tok-comment";
  else if(value.startsWith('"')||value.startsWith("'")||value.startsWith("\x60")||value.startsWith('"""')||value.startsWith("'''"))cls="tok-string";
  else if(/^\d/.test(value))cls="tok-number";
  else if(keywords.has(value))cls="tok-keyword";
  out+=cls?'<span class="'+cls+'">'+esc(value)+"</span>":esc(value);
  last=token.lastIndex;
 }
 return out+esc(String(code).slice(last));
}
function markdown(source){
 const blocks=[];let text=String(source||"").replace(/\r\n/g,"\n");
 text=text.replace(/\x60{3}([\w.+-]*)[ \t]*\n([\s\S]*?)\x60{3}/g,(_,lang,code)=>{blocks.push({lang:lang||"text",code});return "\u0000CODE"+(blocks.length-1)+"\u0000";});
 const out=[];let p=[],items=[],kind=null;
 const fp=()=>{if(p.length){out.push("<p>"+inlineMD(p.join("\n"))+"</p>");p=[];}};
 const fl=()=>{if(items.length){out.push("<"+kind+">"+items.map(x=>"<li>"+inlineMD(x)+"</li>").join("")+"</"+kind+">");items=[];kind=null;}};
 const lines=text.split("\n");
 const cells=line=>line.trim().replace(/^\||\|$/g,"").split("|").map(x=>x.trim());
 for(let i=0;i<lines.length;i++){
  const raw=lines[i],t=raw.trim(),m=t.match(/^\u0000CODE(\d+)\u0000$/);
  if(m){
   fp();fl();const b=blocks[+m[1]],lang=String(b.lang||"text").toLowerCase().replace(/[^a-z0-9_+-]/g,"")||"text";
   const ext=({python:"py",javascript:"js",typescript:"ts",html:"html",css:"css",json:"json",bash:"sh",sql:"sql",java:"java",kotlin:"kt"})[lang]||lang;
   out.push('<pre class="code-block" data-language="'+esc(lang)+'"><div class="code-head"><span>'+esc(b.lang||"text")+'</span><div class="code-actions"><button class="code-action" type="button" data-action="copy-code">کپی</button><button class="code-action" type="button" data-action="download-code" data-ext="'+esc(ext)+'">دانلود</button></div></div><code class="language-'+esc(lang)+'">'+highlightCode(b.code,lang)+'</code></pre>');
   continue;
  }
  if(t.includes("|")&&i+1<lines.length&&/^\s*\|?[\s:|-]+\|?\s*$/.test(lines[i+1])&&cells(lines[i+1]).length>1){
   fp();fl();const heads=cells(raw),rows=[];i+=2;
   while(i<lines.length&&lines[i].trim().includes("|")){rows.push(cells(lines[i]));i++;}
   i--;
   const head="<thead><tr>"+heads.map(x=>"<th>"+inlineMD(x)+"</th>").join("")+"</tr></thead>";
   const body=rows.length?"<tbody>"+rows.map(row=>"<tr>"+heads.map((_,j)=>"<td>"+inlineMD(row[j]||"")+"</td>").join("")+"</tr>").join("")+"</tbody>":"";
   out.push('<div class="table-wrap"><table class="md-table">'+head+body+"</table></div>");
   continue;
  }
  if(!t){fp();fl();continue;}
  const h=t.match(/^(#{1,3})\s+(.+)$/),li=t.match(/^[-*+]\s+(.+)$/),ol=t.match(/^\d+[.)]\s+(.+)$/);
  if(h){fp();fl();const n=h[1].length;out.push("<h"+n+">"+inlineMD(h[2])+"</h"+n+">");continue;}
  if(li||ol){fp();const k=li?"ul":"ol";if(kind&&kind!==k)fl();kind=k;items.push((li||ol)[1]);continue;}
  if(t.startsWith(">")){fp();fl();out.push("<blockquote>"+inlineMD(t.replace(/^>\s?/,""))+"</blockquote>");continue;}
  if(/^---+$/.test(t)){fp();fl();out.push("<hr>");continue;}
  fl();p.push(raw.trimEnd());
 }
 fp();fl();return out.join("");
}
function typesetMath(root){
 if(!root||!window.MathJax?.typesetPromise)return;
 window.MathJax.typesetClear?.([root]);
 window.MathJax.typesetPromise([root]).catch(()=>{});
}
function toast(msg,error=false){const n=document.createElement("div");n.className="toast"+(error?" error":"");n.textContent=msg;$("#toast-region").append(n);setTimeout(()=>n.remove(),3400);}
const providerName=()=>({abliterated:"Kitani · مدل Abliterated"}[state.settings.provider]||"مدل Abliterated");
function configured(){return state.settings.provider==="abliterated";}
function connectionUI(){
 const s=state.settings,ready=configured()&&!!state.user,automatic=false,model=s.kitaniModel||"qwen/qwen4-35b-a3b-abliterated";
 $("#connection-dot").classList.toggle("ready",ready);$("#connection-label").textContent=ready?providerName()+" آماده":"حساب متصل نیست";
 $("#connection-subtitle").textContent=automatic?"مدل و موتور بر اساس دسترسی دستگاه انتخاب می‌شود":ready?"آمادهٔ دریافت پیام":"برای استفاده، از منوی پروفایل وارد شو";
 $("#topbar-model").textContent=providerName()+" · "+(model||"مدل پیش‌فرض");
}
async function saveChat(chat=state.chat){if(!chat||chat._deleted)return;chat.updatedAt=Date.now();await putChat(chat);state.chats=await getAllChats();historyUI();if(chat.messages?.length)syncPush(chat).catch(()=>{});}
function snapshotDraft(chat=state.chat){if(!chat)return;chat.draft=$("#prompt-input").value||"";chat.draftAttachments=(state.attachments||[]).map(x=>({...x}));}
function scheduleDraftSave(){if(!state.chat)return;const target=state.chat;snapshotDraft(target);clearTimeout(draftSaveTimer);draftSaveTimer=setTimeout(()=>{const exists=state.chats.some(item=>item.id===target.id);if(exists||target.messages?.length||target.draft||target.draftAttachments?.length)saveChat(target).catch(()=>toast("ذخیرهٔ پیش‌نویس ناموفق بود.",true));},350);}
async function persistCurrentDraft(){if(!state.chat)return;snapshotDraft(state.chat);clearTimeout(draftSaveTimer);const exists=state.chats.some(item=>item.id===state.chat.id);if(exists||state.chat.messages?.length||state.chat.draft||state.chat.draftAttachments?.length)await saveChat(state.chat);}
function restoreDraft(chat){$("#prompt-input").value=chat?.draft||"";state.attachments=(chat?.draftAttachments||[]).map(x=>({...x}));drawAttachments();resizePrompt();}
function historyUI(filter=""){
 const root=$("#chat-list"),q=filter.trim().toLowerCase(),items=state.chats.filter(c=>!q||(c.title||"").toLowerCase().includes(q)||(c.messages||[]).some(m=>(m.content||"").toLowerCase().includes(q)));
 $("#history-count").textContent=new Intl.NumberFormat("fa-IR").format(items.length);root.replaceChildren();
 if(!items.length){const e=document.createElement("div");e.className="empty-history";e.textContent=q?"گفتگویی پیدا نشد.":"هنوز گفتگویی نداری.";root.append(e);return;}
 const now=new Date(),groups=new Map();
 for(const c of items){const d=new Date(c.updatedAt||c.createdAt||Date.now());let k="قدیمی‌تر";if(d.toDateString()===now.toDateString())k="امروز";else{const y=new Date(now);y.setDate(y.getDate()-1);if(d.toDateString()===y.toDateString())k="دیروز";else if(d.getMonth()===now.getMonth()&&d.getFullYear()===now.getFullYear())k="این ماه";}if(!groups.has(k))groups.set(k,[]);groups.get(k).push(c);}
 for(const [label,chats] of groups){const h=document.createElement("div");h.className="history-date";h.textContent=label;root.append(h);for(const c of chats){const b=document.createElement("button");b.className="history-item"+(c.id===state.activeId?" active":"");b.type="button";b.dataset.chatId=c.id;b.innerHTML='<svg viewBox="0 0 24 24"><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l-2 2v-9.5A7.5 7.5 0 0 1 10.5 4H12"/></svg><span class="history-item-title"></span><span class="history-delete" data-action="delete-chat" title="حذف گفتگو"><svg viewBox="0 0 24 24"><path d="M4 7h16m-10 4v6m4-6v6M6 7l1 14h10l1-14M9 7V4h6v3"/></svg></span>';b.querySelector(".history-item-title").textContent=c.title||"گفتگوی جدید";b.querySelector(".history-delete").dataset.chatId=c.id;root.append(b);}}
}
function scrollBottom(smooth=true,force=false){requestAnimationFrame(()=>{const el=$("#chat-scroll");const near=el.scrollHeight-el.scrollTop-el.clientHeight<140;if(force||near)el.scrollTo({top:el.scrollHeight,behavior:smooth?"smooth":"auto"});});}
function messageNode(m){
 const article=document.createElement("article");article.className="message "+m.role;article.dataset.messageId=m.id;
 const avatar=document.createElement("div");avatar.className="message-avatar";avatar.textContent=m.role==="user"?"تو":"N";
 const main=document.createElement("div");main.className="message-main";
 const role=document.createElement("div");role.className="message-role";const who=document.createElement("span");who.textContent=m.role==="user"?"شما":"Nava AI";const t=document.createElement("time");t.textContent=time(m.createdAt);role.append(who,t);main.append(role);
 if(m.attachments?.length){const wrap=document.createElement("div");wrap.className="message-attachments";for(const f of m.attachments){const el=document.createElement("div");el.className="message-attachment";if(f.mimeType?.startsWith("image/")&&f.dataUrl){const im=document.createElement("img");im.src=f.dataUrl;im.alt=f.name;el.append(im);}else{el.innerHTML='<svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/></svg>';const n=document.createElement("span");n.textContent=f.name;el.append(n);}wrap.append(el);}main.append(wrap);}
 if(m.reasoning){const details=document.createElement("details");details.className="reasoning-block";const summary=document.createElement("summary");summary.textContent="تفکر مدل";const reasoning=document.createElement("div");reasoning.className="reasoning-content";reasoning.innerHTML=m.streaming?esc(m.reasoning):markdown(m.reasoning);details.append(summary,reasoning);main.append(details);}const body=document.createElement("div");body.className="message-content";if(m.streaming)body.textContent=m.content||"";else if(m.role==="assistant")body.innerHTML=markdown(m.content);else body.textContent=m.content||"";main.append(body);if(m.sources?.length){const list=document.createElement("div");list.className="message-sources";const label=document.createElement("span");label.textContent="منابع جستجو";list.append(label);for(const source of m.sources){const a=document.createElement("a");a.href=source.url;a.target="_blank";a.rel="noopener noreferrer";a.textContent=source.title;a.title=source.url;list.append(a);}main.append(list);}
 if(m.error){const e=document.createElement("div");e.className="message-error";e.textContent=m.error;main.append(e);}
 if(m.cancelled){const e=document.createElement("div");e.className="message-cancelled";e.textContent="پاسخ متوقف شد.";main.append(e);}
 if(!m.streaming){const tools=document.createElement("div");tools.className="message-tools";const actions=m.role==="assistant"?["copy","regenerate"]:["copy","edit"];for(const action of actions){const b=document.createElement("button");b.type="button";b.dataset.action=action;b.dataset.messageId=m.id;b.title=action==="copy"?"کپی":action==="edit"?"ویرایش":"تولید دوباره";b.setAttribute("aria-label",b.title);b.innerHTML=action==="copy"?'<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>':action==="edit"?'<svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg>':'<svg viewBox="0 0 24 24"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.5 9A7 7 0 0 1 18 6l2 6M4 12l2 6a7 7 0 0 0 12.5-3"/></svg>';tools.append(b);}main.append(tools);}
 article.append(avatar,main);return article;
}
function renderChat(){
 const root=$("#messages");root.replaceChildren();const arr=state.chat?.messages||[];$("#welcome").hidden=arr.length>0;
 arr.forEach(m=>root.append(messageNode(m)));$("#topbar-title").textContent=state.chat?.title||"گفتگوی جدید";historyUI($("#history-search").value);typesetMath(root);scrollBottom(true,true);
}
async function newChat(){await persistCurrentDraft();if(state.streaming)stop();state.editingMessageId=null;state.attachments=[];state.chat={id:uid(),title:"گفتگوی جدید",messages:[],createdAt:Date.now(),updatedAt:Date.now(),draft:"",draftAttachments:[]};state.activeId=state.chat.id;restoreDraft(state.chat);historyUI();renderChat();closeSidebar();$("#prompt-input").focus();}
async function openChat(id){if(state.activeId===id)return;await persistCurrentDraft();if(state.streaming)stop();state.editingMessageId=null;const c=await getChat(id);if(!c)return;state.chat=c;state.activeId=id;restoreDraft(c);renderChat();closeSidebar();}
async function removeOne(id){if(!confirm("این گفتگو حذف شود؟"))return;clearTimeout(draftSaveTimer);if(state.activeId===id&&state.chat){state.chat._deleted=true;if(state.streaming)stop();clearTimeout(streamSaveTimer);streamSaveTimer=null;state.chat=null;state.activeId=null;state.attachments=[];$("#prompt-input").value="";}await removeChat(id);state.chats=await getAllChats();if(state.activeId===id||!state.activeId){if(state.chats[0])await openChat(state.chats[0].id);else await newChat();}else historyUI($("#history-search").value);}
function setBusy(on){state.streaming=on;$("#send-button").hidden=on;$("#stop-button").hidden=!on;$("#prompt-input").disabled=on;}
function stop(){if(!state.controller)return;state.controller.abort();}
function historyForAI(){return (state.chat?.messages||[]).filter(m=>!m.error&&(m.role!=="assistant"||m.content)).slice(-24).map(m=>({...m}));}
async function loadPuter(){
 if(window.puter?.ai?.chat)return window.puter;
 if(state.puterPromise)return state.puterPromise;
 state.puterPromise=new Promise((resolve,reject)=>{
  let script=document.querySelector('script[data-puter="1"]');
  const finish=()=>{clearTimeout(timer);if(window.puter?.ai?.chat)resolve(window.puter);else reject(new Error("کتابخانهٔ Puter بارگذاری شد اما رابط هوش مصنوعی در دسترس نیست."));};
  const timer=setTimeout(()=>reject(new Error("بارگذاری Puter.js زمان‌بر شد؛ اینترنت را بررسی کن.")),20000);
  if(script?.dataset.loaded==="1"){finish();return;}
  if(!script){script=document.createElement("script");script.src="https://js.puter.com/v2/";script.async=true;script.dataset.puter="1";document.head.append(script);}
  script.addEventListener("load",()=>{script.dataset.loaded="1";finish();},{once:true});
  script.addEventListener("error",()=>{clearTimeout(timer);script.remove();reject(new Error("بارگذاری Puter.js ناموفق بود."));},{once:true});
  if(window.puter?.ai?.chat)finish();
 }).catch(e=>{state.puterPromise=null;throw e;});
 return state.puterPromise;
}
async function updatePuterAuthStatus(){
 const status=$("#puter-auth-status"),button=$("#puter-sign-in");
 if(!status||!button)return;
 const puter=window.puter;
 const signedIn=!!puter?.auth?.isSignedIn?.();
 status.textContent=!puter?"در حال آماده‌سازی سرویس Puter…":signedIn?"حساب Puter متصل است.": "برای استفاده از Puter، یک بار ورود و تأیید دسترسی لازم است.";
 button.hidden=signedIn;
 button.disabled=!puter?.auth?.signIn;
}
async function signInPuter(){
 const puter=window.puter;
 if(!puter?.auth?.signIn){toast("سرویس ورود Puter هنوز آماده نیست؛ چند لحظه بعد دوباره امتحان کن.",true);return;}
 const button=$("#puter-sign-in"),status=$("#puter-auth-status");
 button.disabled=true;status.textContent="پنجرهٔ ورود Puter را کامل کن…";
 try{
  await puter.auth.signIn({attempt_temp_user_creation:true});
  await updatePuterAuthStatus();
  toast("حساب Puter متصل شد. حالا می‌توانی پیام بفرستی.");
 }catch(error){
  status.textContent="ورود کامل نشد. پنجرهٔ ورود را ببند و دوباره تلاش کن.";
  toast(error?.msg||error?.message||"ورود به Puter ناموفق بود.",true);
 }finally{await updatePuterAuthStatus();}
}
function puterMessages(messages,s){const out=[];if(s.systemPrompt)out.push({role:"system",content:s.systemPrompt});for(const m of messages){let c=m.content||"";if(m.role==="user"&&m.attachments?.length)c+="\n[پیوست‌ها: "+m.attachments.map(f=>f.name).join("، ")+". برای تحلیل تصویر و PDF از Gemini استفاده کن.]";out.push({role:m.role==="assistant"?"assistant":"user",content:c});}return out;}
async function streamPuter(messages,s,signal,onChunk){
 const puter=await loadPuter();
 if(!puter.auth?.isSignedIn?.())throw new Error("برای جلوگیری از باز شدن ناخواستهٔ صفحهٔ ورود، ابتدا از تنظیمات برنامه یک بار به Puter وارد شو.");
 const resp=await puter.ai.chat(puterMessages(messages,s),{model:s.puterModel||"gemini-3.5-flash-lite",stream:true,temperature:Number(s.temperature),signal,tools:state.webSearch?[{type:"web_search"}]:undefined});
 if(!resp||typeof resp[Symbol.asyncIterator]!=="function")throw new Error("پاسخ جریانی Puter در دسترس نیست.");
 let all="";
 for await(const part of resp){
  if(signal.aborted)throw new DOMException("Aborted","AbortError");
  if(part?.type==="error")throw new Error(part.message||"خطای سرویس Puter");
  if(part?.type==="text"&&part.text){all+=part.text;onChunk(part.text);}
 }
 if(!all.trim())throw new Error("Puter پاسخی برنگرداند. مدل یا وضعیت اتصال حساب را بررسی کن.");
 return all;
}
async function streamWebLLM(messages,s,signal,onChunk,onProgress){
 if(!navigator.gpu)throw new Error("این مرورگر WebGPU را فعال نکرده است. WebLLM روی این دستگاه قابل اجرا نیست؛ از Puter یا Gemini استفاده کن.");
 if(state.webllm&&state.webllmModel===s.localModel)return runLocal();
 if(state.webllm){try{await state.webllm.unload();}catch{}state.webllm=null;state.webllmModel=null;}
 onProgress("در حال بررسی کارت گرافیک و آماده‌سازی WebGPU…");
 let adapter;
 try{adapter=await navigator.gpu.requestAdapter();}catch(error){throw new Error("بررسی WebGPU ناموفق بود: "+(error?.message||"خطای کارت گرافیک"));}
 if(!adapter)throw new Error("مرورگر WebGPU را نشان می‌دهد، اما کارت گرافیک سازگار پیدا نشد. در این دستگاه از Puter یا Gemini استفاده کن.");
 if(signal.aborted)throw new DOMException("Aborted","AbortError");
 onProgress("در حال بارگذاری موتور WebLLM…");
 let webllm;
 try{webllm=await import("https://esm.run/@mlc-ai/web-llm");}
 catch(error){throw new Error("بارگذاری کتابخانه WebLLM ناموفق بود. اینترنت یا دسترسی به CDN را بررسی کن. "+(error?.message||""));}
 onProgress("در حال آماده‌سازی مدل؛ دریافت فایل‌های مدل ممکن است در اولین اجرا چند دقیقه طول بکشد…");
 try{
  const engine=await webllm.CreateMLCEngine(s.localModel,{initProgressCallback:r=>{
   const raw=String(r?.text||"").trim();
   const percent=Number.isFinite(r?.progress)?" "+Math.round(r.progress*100)+"٪":"";
   let message=raw;
   if(/start to fetch params|fetch(ing)? params|download(ing)? params/i.test(raw))message="در حال دانلود وزن‌های مدل از اینترنت";
   else if(/fetch(ing)? tokenizer|tokenizer/i.test(raw))message="در حال دریافت واژه‌نامهٔ مدل";
   else if(/load(ing)? model|initializ/i.test(raw))message="در حال بارگذاری مدل روی کارت گرافیک";
   else if(!message)message="در حال آماده‌سازی مدل";
   onProgress(message+percent+"…");
  }});
  if(signal.aborted){try{await engine.unload();}catch{}throw new DOMException("Aborted","AbortError");}
  state.webllm=engine;state.webllmModel=s.localModel;
  onProgress("مدل آماده شد؛ در حال تولید پاسخ…");
 }catch(error){
  if(error?.name==="AbortError")throw error;
  throw new Error("آماده‌سازی مدل WebLLM کامل نشد. اتصال اینترنت، فضای خالی دستگاه و سازگاری WebGPU را بررسی کن. جزئیات: "+(error?.message||String(error)));
 }
 return runLocal();
 async function runLocal(){const list=[];if(s.systemPrompt)list.push({role:"system",content:s.systemPrompt});for(const m of messages){let c=m.content||"";if(m.attachments?.length)c+="\nپیوست‌ها: "+m.attachments.map(f=>f.name).join("، ");list.push({role:m.role==="assistant"?"assistant":"user",content:c});}
 const stream=await state.webllm.chat.completions.create({messages:list,temperature:Number(s.temperature),max_tokens:1200,stream:true});let all="";for await(const ch of stream){if(signal.aborted)break;const part=ch.choices?.[0]?.delta?.content||"";if(part){all+=part;onChunk(part);}}return all;}
}
async function streamLlmf(messages,s,signal,onChunk){
 const base=(s.llmfEndpoint||"").replace(/\/+$/,"");if(!base)throw new Error("آدرس endpoint را وارد کن.");const headers={"Content-Type":"application/json"};if(s.llmfKey)headers.Authorization="Bearer "+s.llmfKey;
 const list=[];if(s.systemPrompt)list.push({role:"system",content:s.systemPrompt});for(const m of messages){let c=m.content||"";if(m.attachments?.length)c+="\nپیوست‌ها: "+m.attachments.map(f=>f.name).join("، ");list.push({role:m.role==="assistant"?"assistant":"user",content:c});}
 const res=await fetch(base+"/chat/completions",{method:"POST",headers,signal,body:JSON.stringify({model:s.llmfModel||"auto",messages:list,stream:true,temperature:Number(s.temperature)})});
 if(!res.ok)throw new Error("Endpoint با کد "+res.status+" پاسخ داد. CORS و سرور را بررسی کن.");if(!res.body)throw new Error("پاسخ جریانی در دسترس نیست.");
 const rd=res.body.getReader(),dec=new TextDecoder();let buf="",all="";while(true){const {value,done}=await rd.read();if(done)break;buf+=dec.decode(value,{stream:true});const lines=buf.split(/\r?\n/);buf=lines.pop()||"";for(const line of lines){if(!line.startsWith("data:"))continue;const raw=line.slice(5).trim();if(!raw||raw==="[DONE]")continue;let obj;try{obj=JSON.parse(raw);}catch{continue;}if(obj.error)throw new Error(obj.error.message||"خطای llmf");const part=obj.choices?.[0]?.delta?.content||"";if(part){all+=part;onChunk(part);}}}rd.releaseLock();return all;
}
function kitaniErrorMessage(status,detail=""){
 const messages={400:"درخواست به Kitani معتبر نبود. متن، فایل پیوست یا تنظیمات مدل را بررسی کن.",401:"کلید API معتبر نیست یا منقضی شده است. کلید Kitani را دوباره بررسی کن.",402:"برای این درخواست اعتبار یا پرداخت لازم است. سهمیه و وضعیت حساب Kitani را بررسی کن.",403:"حساب یا کلید اجازهٔ استفاده از این مدل را ندارد.",404:"مدل یا مسیر API پیدا نشد. شناسهٔ مدل قفل‌شده را تغییر نده و وضعیت Kitani را بررسی کن.",413:"حجم درخواست یا پیوست بیش از حد مجاز است. فایل کوچک‌تری بفرست.",422:"پارامترهای درخواست با مدل سازگار نیستند. حالت تفکر را خاموش کن یا دوباره امتحان کن.",429:"محدودیت نرخ یا سهمیهٔ Kitani پر شده است. کمی بعد دوباره تلاش کن.",500:"سرور Kitani موقتاً دچار خطا شده است.",502:"درگاه سرویس Kitani پاسخ معتبر نداد.",503:"سرویس Kitani فعلاً در دسترس نیست.",504:"پاسخ مدل بیش از حد طول کشید. درخواست کوتاه‌تری بفرست."};
 return (messages[status]||("خطای Kitani (HTTP "+status+")."))+(detail?" جزئیات: "+detail:"");
}
async function searchWikipedia(query,signal){
 const q=String(query||"").trim().slice(0,180);
 if(!q)throw new Error("برای جستجو ابتدا متن پرسش را بنویس.");
 async function searchHost(host){
  const url="https://"+host+"/w/api.php?action=query&generator=search&gsrsearch="+encodeURIComponent(q)+"&gsrlimit=5&prop=extracts%7Cinfo&exintro=1&explaintext=1&inprop=url&format=json&origin=*";
  const response=await fetch(url,{signal,headers:{Accept:"application/json"}});
  if(!response.ok)throw new Error("پاسخ جستجوی زنده ناموفق بود (HTTP "+response.status+").");
  const payload=await response.json(),pages=Object.values(payload?.query?.pages||{}).sort((a,b)=>(a.index||0)-(b.index||0));
  return pages.filter(p=>p.extract).slice(0,4).map(p=>({title:p.title,url:p.fullurl||("https://"+host+"/wiki/"+encodeURIComponent(p.title.replace(/ /g,"_"))),extract:String(p.extract).replace(/\s+/g," ").slice(0,1150)}));
 }
 let results=await searchHost("fa.wikipedia.org");
 if(!results.length)results=await searchHost("en.wikipedia.org");
 if(!results.length)throw new Error("برای این پرسش نتیجه‌ای در دانشنامه پیدا نشد. عبارت دقیق‌تری امتحان کن.");
 return results;
}
async function streamAbliterated(messages,s,signal,onChunk,onReasoning,searchResults=[]){
 const headers={"Content-Type":"application/json"};
 const systemParts=[s.systemPrompt||""];
 if(searchResults.length)systemParts.push("نتایج جستجوی زندهٔ Wikipedia که در ادامه آمده‌اند، منابع محدود و قابل بررسی هستند. فقط از این منابع برای ادعاهای مبتنی بر جستجو استفاده کن؛ اگر کافی نیستند صریح بگو. در صورت ارجاع، عنوان و نشانی منبع را ذکر کن.\n"+searchResults.map((r,i)=>"["+String(i+1)+"] "+r.title+"\n"+r.extract+"\nSource: "+r.url).join("\n\n"));
 const list=[];if(systemParts.some(Boolean))list.push({role:"system",content:systemParts.filter(Boolean).join("\n\n")});
 for(const m of messages){
  let content=m.content||"";
  if(m.role==="user"&&m.attachments?.length){
   for(const attachment of m.attachments){
    if(attachment.text)content+="\n\n--- فایل "+attachment.name+" ---\n"+String(attachment.text).slice(0,24000);
    else content+="\n\n[فایل "+attachment.name+" در این نسخه قابل خواندن نیست.]";
   }
  }
  list.push({role:m.role==="assistant"?"assistant":"user",content});
 }
 const body={model:s.kitaniModel||"qwen/qwen4-35b-a3b-abliterated",messages:list,stream:true,temperature:Number(s.temperature),max_tokens:4096,reasoning_effort:s.thinking?(s.reasoningEffort||"medium"):"none"};
 let response;
 try{response=await gateway("chat",{messages,systemPrompt:s.systemPrompt,temperature:s.temperature,thinking:s.thinking,reasoningEffort:s.reasoningEffort,webSearch:state.webSearch},{signal});}
 catch(error){if(error?.name==="AbortError")throw error;throw new Error(error?.message||"ارتباط با درگاه Kitani برقرار نشد؛ اتصال اینترنت را بررسی کن.");}
 if(!response.ok){let detail="";try{const data=await response.json();detail=data?.error?.message||data?.message||"";}catch{}throw new Error(kitaniErrorMessage(response.status,detail));}
 if(!response.body)throw new Error("پاسخ زندهٔ سرویس Kitani در این دستگاه پشتیبانی نمی‌شود.");
 const reader=response.body.getReader(),decoder=new TextDecoder();let buffer="",all="";
 try{
  while(true){
   const {value,done}=await reader.read();if(done)break;
   buffer+=decoder.decode(value,{stream:true});
   const lines=buffer.split(/\r?\n/);buffer=lines.pop()||"";
   for(const line of lines){
    if(!line.startsWith("data:"))continue;
    const raw=line.slice(5).trim();if(!raw||raw==="[DONE]")continue;
    let event;try{event=JSON.parse(raw);}catch{continue;}
    if(event.error)throw new Error(event.error.message||"خطای جریانی Kitani");
    const delta=event.choices?.[0]?.delta||{};
    const reasoning=delta.reasoning_content||delta.reasoning||"";
    if(reasoning&&onReasoning)onReasoning(reasoning);
    const part=typeof delta.content==="string"?delta.content:"";
    if(part){all+=part;onChunk(part);}
   }
  }
 }finally{reader.releaseLock();}
 if(!all.trim())throw new Error("مدل Abliterated پاسخی برنگرداند. اعتبار، محدودیت درخواست یا در دسترس بودن مدل را بررسی کن.");
 return all;
}
function abortable(promise,signal){
 if(signal.aborted)return Promise.reject(new DOMException("Aborted","AbortError"));
 const aborted=new Promise((_,reject)=>signal.addEventListener("abort",()=>reject(new DOMException("Aborted","AbortError")),{once:true}));
 return Promise.race([promise,aborted]);
}
async function runAI(messages,assistant){
 const targetChat=state.chat,s=state.settings,controller=new AbortController();
 controller.timedOut=false;
 const requestTimeout=setTimeout(()=>{controller.timedOut=true;controller.abort();},120000);
 state.controller=controller;setBusy(true);renderChat();
 let body=$("#messages [data-message-id='"+assistant.id+"'] .message-content");
 let reasoningNode=null;
 assistant.reasoning=assistant.reasoning||"";
 const persistSoon=()=>{
  if(streamSaveTimer)return;
  streamSaveTimer=setTimeout(()=>{streamSaveTimer=null;saveChat(targetChat).catch(()=>{});},800);
 };
 const progress=t=>{if(body&&!assistant.content)body.textContent=t;};
 const chunk=t=>{
  if(controller.signal.aborted)return;
  assistant.content+=t;if(body)body.textContent=assistant.content;
  scrollBottom(false);persistSoon();
 };
 const reasoningChunk=t=>{
  if(controller.signal.aborted)return;
  assistant.reasoning=(assistant.reasoning||"")+t;
  if(body&&!reasoningNode){
   reasoningNode=document.createElement("details");reasoningNode.className="reasoning-block";
   const summary=document.createElement("summary");summary.textContent="تفکر مدل";
   const text=document.createElement("div");text.className="reasoning-content";
   reasoningNode.append(summary,text);body.before(reasoningNode);
  }
  if(reasoningNode)reasoningNode.querySelector(".reasoning-content").textContent=assistant.reasoning;
  persistSoon();
 };
 try{
  let sources=[];
  if(state.webSearch){progress("در حال جستجوی وب و بررسی منابع…");}
  if(controller.signal.aborted)throw new DOMException("Aborted","AbortError");
  const answer=await abortable(streamAbliterated(messages,s,controller.signal,chunk,reasoningChunk,sources),controller.signal);
  assistant.content=answer||assistant.content||"پاسخی دریافت نشد.";
  assistant.providerUsed="abliterated";
 }catch(error){
  if(controller.timedOut){
   assistant.error="زمان انتظار برای پاسخ مدل تمام شد. لطفاً دوباره تلاش کن.";
   if(!assistant.content)assistant.content="سرویس هوش مصنوعی در زمان تعیین‌شده پاسخ نداد.";
   toast(assistant.error,true);
  }else if(error?.name==="AbortError"||controller.signal.aborted){
   assistant.cancelled=true;
   if(!assistant.content)assistant.content="پاسخ پیش از دریافت متن متوقف شد.";
  }else{
   assistant.error=error?.message||"خطای دریافت پاسخ";
   if(!assistant.content)assistant.content="نتوانستم پاسخ را از سرویس هوش مصنوعی دریافت کنم.";
   toast(assistant.error,true);
  }
 }finally{
  clearTimeout(requestTimeout);
  assistant.streaming=false;
  if(state.controller===controller)state.controller=null;
  clearTimeout(streamSaveTimer);streamSaveTimer=null;
  setBusy(false);
  await saveChat(targetChat);
  renderChat();
 }
}
async function submit(text,retry=false){
 if(state.streaming)return;
 if(!state.chat)await newChat();const clean=(text||"").trim();if(!retry&&!clean&&!state.attachments.length)return;
 if(!configured()){toast("تنظیمات مدل را بررسی کن.",true);openSettings();return;}
 if(!retry){
  if(state.editingMessageId){
   const index=state.chat.messages.findIndex(m=>m.id===state.editingMessageId&&m.role==="user");
   if(index>=0){
    const user=state.chat.messages[index];user.content=clean;user.attachments=state.attachments.map(x=>({...x}));user.editedAt=Date.now();
    state.chat.messages=state.chat.messages.slice(0,index+1);
   }else state.chat.messages.push({id:uid(),role:"user",content:clean,createdAt:Date.now(),attachments:state.attachments.map(x=>({...x}))});
   state.editingMessageId=null;
  }else{
   const user={id:uid(),role:"user",content:clean,createdAt:Date.now(),attachments:state.attachments.map(x=>({...x}))};state.chat.messages.push(user);
   if(state.chat.messages.filter(m=>m.role==="user").length===1)state.chat.title=titleOf(clean||user.attachments[0]?.name);
  }
  state.attachments=[];drawAttachments();
  state.chat.draft="";state.chat.draftAttachments=[];
}
 const assistant={id:uid(),role:"assistant",content:"",createdAt:Date.now(),streaming:true};state.chat.messages.push(assistant);state.chat.draft="";state.chat.draftAttachments=[];$("#prompt-input").value="";resizePrompt();await saveChat();renderChat();await runAI(historyForAI(),assistant);
}
function resizePrompt(){const el=$("#prompt-input");el.style.height="auto";el.style.height=Math.min(el.scrollHeight,180)+"px";}
async function editMessage(id){
 if(state.streaming)return;
 const message=state.chat?.messages?.find(m=>m.id===id&&m.role==="user");
 if(!message)return;
 state.editingMessageId=id;
 state.attachments=(message.attachments||[]).map(file=>({...file}));
 $("#prompt-input").value=message.content||"";
 drawAttachments();resizePrompt();scheduleDraftSave();$("#prompt-input").focus();
 toast("پیام را ویرایش کن و دوباره ارسال را بزن؛ پاسخ‌های بعد از آن بازسازی می‌شوند.");
}
async function copyText(value){
 const text=String(value||"");
 try{await navigator.clipboard.writeText(text);return true;}catch{}
 const field=document.createElement("textarea");field.value=text;field.setAttribute("readonly","");field.style.position="fixed";field.style.opacity="0";document.body.append(field);field.select();
 let ok=false;try{ok=document.execCommand("copy");}catch{}field.remove();
 if(!ok)throw new Error("کپی متن در این دستگاه در دسترس نیست.");
 return true;
}
async function regenerate(id){if(state.streaming)return;const at=state.chat.messages.findIndex(m=>m.id===id);if(at<0||state.chat.messages[at].role!=="assistant")return;state.chat.messages=state.chat.messages.slice(0,at);if(!state.chat.messages.some(m=>m.role==="user"))return;await saveChat();await submit("",true);}
function exportChat(){if(!state.chat?.messages?.length){toast("گفتگویی برای خروجی گرفتن وجود ندارد.",true);return;}const text="# "+state.chat.title+"\n\n"+state.chat.messages.map(m=>"## "+(m.role==="user"?"شما":"Nava AI")+"\n\n"+m.content+(m.attachments?.length?"\n\nپیوست‌ها: "+m.attachments.map(f=>f.name).join("، "):"")).join("\n\n---\n\n");const url=URL.createObjectURL(new Blob([text],{type:"text/markdown;charset=utf-8"}));const a=document.createElement("a");a.href=url;a.download=(state.chat.title||"nava-chat").replace(/[\\/:*?"<>|]/g,"-")+".md";a.click();URL.revokeObjectURL(url);toast("فایل گفتگو آماده شد.");}
function compareVersions(a,b){
 const aa=String(a||"0").split(".").map(x=>Number.parseInt(x,10)||0),bb=String(b||"0").split(".").map(x=>Number.parseInt(x,10)||0);
 for(let i=0;i<3;i++){if((aa[i]||0)>(bb[i]||0))return 1;if((aa[i]||0)<(bb[i]||0))return -1;}return 0;
}
async function checkForUpdates(silent=false){
 const status=$("#update-status"),button=$("#open-update-release"),current=$("#app-version-display");
 if(current)current.textContent=APP_VERSION;
 if(status){status.textContent="در حال بررسی نسخهٔ منتشرشده…";status.classList.remove("error");}
 if(button)button.hidden=true;
 try{
  const response=await fetch(LATEST_RELEASE_API+"?check="+Date.now(),{headers:{Accept:"application/vnd.github+json"},cache:"no-store"});
  if(!response.ok)throw new Error(response.status===404?"هنوز نسخهٔ قابل‌دریافتی منتشر نشده است.":"بررسی نسخه ناموفق بود (کد "+response.status+").");
  const release=await response.json();
  const match=String(release.name||"").match(/v(\d+\.\d+\.\d+)/i);
  if(!match)throw new Error("اطلاعات نسخهٔ انتشار معتبر نیست.");
  const latestVersion=match[1],apk=Array.isArray(release.assets)?release.assets.find(a=>a.name==="Nava-AI.apk"):null;
  if(compareVersions(latestVersion,APP_VERSION)>0){
   if(status)status.textContent="نسخهٔ "+latestVersion+" آمادهٔ دریافت است. نسخهٔ نصب‌شده: "+APP_VERSION;
   if(button){button.hidden=false;button.dataset.url=release.html_url||"https://github.com/Abolfazlsoltan/AI/releases/latest";}
   if(!silent)toast("نسخهٔ جدید Nava AI ("+latestVersion+") منتشر شده است.");
   return {available:true,version:latestVersion,url:apk?.browser_download_url||release.html_url};
  }
  if(status)status.textContent="برنامه به‌روز است؛ نسخهٔ نصب‌شده "+APP_VERSION+" · آخرین نسخه "+latestVersion;
  if(!silent)toast("Nava AI به‌روز است.");
  return {available:false,version:latestVersion};
 }catch(error){
  if(status){status.textContent=error.message||"ارتباط با سرور نسخه ناموفق بود.";status.classList.add("error");}
  if(!silent)toast(error.message||"بررسی به‌روزرسانی ناموفق بود.",true);
  return {available:null,error};
 }
}
function openSettings(tab="connection"){fillForm();switchTab(tab);const d=$("#settings-dialog");if(!d.open)d.showModal();}
function closeSettings(){$("#settings-dialog").close();}
function switchTab(name){document.querySelectorAll(".settings-tab").forEach(t=>{const on=t.dataset.tab===name;t.classList.toggle("active",on);t.setAttribute("aria-selected",String(on));});document.querySelectorAll(".settings-panel").forEach(p=>p.classList.toggle("active",p.dataset.panel===name));}
function fillForm(){const s={...defaults,...state.settings};$("#provider-select").value="abliterated";$("#kitani-model").textContent=s.kitaniModel||defaults.kitaniModel;$("#connection-mode").value=s.connectionMode;$("#api-key").value=s.apiKey;$("#proxy-url").value=s.proxyUrl;$("#proxy-token").value=s.proxyToken;$("#model-select").innerHTML='<option value="'+esc(s.model)+'">'+esc(s.model)+'</option>';$("#puter-model").value=s.puterModel;$("#local-model").value=s.localModel;$("#llmf-endpoint").value=s.llmfEndpoint;$("#llmf-model").value=s.llmfModel;$("#llmf-key").value=s.llmfKey;$("#temperature").value=s.temperature;$("#temperature-value").textContent=Number(s.temperature).toLocaleString("fa-IR");$("#theme-select").value=s.theme;$("#system-prompt").value=s.systemPrompt;$("#thinking-default").checked=!!s.thinking;$("#thinking-button").setAttribute("aria-pressed",String(!!s.thinking));$("#web-search-button").setAttribute("aria-pressed",String(!!state.webSearch));providerOptions();connectionModeOptions();gpuStatus();}
function providerOptions(){const p=$("#provider-select").value;for(const id of ["gemini-options","puter-options","webllm-options","llmf-options"])$("#"+id).hidden=true;$("#abliterated-options").hidden=p!=="abliterated";}
function connectionModeOptions(){const proxy=$("#connection-mode").value==="proxy";$("#direct-fields").hidden=proxy;$("#proxy-fields").hidden=!proxy;$("#refresh-models").disabled=!proxy&&!$("#api-key").value.trim();}
function gpuStatus(){const el=$("#webllm-status");if(!el)return;el.classList.toggle("error",!navigator.gpu);el.textContent=navigator.gpu?"WebGPU شناسایی شد؛ اجرای مدل به GPU و حافظهٔ آزاد وابسته است.":"WebGPU در این مرورگر در دسترس نیست.";}
function collect(){return {...defaults,...state.settings,provider:"abliterated",kitaniModel:defaults.kitaniModel,thinking:$("#thinking-default").checked,connectionMode:$("#connection-mode").value,apiKey:$("#api-key").value.trim(),proxyUrl:$("#proxy-url").value.trim(),proxyToken:$("#proxy-token").value.trim(),model:$("#model-select").value||defaults.model,puterModel:$("#puter-model").value.trim()||defaults.puterModel,localModel:$("#local-model").value,llmfEndpoint:$("#llmf-endpoint").value.trim(),llmfModel:$("#llmf-model").value.trim()||"auto",llmfKey:$("#llmf-key").value.trim(),temperature:Number($("#temperature").value),theme:$("#theme-select").value,systemPrompt:$("#system-prompt").value.trim()};}
async function saveSettings(){state.settings=collect();state.webSearch=!!state.settings.webSearch;await putSettings(state.settings);applyTheme(state.settings.theme);connectionUI();$("#thinking-button").setAttribute("aria-pressed",String(!!state.settings.thinking));closeSettings();toast("تنظیمات ذخیره شد.");}
function applyTheme(v){let t=v;if(v==="system")t=matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";document.documentElement.dataset.theme=t;document.querySelector('meta[name="theme-color"]').content=t==="dark"?"#11121a":"#f7f7fb";}
async function testConnection(){
 const status=$("#settings-status");status.hidden=false;status.classList.remove("error");status.textContent="در حال بررسی اتصال ابری…";
 try{const response=await gateway("config-get"),data=await response.json();status.textContent="اتصال ابری موفق است. "+(data.admin?"دسترسی مدیر فعال است.":"برای مدیریت مدل‌ها از پنل وب استفاده کن.");}
 catch(error){status.classList.add("error");status.textContent=error.message||"اتصال ابری ناموفق بود.";}
}
async function fetchModels(){const s=collect(),status=$("#settings-status");status.hidden=false;status.classList.remove("error");status.textContent="در حال دریافت مدل‌ها…";try{const models=await listGeminiModels(s);$("#model-select").replaceChildren(...models.map(m=>{const o=document.createElement("option");o.value=m.id;o.textContent=m.name;return o;}));status.textContent=models.length.toLocaleString("fa-IR")+" مدل پیدا شد.";}catch(e){status.classList.add("error");status.textContent=e.message;}}
function toggleTheme(){state.settings.theme=document.documentElement.dataset.theme==="light"?"dark":"light";applyTheme(state.settings.theme);putSettings(state.settings).catch(()=>toast("ذخیرهٔ پوسته ناموفق بود.",true));}
function openSidebar(){$("#sidebar").classList.add("open");$("#sidebar-scrim").classList.add("visible");}
function closeSidebar(){$("#sidebar").classList.remove("open");$("#sidebar-scrim").classList.remove("visible");}
function drawAttachments(){const root=$("#attachment-preview");root.replaceChildren();root.hidden=!state.attachments.length;for(const f of state.attachments){const n=document.createElement("div");n.className="preview-chip";if(f.mimeType.startsWith("image/")){const im=document.createElement("img");im.src=f.dataUrl;n.append(im);}const name=document.createElement("span");name.textContent=f.name;const b=document.createElement("button");b.type="button";b.innerHTML='<svg viewBox="0 0 24 24"><path d="m18 6-12 12M6 6l12 12"/></svg>';b.addEventListener("click",()=>{state.attachments=state.attachments.filter(x=>x.id!==f.id);drawAttachments();scheduleDraftSave();});n.append(name,b);root.append(n);}}
const TEXT_FILE_EXTENSIONS=/\.(txt|md|markdown|csv|json|html|htm|css|js|mjs|ts|tsx|jsx|py|java|kt|xml|yml|yaml|toml|ini|sql|sh|log)$/i;
function fileRead(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onerror=()=>reject(new Error("خواندن فایل ناموفق بود."));r.onload=()=>resolve({text:String(r.result||"")});r.readAsText(file);});}
async function filesSelected(e){
 for(const f of [...(e.target.files||[])]){
  if(f.size>18*1024*1024){toast("حداکثر حجم فایل ۱۸ مگابایت است: "+f.name,true);continue;}
  try{const dataUrl=await new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error("خواندن فایل ناموفق بود."));reader.readAsDataURL(f);});const item={id:uid(),name:f.name,mimeType:f.type||"application/octet-stream",dataUrl};if(f.type.startsWith("text/")||TEXT_FILE_EXTENSIONS.test(f.name))item.text=(await fileRead(f)).text;state.attachments.push(item);}
  catch(error){toast(error.message||"خواندن فایل ناموفق بود.",true);}
 }
 e.target.value="";drawAttachments();scheduleDraftSave();
}
function voice(){const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR){toast("تشخیص گفتار در این مرورگر پشتیبانی نمی‌شود.",true);return;}if(state.recognition){state.recognition.stop();return;}const r=new SR();r.lang="fa-IR";r.interimResults=true;r.onresult=e=>{let v="";for(let i=e.resultIndex;i<e.results.length;i++)v+=e.results[i][0].transcript;$("#prompt-input").value=v;resizePrompt();scheduleDraftSave();};r.onerror=()=>toast("دسترسی به میکروفون ممکن نشد.",true);r.onend=()=>{$("#voice-button").classList.remove("recording");state.recognition=null;};state.recognition=r;$("#voice-button").classList.add("recording");try{r.start();}catch{state.recognition=null;$("#voice-button").classList.remove("recording");}}
function renderProfile(){
 const user=state.user;
 const title=user?.user_metadata?.full_name||user?.email?.split("@")[0]||"فضای شخصی";
 $("#profile-name").textContent=title;
 $("#profile-meta").textContent=user?.email||"برای همگام‌سازی گفتگوها وارد شو";
 $("#profile-email").textContent=user?.email||"";
 $("#profile-avatar").textContent=user?(title.trim().charAt(0).toLocaleUpperCase("fa-IR")||"N"):"N";
 $("#profile-status").textContent=user?"حساب متصل":"ورود / عضویت";
 $("#profile-menu-caption").textContent=user?"گفتگوها با حساب NavaAI همگام می‌شوند.":"با حساب NavaAI گفتگوهایت را بین دستگاه‌ها همراه داشته باش.";
 $("#profile-account-card").hidden=!user;
 $("#profile-login-action").hidden=!!user;
 $("#profile-signout").hidden=!user;
}
function toggleProfileMenu(){
 const menu=$("#profile-menu"),button=$("#profile-button"),open=menu.hidden;
 menu.hidden=!open;button.setAttribute("aria-expanded",String(open));
}
function closeProfileMenu(){
 const menu=$("#profile-menu");if(!menu)return;
 menu.hidden=true;$("#profile-button").setAttribute("aria-expanded","false");
}
async function syncAccountHistory(){
 const remote=await syncPull();
 for(const row of remote){
  const local=await getChat(row.id);
  if(!local||new Date(row.updated_at).getTime()>(local.updatedAt||0))await putChat(row.payload);
 }
 state.chats=await getAllChats();
 for(const chat of state.chats)syncPush(chat).catch(()=>{});
 historyUI($("#history-search").value);
}
function openAccountWebsite(){
 closeProfileMenu();
 const native=!!window.NavaNative?.openAuthUrl;
 const url="https://abolfazlsoltan.github.io/AI/website/login.html"+(native?"?native=1":"");
 if(native)window.NavaNative.openAuthUrl(url);
 else window.location.assign(url);
}
async function handleNativeAuthUrl(rawUrl){
 if(!rawUrl||state.authCallbackBusy)return;
 let parsed;try{parsed=new URL(rawUrl);}catch{return;}
 if(parsed.protocol!=="navaai:"||parsed.hostname!=="auth"||parsed.pathname!=="/callback")return;
 const handoff=parsed.searchParams.get("token");
 if(!handoff){toast("پیوند بازگشت حساب ناقص است.",true);return;}
 state.authCallbackBusy=true;
 try{
  await exchangeAuthHandoff(handoff);
  state.user=await currentUser();
  renderProfile();
  try{
   await syncAccountHistory();
   toast("ورود موفق بود؛ حساب NavaAI به برنامه متصل شد.");
  }catch(syncError){
   console.warn("Account history sync",syncError);
   toast("ورود موفق بود؛ همگام‌سازی گفتگوها موقتاً انجام نشد.",true);
  }
  closeProfileMenu();
 }catch(error){toast(error.message||"بازگشت به حساب ناموفق بود.",true);}
 finally{state.authCallbackBusy=false;}
}
supabase.auth.onAuthStateChange((_event,session)=>{state.user=session?.user||null;renderProfile();connectionUI();});
async function init(){
 state.settings={...defaults,...await getSettings(),provider:"abliterated"};delete state.settings.kitaniKey;delete state.settings.apiKey;delete state.settings.proxyToken;delete state.settings.llmfKey;await putSettings(state.settings);state.webSearch=!!state.settings.webSearch;applyTheme(state.settings.theme);state.chats=await getAllChats();
 state.user=await currentUser().catch(()=>null);
 if(state.user){try{await syncAccountHistory();}catch(error){console.warn("Cloud history sync",error);}}
 if(state.chats.length)await openChat(state.chats[0].id);else{state.chat={id:uid(),title:"گفتگوی جدید",messages:[],createdAt:Date.now(),updatedAt:Date.now(),draft:"",draftAttachments:[]};state.activeId=state.chat.id;restoreDraft(state.chat);renderChat();}
 fillForm();connectionUI();renderProfile();
 if(window.NavaNative?.getPendingAuthUrl){const pending=window.NavaNative.getPendingAuthUrl();if(pending)await handleNativeAuthUrl(pending);}
 checkForUpdates(true).then(result=>{if(result.available)toast("نسخهٔ جدید Nava AI آماده است؛ از تنظیمات برنامه آن را دریافت کن.");});
 if("serviceWorker"in navigator&&location.protocol!=="file:")navigator.serviceWorker.register("./sw.js").catch(e=>console.warn("SW",e));
}
$("#chat-form").addEventListener("submit",e=>{e.preventDefault();if(!state.streaming)submit($("#prompt-input").value);});
$("#prompt-input").addEventListener("input",()=>{resizePrompt();scheduleDraftSave();});
$("#new-chat-button").addEventListener("click",newChat);$("#open-sidebar").addEventListener("click",openSidebar);$("#close-sidebar").addEventListener("click",closeSidebar);$("#sidebar-scrim").addEventListener("click",closeSidebar);
$("#chat-list").addEventListener("click",e=>{const del=e.target.closest('[data-action="delete-chat"]');if(del){e.stopPropagation();removeOne(del.dataset.chatId);return;}const item=e.target.closest("[data-chat-id]");if(item)openChat(item.dataset.chatId);});
$("#history-search").addEventListener("input",e=>historyUI(e.target.value));
$("#messages").addEventListener("click",async e=>{
 const b=e.target.closest("[data-action]");
 if(b){
  if(b.dataset.action==="copy-code"){try{await copyText(b.closest("pre")?.querySelector("code")?.textContent||"");toast("کد کپی شد.");}catch(error){toast(error.message,true);}return;}
  if(b.dataset.action==="download-code"){const pre=b.closest("pre"),code=pre?.querySelector("code")?.textContent||"",ext=b.dataset.ext||"txt";const blob=new Blob([code],{type:"text/plain;charset=utf-8"}),url=URL.createObjectURL(blob),a=document.createElement("a");a.href=url;a.download="navaai-code."+ext;a.click();setTimeout(()=>URL.revokeObjectURL(url),1200);toast("فایل کد آماده شد.");return;}
  const m=state.chat?.messages?.find(x=>x.id===b.dataset.messageId);if(!m)return;
  if(b.dataset.action==="copy"){try{await copyText(m.content||"");toast("متن کپی شد.");}catch(error){toast(error.message,true);}}
  else if(b.dataset.action==="regenerate")await regenerate(m.id);
  else if(b.dataset.action==="edit")await editMessage(m.id);
  return;
 }
 if(e.target.closest("a"))return;
 const article=e.target.closest(".message");
 if(!article)return;
 const wasSelected=article.classList.contains("selected");
 document.querySelectorAll("#messages .message.selected").forEach(n=>n.classList.remove("selected"));
 if(!wasSelected)article.classList.add("selected");
});
document.addEventListener("click",e=>{if(!e.target.closest("#messages .message"))document.querySelectorAll("#messages .message.selected").forEach(n=>n.classList.remove("selected"));});
document.addEventListener("contextmenu",e=>{if(e.target.closest("#messages .message"))e.preventDefault();});
$("#attach-button").addEventListener("click",()=>$("#file-input").click());$("#file-input").addEventListener("change",filesSelected);$("#voice-button").addEventListener("click",voice);
$("#web-search-button").addEventListener("click",()=>{state.webSearch=!state.webSearch;state.settings.webSearch=state.webSearch;$("#web-search-button").setAttribute("aria-pressed",String(state.webSearch));putSettings(state.settings).catch(()=>{});toast(state.webSearch?"جستجوی عمومی وب برای پیام بعدی فعال شد.":"جستجوی زنده خاموش شد.");});
$("#thinking-button").addEventListener("click",()=>{state.settings.thinking=!state.settings.thinking;$("#thinking-button").setAttribute("aria-pressed",String(state.settings.thinking));$("#thinking-default").checked=!!state.settings.thinking;putSettings(state.settings).catch(()=>{});toast(state.settings.thinking?"حالت تفکر مدل فعال شد؛ ممکن است زمان و هزینهٔ پاسخ بیشتر شود.":"حالت تفکر مدل خاموش شد.");});
$("#image-generate-button")?.addEventListener("click",async()=>{const prompt=window.prompt("توضیح تصویر موردنظر را بنویس:");if(!prompt?.trim())return;try{toast("در حال تولید تصویر…");const response=await gateway("image-generate",{prompt});const result=await response.json(),item=result.data?.[0];if(!item?.b64_json)throw new Error("سرویس تصویر خروجی قابل نمایش نداد.");const dataUrl="data:image/png;base64,"+item.b64_json;state.chat.messages.push({id:uid(),role:"assistant",content:"تصویر تولید شد.",createdAt:Date.now(),attachments:[{id:uid(),name:"Nava-AI-generated.png",mimeType:"image/png",dataUrl}]});await saveChat();renderChat();toast("تصویر آماده شد.");}catch(error){toast(error.message,true);reportEvent({level:"error",eventType:"image-generation",stage:"client",message:error.message});}});
$("#stop-button").addEventListener("click",stop);$("#export-chat").addEventListener("click",exportChat);$("#export-from-settings").addEventListener("click",exportChat);$("#theme-toggle").addEventListener("click",toggleTheme);
$("#top-settings").addEventListener("click",()=>openSettings());$("#close-settings").addEventListener("click",closeSettings);
$("#settings-dialog").addEventListener("click",e=>{if(e.target===$("#settings-dialog"))closeSettings();});
document.querySelectorAll(".settings-tab").forEach(t=>t.addEventListener("click",()=>switchTab(t.dataset.tab)));
$("#check-updates").addEventListener("click",()=>checkForUpdates(false));
$("#profile-button").addEventListener("click",toggleProfileMenu);
$("#profile-login-action").addEventListener("click",openAccountWebsite);
$("#profile-settings-action").addEventListener("click",()=>{closeProfileMenu();openSettings();});
$("#profile-signout").addEventListener("click",async()=>{try{await signOut();state.user=null;renderProfile();connectionUI();closeProfileMenu();toast("از حساب NavaAI خارج شدی.");}catch(error){toast(error.message||"خروج ناموفق بود.",true);}});
document.addEventListener("click",e=>{if(!e.target.closest("#profile-area"))closeProfileMenu();});
window.addEventListener("nava-auth-url",e=>{if(window.NavaNative?.getPendingAuthUrl)window.NavaNative.getPendingAuthUrl();handleNativeAuthUrl(e.detail);});

$("#open-update-release").addEventListener("click",()=>{const url=$("#open-update-release").dataset.url||"https://github.com/Abolfazlsoltan/AI/releases/latest";window.open(url,"_blank","noopener");});
$("#provider-select").addEventListener("change",providerOptions);$("#connection-mode").addEventListener("change",connectionModeOptions);$("#api-key").addEventListener("input",connectionModeOptions);
$("#refresh-models").addEventListener("click",fetchModels);$("#test-connection").addEventListener("click",testConnection);$("#save-settings").addEventListener("click",saveSettings);$("#puter-sign-in").addEventListener("click",signInPuter);
$("#toggle-key").addEventListener("click",()=>{const el=$("#api-key");el.type=el.type==="password"?"text":"password";$("#toggle-key").textContent=el.type==="password"?"نمایش":"مخفی";});
$("#temperature").addEventListener("input",()=>$("#temperature-value").textContent=Number($("#temperature").value).toLocaleString("fa-IR"));
$("#theme-select").addEventListener("change",e=>applyTheme(e.target.value));
$("#clear-all-data").addEventListener("click",async()=>{if(!confirm("همهٔ گفتگوها پاک شوند؟ این کار قابل بازگشت نیست."))return;clearTimeout(draftSaveTimer);clearTimeout(streamSaveTimer);streamSaveTimer=null;if(state.chat)state.chat._deleted=true;if(state.streaming)stop();state.chat=null;state.activeId=null;state.attachments=[];$("#prompt-input").value="";await clearAllChats();state.chats=[];await newChat();toast("همهٔ گفتگوها حذف شدند.");});
window.addEventListener("pagehide",()=>{persistCurrentDraft().catch(()=>{});});
$("#suggestion-grid").addEventListener("click",e=>{const c=e.target.closest("[data-prompt]");if(!c)return;$("#prompt-input").value=c.dataset.prompt;resizePrompt();scheduleDraftSave();$("#prompt-input").focus();});
document.addEventListener("keydown",e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){e.preventDefault();newChat();}if(e.key==="/"&&!["INPUT","TEXTAREA"].includes(document.activeElement.tagName)){e.preventDefault();$("#history-search").focus();}if(e.key==="Escape"){closeSidebar();closeProfileMenu();}});
window.addEventListener("offline",()=>toast("اینترنت قطع شد؛ فقط پوستهٔ برنامه در دسترس است.",true));
window.addEventListener("nava-mathjax-ready",()=>typesetMath($("#messages")));
init().catch(e=>{console.error(e);toast("راه‌اندازی برنامه ناموفق بود: "+e.message,true);});