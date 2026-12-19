import { getAllChats, getChat, putChat, removeChat, getSettings, putSettings, clearAllChats } from "./db.js";
import { listGeminiModels, streamGemini } from "./gemini.js";
const $ = (s) => document.querySelector(s);
const APP_VERSION = "1.2.3";
const LATEST_RELEASE_API = "https://api.github.com/repos/Abolfazlsoltan/AI/releases/tags/android-latest";
const defaults = {provider:"auto",connectionMode:"direct",apiKey:"",proxyUrl:"",proxyToken:"",model:"gemini-2.5-flash",puterModel:"gemini-3.5-flash-lite",localModel:"Qwen2-0.5B-Instruct-q0f16-MLC",llmfEndpoint:"http://127.0.0.1:8000/v1",llmfModel:"auto",llmfKey:"",temperature:.7,systemPrompt:"تو یک دستیار هوشمند، دقیق، صمیمی و قابل‌اعتماد هستی. به زبان کاربر پاسخ بده. پاسخ‌ها را روشن و کاربردی بنویس و اگر مطمئن نیستی صادقانه بگو.",theme:"dark"};
const state={chats:[],activeId:null,chat:null,settings:{},attachments:[],editingMessageId:null,controller:null,webSearch:false,webllm:null,webllmModel:null,puterPromise:null,recognition:null,streaming:false};
const uid=()=>crypto.randomUUID?.()||"nava-"+Date.now()+"-"+Math.random().toString(16).slice(2);
const time=(v)=>new Intl.DateTimeFormat("fa-IR",{hour:"2-digit",minute:"2-digit"}).format(new Date(v||Date.now()));
const titleOf=(v)=>{v=(v||"گفتگوی جدید").replace(/\s+/g," ").trim();return v.length>39?v.slice(0,39)+"…":v||"گفتگوی جدید"};
const esc=(v)=>String(v??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));
function inlineMD(v){
 let s=esc(v).replace(/\n/g,"<br>").replace(/\x60([^\x60]+)\x60/g,"<code>$1</code>").replace(/\*\*([^*]+)\*\*/g,"<strong>$1</strong>").replace(/__([^_]+)__/g,"<strong>$1</strong>").replace(/~~([^~]+)~~/g,"<del>$1</del>");
 s=s.replace(/\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)/g,(_,label,rawUrl)=>{
  const candidate=String(rawUrl).replace(/&amp;/g,"&");
  try{const parsed=new URL(candidate);if(!["http:","https:"].includes(parsed.protocol))return label;return '<a href="'+esc(parsed.href)+'" target="_self" rel="noopener noreferrer">'+label+"</a>";}catch{return label;}
 });
 return s;
}
function markdown(source){
 const blocks=[];let text=String(source||"").replace(/\r\n/g,"\n");
 text=text.replace(/\x60{3}([\w.+-]*)\n([\s\S]*?)\x60{3}/g,(_,lang,code)=>{blocks.push({lang:lang||"code",code});return "\u0000CODE"+(blocks.length-1)+"\u0000";});
 const out=[];let p=[],items=[],kind=null;
 const fp=()=>{if(p.length){out.push("<p>"+inlineMD(p.join("\n"))+"</p>");p=[];}};
 const fl=()=>{if(items.length){out.push("<"+kind+">"+items.map(x=>"<li>"+inlineMD(x)+"</li>").join("")+"</"+kind+">");items=[];kind=null;}};
 for(const raw of text.split("\n")){
  const t=raw.trim(),m=t.match(/^\u0000CODE(\d+)\u0000$/);
  if(m){fp();fl();const b=blocks[+m[1]];out.push('<pre><div class="code-head"><span>'+esc(b.lang)+'</span><button class="code-copy" type="button" data-action="copy-code">کپی کد</button></div><code>'+esc(b.code)+'</code></pre>');continue;}
  if(!t){fp();fl();continue;}
  const h=t.match(/^(#{1,3})\s+(.+)$/),li=t.match(/^[-*+]\s+(.+)$/),ol=t.match(/^\d+[.)]\s+(.+)$/);
  if(h){fp();fl();let n=h[1].length;out.push("<h"+n+">"+inlineMD(h[2])+"</h"+n+">");continue;}
  if(li||ol){fp();const k=li?"ul":"ol";if(kind&&kind!==k)fl();kind=k;items.push((li||ol)[1]);continue;}
  if(t.startsWith(">")){fp();fl();out.push("<blockquote>"+inlineMD(t.replace(/^>\s?/,""))+"</blockquote>");continue;}
  if(/^---+$/.test(t)){fp();fl();out.push("<hr>");continue;}
  fl();p.push(raw.trimEnd());
 }
 fp();fl();return out.join("");
}
function toast(msg,error=false){const n=document.createElement("div");n.className="toast"+(error?" error":"");n.textContent=msg;$("#toast-region").append(n);setTimeout(()=>n.remove(),3400);}
const providerName=()=>({auto:"انتخاب خودکار",gemini:"Google Gemini",puter:"Puter AI",webllm:"WebLLM محلی",llmf:"مدل GGUF · ابری/محلی",}[state.settings.provider]||"هوش مصنوعی");
function configured(){const s=state.settings;if(s.provider==="auto")return true;return s.provider==="gemini"?(s.connectionMode==="proxy"?!!s.proxyUrl||!s.proxyUrl:!!s.apiKey):s.provider==="puter"?true:s.provider==="webllm"?true:!!s.llmfEndpoint;}
function connectionUI(){
 const s=state.settings,ready=configured(),automatic=s.provider==="auto",model=automatic?"مسیریابی و انتخاب خودکار":s.provider==="gemini"?s.model:s.provider==="puter"?s.puterModel:s.provider==="webllm"?s.localModel:s.llmfModel;
 $("#connection-dot").classList.toggle("ready",ready);$("#connection-label").textContent=ready?providerName()+" آماده":"اتصال تنظیم نشده";
 $("#connection-subtitle").textContent=automatic?"مدل و موتور بر اساس دسترسی دستگاه انتخاب می‌شود":ready?"آمادهٔ دریافت پیام":"برای شروع، تنظیمات را بررسی کن";
 $("#topbar-model").textContent=providerName()+" · "+(model||"مدل پیش‌فرض");
}
async function saveChat(chat=state.chat){if(!chat)return;chat.updatedAt=Date.now();await putChat(chat);state.chats=await getAllChats();historyUI();}
function historyUI(filter=""){
 const root=$("#chat-list"),q=filter.trim().toLowerCase(),items=state.chats.filter(c=>!q||(c.title||"").toLowerCase().includes(q)||(c.messages||[]).some(m=>(m.content||"").toLowerCase().includes(q)));
 $("#history-count").textContent=new Intl.NumberFormat("fa-IR").format(items.length);root.replaceChildren();
 if(!items.length){const e=document.createElement("div");e.className="empty-history";e.textContent=q?"گفتگویی پیدا نشد.":"هنوز گفتگویی نداری.";root.append(e);return;}
 const now=new Date(),groups=new Map();
 for(const c of items){const d=new Date(c.updatedAt||c.createdAt||Date.now());let k="قدیمی‌تر";if(d.toDateString()===now.toDateString())k="امروز";else{const y=new Date(now);y.setDate(y.getDate()-1);if(d.toDateString()===y.toDateString())k="دیروز";else if(d.getMonth()===now.getMonth()&&d.getFullYear()===now.getFullYear())k="این ماه";}if(!groups.has(k))groups.set(k,[]);groups.get(k).push(c);}
 for(const [label,chats] of groups){const h=document.createElement("div");h.className="history-date";h.textContent=label;root.append(h);for(const c of chats){const b=document.createElement("button");b.className="history-item"+(c.id===state.activeId?" active":"");b.type="button";b.dataset.chatId=c.id;b.innerHTML='<svg viewBox="0 0 24 24"><path d="M20 11.5a7.5 7.5 0 0 1-7.5 7.5H5l-2 2v-9.5A7.5 7.5 0 0 1 10.5 4H12"/></svg><span class="history-item-title"></span><span class="history-delete" data-action="delete-chat" title="حذف گفتگو"><svg viewBox="0 0 24 24"><path d="M4 7h16m-10 4v6m4-6v6M6 7l1 14h10l1-14M9 7V4h6v3"/></svg></span>';b.querySelector(".history-item-title").textContent=c.title||"گفتگوی جدید";b.querySelector(".history-delete").dataset.chatId=c.id;root.append(b);}}
}
function scrollBottom(){requestAnimationFrame(()=>$("#chat-scroll").scrollTo({top:$("#chat-scroll").scrollHeight,behavior:"smooth"}));}
function messageNode(m){
 const article=document.createElement("article");article.className="message "+m.role;article.dataset.messageId=m.id;
 const avatar=document.createElement("div");avatar.className="message-avatar";avatar.textContent=m.role==="user"?"تو":"N";
 const main=document.createElement("div");main.className="message-main";
 const role=document.createElement("div");role.className="message-role";const who=document.createElement("span");who.textContent=m.role==="user"?"شما":"Nava AI";const t=document.createElement("time");t.textContent=time(m.createdAt);role.append(who,t);main.append(role);
 if(m.attachments?.length){const wrap=document.createElement("div");wrap.className="message-attachments";for(const f of m.attachments){const el=document.createElement("div");el.className="message-attachment";if(f.mimeType?.startsWith("image/")&&f.dataUrl){const im=document.createElement("img");im.src=f.dataUrl;im.alt=f.name;el.append(im);}else{el.innerHTML='<svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/></svg>';const n=document.createElement("span");n.textContent=f.name;el.append(n);}wrap.append(el);}main.append(wrap);}
 const body=document.createElement("div");body.className="message-content";if(m.streaming)body.textContent=m.content||"";else if(m.role==="assistant")body.innerHTML=markdown(m.content);else body.textContent=m.content||"";main.append(body);
 if(m.error){const e=document.createElement("div");e.className="message-error";e.textContent=m.error;main.append(e);}
 if(m.cancelled){const e=document.createElement("div");e.className="message-cancelled";e.textContent="پاسخ متوقف شد.";main.append(e);}
 if(!m.streaming){const tools=document.createElement("div");tools.className="message-tools";const actions=m.role==="assistant"?["copy","regenerate"]:["copy","edit"];for(const action of actions){const b=document.createElement("button");b.type="button";b.dataset.action=action;b.dataset.messageId=m.id;b.title=action==="copy"?"کپی":action==="edit"?"ویرایش":"تولید دوباره";b.setAttribute("aria-label",b.title);b.innerHTML=action==="copy"?'<svg viewBox="0 0 24 24"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>':action==="edit"?'<svg viewBox="0 0 24 24"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L8 18l-4 1 1-4Z"/></svg>':'<svg viewBox="0 0 24 24"><path d="M20 7v5h-5M4 17v-5h5"/><path d="M5.5 9A7 7 0 0 1 18 6l2 6M4 12l2 6a7 7 0 0 0 12.5-3"/></svg>';tools.append(b);}main.append(tools);}
 article.append(avatar,main);return article;
}
function renderChat(){
 const root=$("#messages");root.replaceChildren();const arr=state.chat?.messages||[];$("#welcome").hidden=arr.length>0;
 arr.forEach(m=>root.append(messageNode(m)));$("#topbar-title").textContent=state.chat?.title||"گفتگوی جدید";historyUI($("#history-search").value);scrollBottom();
}
async function newChat(){if(state.streaming)stop();state.editingMessageId=null;state.chat={id:uid(),title:"گفتگوی جدید",messages:[],createdAt:Date.now(),updatedAt:Date.now()};state.activeId=state.chat.id;historyUI();renderChat();closeSidebar();$("#prompt-input").focus();}
async function openChat(id){if(state.streaming)stop();state.editingMessageId=null;const c=await getChat(id);if(!c)return;state.chat=c;state.activeId=id;renderChat();closeSidebar();}
async function removeOne(id){if(!confirm("این گفتگو حذف شود؟"))return;await removeChat(id);state.chats=await getAllChats();if(state.activeId===id){if(state.chats[0])await openChat(state.chats[0].id);else await newChat();}else historyUI($("#history-search").value);}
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
function normalizeLlmfBase(value){
 let raw=String(value||"").trim().replace(/\/+$/,"");
 if(!raw)return "";
 raw=raw.replace(/\/(?:chat\/completions|models)$/i,"");
 try{
  const u=new URL(raw);
  if(!["http:","https:"].includes(u.protocol))return "";
  u.pathname=u.pathname.replace(/\/+$/,"").replace(/\/(?:chat\/completions|models)$/i,"");
  return u.toString().replace(/\/+$/,"");
 }catch{return "";}
}
async function streamLlmf(messages,s,signal,onChunk){
 const base=normalizeLlmfBase(s.llmfEndpoint);if(!base)throw new Error("آدرس endpoint را وارد کن.");
 const headers={"Content-Type":"application/json"};if(s.llmfKey)headers.Authorization="Bearer "+s.llmfKey;
 let model=(s.llmfModel||"auto").trim();if(!model||model==="auto"){const modelsRes=await fetch(base+"/models",{headers,signal});if(!modelsRes.ok)throw new Error("دریافت شناسهٔ مدل از سرور ناموفق بود (HTTP "+modelsRes.status+").");const modelsData=await modelsRes.json();model=(modelsData.data||[]).map(x=>x.id).find(Boolean)||"";if(!model)throw new Error("سرور هیچ مدل فعالی در /v1/models اعلام نکرد.");}
 const list=[];if(s.systemPrompt)list.push({role:"system",content:s.systemPrompt});
 for(const m of messages){let c=m.content||"";if(m.attachments?.length)c+="\nپیوست‌ها: "+m.attachments.map(f=>f.name).join("، ");list.push({role:m.role==="assistant"?"assistant":"user",content:c});}
 let quickTunnel=false;try{quickTunnel=new URL(base).hostname.toLowerCase().endsWith(".trycloudflare.com");}catch{}
 const useStream=!quickTunnel;
 const res=await fetch(base+"/chat/completions",{method:"POST",headers,signal,body:JSON.stringify({model,messages:list,stream:useStream,temperature:Number(s.temperature)})});
 if(!res.ok){let detail="";try{const data=await res.json();detail=data?.error?.message||data?.message||"";}catch{}throw new Error("Endpoint با کد "+res.status+" پاسخ داد. "+detail+" آدرس، کلید API و وضعیت سرور را بررسی کن.");}
 if(!res.body)throw new Error("پاسخ API در دسترس نیست.");
 if(!useStream){
  const data=await res.json();
  if(data?.error)throw new Error(data.error.message||"خطای API مدل");
  const answer=data?.choices?.[0]?.message?.content;
  if(typeof answer!=="string"||!answer.trim())throw new Error("API مدل پاسخ متنی معتبری برنگرداند.");
  onChunk(answer);return answer;
 }
 const rd=res.body.getReader(),dec=new TextDecoder();let buf="",all="";
 try{
  while(true){
   if(signal?.aborted)throw new DOMException("Aborted","AbortError");
   const {value,done}=await rd.read();if(done)break;
   buf+=dec.decode(value,{stream:true});
   const lines=buf.split(/\r?\n/);buf=lines.pop()||"";
   for(const line of lines){
    if(!line.startsWith("data:"))continue;
    const raw=line.slice(5).trim();if(!raw||raw==="[DONE]")continue;
    let obj;try{obj=JSON.parse(raw);}catch{continue;}
    if(obj.error)throw new Error(obj.error.message||"خطای مدل");
    const part=obj.choices?.[0]?.delta?.content||"";
    if(part){all+=part;onChunk(part);}
   }
  }
  if(buf.startsWith("data:")){
   const raw=buf.slice(5).trim();if(raw&&raw!=="[DONE]"){
    try{const obj=JSON.parse(raw);const part=obj.choices?.[0]?.delta?.content||"";if(part){all+=part;onChunk(part);}}catch{}
   }
  }
 }finally{rd.releaseLock();}
 if(!all.trim())throw new Error("API مدل پاسخ متنی برنگرداند.");
 return all;
}
function abortable(promise,signal){
 if(signal.aborted)return Promise.reject(new DOMException("Aborted","AbortError"));
 const aborted=new Promise((_,reject)=>signal.addEventListener("abort",()=>reject(new DOMException("Aborted","AbortError")),{once:true}));
 return Promise.race([promise,aborted]);
}
async function runAI(messages,assistant){
 const targetChat=state.chat,s=state.settings,controller=new AbortController();
 state.controller=controller;setBusy(true);renderChat();
 let body=$("#messages [data-message-id='"+assistant.id+"'] .message-content");
 const progress=t=>{if(body&&!assistant.content)body.textContent=t;};
 const chunk=t=>{if(controller.signal.aborted)return;assistant.content+=t;if(body)body.textContent=assistant.content;scrollBottom();};
 const automatic=s.provider==="auto";
 const geminiAvailable=s.connectionMode==="proxy"||!!s.apiKey;
 const llmfAvailable=!!s.llmfEndpoint&&s.llmfEndpoint!==defaults.llmfEndpoint;
 // Automatic mode prefers remote providers on first use; a local model is used
 // automatically only after it has already been loaded successfully.
 const remoteFallbacks=[
  ...(geminiAvailable?["gemini"]:[]),
  "puter",
  ...(llmfAvailable?["llmf"]:[]),
 ];
 const candidates=automatic
  ?[...(state.webllm&&state.webllmModel===s.localModel?["webllm"]:[]),...remoteFallbacks]
  :s.provider==="webllm"
   ?["webllm",...remoteFallbacks]
   :[s.provider];
 let lastError=null;
 try{
  for(const provider of candidates){
   if(controller.signal.aborted)throw new DOMException("Aborted","AbortError");
   assistant.content="";assistant.error="";
   if(body)body.textContent=automatic?"در حال انتخاب موتور سازگار…":"در حال اتصال…";
   try{
    let request;
    if(provider==="gemini")request=streamGemini({messages,settings:{...s,webSearch:state.webSearch},signal:controller.signal,onChunk:chunk});
    else if(provider==="puter")request=streamPuter(messages,s,controller.signal,chunk);
    else if(provider==="webllm")request=streamWebLLM(messages,s,controller.signal,chunk,progress);
    else if(provider==="llmf")request=streamLlmf(messages,s,controller.signal,chunk);
    else throw new Error("موتور انتخاب‌شده پشتیبانی نمی‌شود.");
    const answer=await abortable(request,controller.signal);
    assistant.content=answer||assistant.content||"پاسخی دریافت نشد.";
    assistant.providerUsed=provider;lastError=null;break;
   }catch(error){
    if(error.name==="AbortError"||controller.signal.aborted)throw error;
    lastError=error;assistant.content="";
    if(body)body.textContent="این موتور پاسخ نداد؛ در حال بررسی گزینهٔ بعدی…";
    if(!automatic&&s.provider!=="webllm")throw error;
   }
  }
  if(lastError)throw new Error((s.provider==="webllm"?"مدل محلی آماده یا قابل اجرا نبود و موتورهای جایگزین هم در دسترس نبودند. آخرین خطا: ":"همهٔ موتورهای در دسترس ناموفق بودند. آخرین خطا: ")+(lastError.message||String(lastError)));
  if(!assistant.content)assistant.content="هیچ موتور سازگاری برای پاسخ پیدا نشد. کلید Gemini، ورود Puter یا پشتیبانی WebGPU را بررسی کن.";
 }catch(error){
  if(error.name==="AbortError"||controller.signal.aborted){
   assistant.cancelled=true;
   if(!assistant.content)assistant.content="پاسخ پیش از دریافت متن متوقف شد.";
  }else{
   assistant.error=error.message||"خطای دریافت پاسخ";
   if(!assistant.content)assistant.content="نتوانستم پاسخ را از سرویس هوش مصنوعی دریافت کنم.";
   toast(assistant.error,true);
  }
 }finally{
  assistant.streaming=false;
  if(state.controller===controller)state.controller=null;
  setBusy(false);
  await saveChat(targetChat);
  renderChat();
 }
}
async function submit(text,retry=false){
 if(state.streaming)return;
 if(!state.chat)await newChat();const clean=(text||"").trim();if(!retry&&!clean&&!state.attachments.length)return;
 if(!configured()){toast("ابتدا اتصال هوش مصنوعی را در تنظیمات آماده کن.",true);openSettings();return;}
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
}
 const assistant={id:uid(),role:"assistant",content:"",createdAt:Date.now(),streaming:true};state.chat.messages.push(assistant);$("#prompt-input").value="";resizePrompt();await saveChat();renderChat();await runAI(historyForAI(),assistant);
}
function resizePrompt(){const el=$("#prompt-input");el.style.height="auto";el.style.height=Math.min(el.scrollHeight,180)+"px";}
async function editMessage(id){
 if(state.streaming)return;
 const message=state.chat?.messages?.find(m=>m.id===id&&m.role==="user");
 if(!message)return;
 state.editingMessageId=id;
 state.attachments=(message.attachments||[]).map(file=>({...file}));
 $("#prompt-input").value=message.content||"";
 drawAttachments();resizePrompt();$("#prompt-input").focus();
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
function fillForm(){const s={...defaults,...state.settings};$("#provider-select").value=s.provider;$("#connection-mode").value=s.connectionMode;$("#api-key").value=s.apiKey;$("#proxy-url").value=s.proxyUrl;$("#proxy-token").value=s.proxyToken;$("#model-select").innerHTML='<option value="'+esc(s.model)+'">'+esc(s.model)+'</option>';$("#puter-model").value=s.puterModel;$("#local-model").value=s.localModel;$("#llmf-endpoint").value=s.llmfEndpoint;$("#llmf-model").value=s.llmfModel;$("#llmf-key").value=s.llmfKey;$("#temperature").value=s.temperature;$("#temperature-value").textContent=Number(s.temperature).toLocaleString("fa-IR");$("#theme-select").value=s.theme;$("#system-prompt").value=s.systemPrompt;providerOptions();connectionModeOptions();gpuStatus();}
function providerOptions(){const p=$("#provider-select").value,automatic=p==="auto";for(const [id,key] of [["gemini-options","gemini"],["puter-options","puter"],["webllm-options","webllm"],["llmf-options","llmf"]])$("#"+id).hidden=!automatic&&p!==key;}
function connectionModeOptions(){const proxy=$("#connection-mode").value==="proxy";$("#direct-fields").hidden=proxy;$("#proxy-fields").hidden=!proxy;$("#refresh-models").disabled=!proxy&&!$("#api-key").value.trim();}
function gpuStatus(){const el=$("#webllm-status");if(!el)return;el.classList.toggle("error",!navigator.gpu);el.textContent=navigator.gpu?"WebGPU شناسایی شد؛ اجرای مدل به GPU و حافظهٔ آزاد وابسته است.":"WebGPU در این مرورگر در دسترس نیست.";}
function collect(){return {...defaults,...state.settings,provider:$("#provider-select").value,connectionMode:$("#connection-mode").value,apiKey:$("#api-key").value.trim(),proxyUrl:$("#proxy-url").value.trim(),proxyToken:$("#proxy-token").value.trim(),model:$("#model-select").value||defaults.model,puterModel:$("#puter-model").value.trim()||defaults.puterModel,localModel:$("#local-model").value,llmfEndpoint:$("#llmf-endpoint").value.trim(),llmfModel:$("#llmf-model").value.trim()||"auto",llmfKey:$("#llmf-key").value.trim(),temperature:Number($("#temperature").value),theme:$("#theme-select").value,systemPrompt:$("#system-prompt").value.trim()};}
async function saveSettings(){state.settings=collect();await putSettings(state.settings);applyTheme(state.settings.theme);connectionUI();closeSettings();toast("تنظیمات ذخیره شد.");}
function applyTheme(v){let t=v;if(v==="system")t=matchMedia("(prefers-color-scheme: light)").matches?"light":"dark";document.documentElement.dataset.theme=t;document.querySelector('meta[name="theme-color"]').content=t==="dark"?"#11121a":"#f7f7fb";}
async function testConnection(){
 const s=collect(),status=$("#settings-status");status.hidden=false;status.classList.remove("error");status.textContent="در حال بررسی…";
 try{
  if(s.provider==="auto"){
   const ready=[];
   if(s.connectionMode==="proxy"?!!s.proxyUrl:!!s.apiKey){try{const models=await listGeminiModels(s);ready.push("Gemini ("+models.length.toLocaleString("fa-IR")+" مدل)");}catch(e){ready.push("Gemini نیازمند بررسی: "+e.message);}}
   ready.push("Puter به‌صورت خودکار اجرا نمی‌شود تا صفحهٔ ورود خارجی باز نشود.");
   if(navigator.gpu)ready.push("WebLLM/WebGPU قابل بررسی است");else ready.push("WebGPU این دستگاه در دسترس نیست");
   status.textContent="مسیریابی خودکار فعال است. "+ready.join(" · ");
  }
  else if(s.provider==="gemini"){const models=await listGeminiModels(s);$("#model-select").replaceChildren(...models.map(m=>{const o=document.createElement("option");o.value=m.id;o.textContent=m.name;return o;}));if(models.some(m=>m.id===s.model))$("#model-select").value=s.model;status.textContent="اتصال موفق؛ "+models.length.toLocaleString("fa-IR")+" مدل دردسترس است.";}
  else if(s.provider==="puter"){const puter=await loadPuter();status.textContent=puter.auth?.isSignedIn?.()?"حساب Puter متصل است.":"برای استفاده از Puter ابتدا دکمهٔ ورود Puter را بزن.";await updatePuterAuthStatus();}
  else if(s.provider==="webllm"){if(!navigator.gpu){status.textContent="WebGPU در دسترس نیست؛ هنگام ارسال پیام، برنامه به‌صورت خودکار Puter یا Gemini را امتحان می‌کند.";}else{const adapter=await navigator.gpu.requestAdapter();if(!adapter)status.textContent="کارت گرافیک سازگار پیدا نشد؛ هنگام ارسال پیام موتور جایگزین امتحان می‌شود.";else status.textContent="WebGPU در دسترس است. مدل محلی هنوز ممکن است دانلود نشده باشد؛ اگر بارگذاری آن شکست بخورد، برنامه به موتور جایگزین می‌رود.";}}
  else{const base=normalizeLlmfBase(s.llmfEndpoint);if(!base)throw new Error("آدرس Base URL را وارد کن.");const headers={"Content-Type":"application/json"};if(s.llmfKey)headers.Authorization="Bearer "+s.llmfKey;const modelsRes=await fetch(base+"/models",{headers});if(!modelsRes.ok)throw new Error("دریافت فهرست مدل‌ها ناموفق بود (HTTP "+modelsRes.status+"). آدرس باید به /v1 ختم شود و کلید API درست باشد.");const modelData=await modelsRes.json();const available=(modelData.data||[]).map(x=>x.id).filter(Boolean);const requested=(s.llmfModel||"auto").trim();const model=requested&&requested!=="auto"?requested:(available[0]||"");if(!model)throw new Error("سرور وصل است اما هیچ شناسهٔ مدلی در /v1/models برنگرداند.");if(requested&&requested!=="auto"&&!available.includes(requested))throw new Error("مدل «"+requested+"» در سرور پیدا نشد. شناسهٔ دقیق را از بخش Connect apps در Colab کپی کن.");const chatRes=await fetch(base+"/chat/completions",{method:"POST",headers,body:JSON.stringify({model,messages:[{role:"user",content:"Reply with exactly: NavaAI connection OK"}],stream:false,max_tokens:24,temperature:0})});if(!chatRes.ok){let detail="";try{const d=await chatRes.json();detail=d?.error?.message||d?.message||"";}catch{}throw new Error("سرور مدل وصل است اما تولید پاسخ ناموفق بود (HTTP "+chatRes.status+"). "+detail);}const chatData=await chatRes.json();const answer=chatData?.choices?.[0]?.message?.content;if(typeof answer!=="string"||!answer.trim())throw new Error("مدل درخواست را دریافت کرد اما پاسخ متنی معتبری نداد.");status.textContent="اتصال و تولید پاسخ موفق است؛ مدل «"+model+"» آمادهٔ چت داخل NavaAI است.";}
 }catch(e){status.classList.add("error");status.textContent=e.message||"اتصال ناموفق بود.";}
}
async function fetchModels(){const s=collect(),status=$("#settings-status");status.hidden=false;status.classList.remove("error");status.textContent="در حال دریافت مدل‌ها…";try{const models=await listGeminiModels(s);$("#model-select").replaceChildren(...models.map(m=>{const o=document.createElement("option");o.value=m.id;o.textContent=m.name;return o;}));status.textContent=models.length.toLocaleString("fa-IR")+" مدل پیدا شد.";}catch(e){status.classList.add("error");status.textContent=e.message;}}
function toggleTheme(){state.settings.theme=document.documentElement.dataset.theme==="light"?"dark":"light";applyTheme(state.settings.theme);putSettings(state.settings);}
function openSidebar(){$("#sidebar").classList.add("open");$("#sidebar-scrim").classList.add("visible");}
function closeSidebar(){$("#sidebar").classList.remove("open");$("#sidebar-scrim").classList.remove("visible");}
function drawAttachments(){const root=$("#attachment-preview");root.replaceChildren();root.hidden=!state.attachments.length;for(const f of state.attachments){const n=document.createElement("div");n.className="preview-chip";if(f.mimeType.startsWith("image/")){const im=document.createElement("img");im.src=f.dataUrl;n.append(im);}const name=document.createElement("span");name.textContent=f.name;const b=document.createElement("button");b.type="button";b.innerHTML='<svg viewBox="0 0 24 24"><path d="m18 6-12 12M6 6l12 12"/></svg>';b.addEventListener("click",()=>{state.attachments=state.attachments.filter(x=>x.id!==f.id);drawAttachments();});n.append(name,b);root.append(n);}}
function fileRead(file){return new Promise((resolve,reject)=>{const r=new FileReader();r.onerror=()=>reject(new Error("خواندن فایل ناموفق بود."));if(file.type.startsWith("text/")||/\.(txt|md|csv|json)$/i.test(file.name)){r.onload=()=>resolve({text:String(r.result||"")});r.readAsText(file);}else{r.onload=()=>resolve({dataUrl:String(r.result)});r.readAsDataURL(file);}});}
async function filesSelected(e){for(const f of [...e.target.files||[]]){if(f.size>12*1024*1024){toast("حداکثر حجم هر فایل ۱۲ مگابایت است: "+f.name,true);continue;}try{const type=f.type||(f.name.toLowerCase().endsWith(".pdf")?"application/pdf":"application/octet-stream");state.attachments.push({id:uid(),name:f.name,mimeType:type,...await fileRead(f)});}catch(err){toast(err.message,true);}}e.target.value="";drawAttachments();}
function voice(){const SR=window.SpeechRecognition||window.webkitSpeechRecognition;if(!SR){toast("تشخیص گفتار در این مرورگر پشتیبانی نمی‌شود.",true);return;}if(state.recognition){state.recognition.stop();return;}const r=new SR();r.lang="fa-IR";r.interimResults=true;r.onresult=e=>{let v="";for(let i=e.resultIndex;i<e.results.length;i++)v+=e.results[i][0].transcript;$("#prompt-input").value=v;resizePrompt();};r.onerror=()=>toast("دسترسی به میکروفون ممکن نشد.",true);r.onend=()=>{$("#voice-button").classList.remove("recording");state.recognition=null;};state.recognition=r;$("#voice-button").classList.add("recording");try{r.start();}catch{state.recognition=null;$("#voice-button").classList.remove("recording");}}
async function init(){
 state.settings={...defaults,...await getSettings()};if(state.settings.provider==="qwen")state.settings.provider="auto";delete state.settings.qwenEndpoint;delete state.settings.qwenProxyToken;delete state.settings.qwenModel;applyTheme(state.settings.theme);state.chats=await getAllChats();
 if(state.chats.length)await openChat(state.chats[0].id);else{state.chat={id:uid(),title:"گفتگوی جدید",messages:[],createdAt:Date.now(),updatedAt:Date.now()};state.activeId=state.chat.id;renderChat();}
 fillForm();connectionUI();
 loadPuter().then(updatePuterAuthStatus).catch(()=>updatePuterAuthStatus());
 checkForUpdates(true).then(result=>{if(result.available)toast("نسخهٔ جدید Nava AI آماده است؛ از تنظیمات برنامه آن را دریافت کن.");});
 if("serviceWorker"in navigator&&location.protocol!=="file:")navigator.serviceWorker.register("./sw.js").catch(e=>console.warn("SW",e));
}
$("#chat-form").addEventListener("submit",e=>{e.preventDefault();if(!state.streaming)submit($("#prompt-input").value);});
$("#prompt-input").addEventListener("input",resizePrompt);
$("#prompt-input").addEventListener("keydown",e=>{if(e.key==="Enter"&&!e.shiftKey&&!e.isComposing){e.preventDefault();$("#chat-form").requestSubmit();}});
$("#new-chat-button").addEventListener("click",newChat);$("#open-sidebar").addEventListener("click",openSidebar);$("#close-sidebar").addEventListener("click",closeSidebar);$("#sidebar-scrim").addEventListener("click",closeSidebar);
$("#chat-list").addEventListener("click",e=>{const del=e.target.closest('[data-action="delete-chat"]');if(del){e.stopPropagation();removeOne(del.dataset.chatId);return;}const item=e.target.closest("[data-chat-id]");if(item)openChat(item.dataset.chatId);});
$("#history-search").addEventListener("input",e=>historyUI(e.target.value));
$("#messages").addEventListener("click",async e=>{
 const b=e.target.closest("[data-action]");
 if(b){
  if(b.dataset.action==="copy-code"){try{await copyText(b.closest("pre")?.querySelector("code")?.textContent||"");toast("کد کپی شد.");}catch(error){toast(error.message,true);}return;}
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
$("#web-search-button").addEventListener("click",()=>{if(!["auto","gemini","puter"].includes(state.settings.provider)){toast("جستجوی وب در موتور محلی و llmf فعال نیست.",true);return;}state.webSearch=!state.webSearch;$("#web-search-button").setAttribute("aria-pressed",String(state.webSearch));toast(state.webSearch?"جستجوی وب برای موتورهای پشتیبانی‌شده فعال شد.":"جستجوی وب خاموش شد.");});
$("#stop-button").addEventListener("click",stop);$("#export-chat").addEventListener("click",exportChat);$("#export-from-settings").addEventListener("click",exportChat);$("#theme-toggle").addEventListener("click",toggleTheme);
$("#top-settings").addEventListener("click",()=>openSettings());$("#open-settings").addEventListener("click",()=>openSettings());$("#connection-settings").addEventListener("click",()=>openSettings());$("#close-settings").addEventListener("click",closeSettings);
$("#settings-dialog").addEventListener("click",e=>{if(e.target===$("#settings-dialog"))closeSettings();});
document.querySelectorAll(".settings-tab").forEach(t=>t.addEventListener("click",()=>switchTab(t.dataset.tab)));
$("#check-updates").addEventListener("click",()=>checkForUpdates(false));
$("#open-update-release").addEventListener("click",()=>{const url=$("#open-update-release").dataset.url||"https://github.com/Abolfazlsoltan/AI/releases/latest";window.open(url,"_blank","noopener");});
$("#provider-select").addEventListener("change",providerOptions);$("#connection-mode").addEventListener("change",connectionModeOptions);$("#api-key").addEventListener("input",connectionModeOptions);
$("#refresh-models").addEventListener("click",fetchModels);$("#test-connection").addEventListener("click",testConnection);$("#save-settings").addEventListener("click",saveSettings);$("#puter-sign-in").addEventListener("click",signInPuter);
$("#toggle-key").addEventListener("click",()=>{const el=$("#api-key");el.type=el.type==="password"?"text":"password";$("#toggle-key").textContent=el.type==="password"?"نمایش":"مخفی";});
$("#temperature").addEventListener("input",()=>$("#temperature-value").textContent=Number($("#temperature").value).toLocaleString("fa-IR"));
$("#theme-select").addEventListener("change",e=>applyTheme(e.target.value));
$("#clear-all-data").addEventListener("click",async()=>{if(!confirm("همهٔ گفتگوها پاک شوند؟ این کار قابل بازگشت نیست."))return;await clearAllChats();state.chats=[];await newChat();toast("همهٔ گفتگوها حذف شدند.");});
$("#suggestion-grid").addEventListener("click",e=>{const c=e.target.closest("[data-prompt]");if(!c)return;$("#prompt-input").value=c.dataset.prompt;resizePrompt();$("#prompt-input").focus();});
document.addEventListener("keydown",e=>{if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"){e.preventDefault();newChat();}if(e.key==="/"&&!["INPUT","TEXTAREA"].includes(document.activeElement.tagName)){e.preventDefault();$("#history-search").focus();}if(e.key==="Escape")closeSidebar();});
window.addEventListener("offline",()=>toast("اینترنت قطع شد؛ فقط پوستهٔ برنامه در دسترس است.",true));
init().catch(e=>{console.error(e);toast("راه‌اندازی برنامه ناموفق بود: "+e.message,true);});