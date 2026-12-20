import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";
export const SUPABASE_URL="https://qxalkfzawpgufxahzsyf.supabase.co";
export const SUPABASE_KEY="sb_publishable_poOemXGju5fd50Yku7oRHQ_Ute9I2l5";
export const supabase=createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
export async function session(){const {data}=await supabase.auth.getSession();return data.session||null;}
export async function gateway(action,payload={},options={}){
 const s=await session();if(!s)throw new Error("ابتدا وارد حساب Nava AI شو.");
 const response=await fetch(SUPABASE_URL+"/functions/v1/nava-api",{method:"POST",headers:{apikey:SUPABASE_KEY,Authorization:"Bearer "+s.access_token,"Content-Type":"application/json"},body:JSON.stringify({action,...payload}),signal:options.signal});
 if(!response.ok){let msg="درخواست ابری ناموفق بود.";try{const d=await response.json();msg=d.error||d.message||msg;}catch{}throw new Error(msg);}
 return response;
}
export async function signIn(email,password){return supabase.auth.signInWithPassword({email,password});}
export async function signUp(email,password,options={}){return supabase.auth.signUp({email,password,options});}
export async function exchangeAuthHandoff(token){
 const response=await fetch(SUPABASE_URL+"/functions/v1/nava-auth",{method:"POST",headers:{apikey:SUPABASE_KEY,"Content-Type":"application/json"},body:JSON.stringify({token})});
 let payload={};try{payload=await response.json();}catch{}
 if(!response.ok)throw new Error(payload.error||"بازگرداندن حساب به برنامه ناموفق بود.");
 if(!payload.token_hash)throw new Error("پاسخ سرویس ورود کامل نیست.");
 const {data,error}=await supabase.auth.verifyOtp({token_hash:payload.token_hash,type:"magiclink"});
 if(error)throw error;
 return data;
}
export async function signOut(){return supabase.auth.signOut();}
async function hydrateConversation(conversation){
 const user=await currentUser();
 for(const message of conversation.messages||[])for(const attachment of message.attachments||[]){
  if(attachment.storagePath&&!attachment.dataUrl){const {data,error}=await supabase.storage.from("nava-files").download(attachment.storagePath);if(!error&&data){attachment.dataUrl=await new Promise(resolve=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.readAsDataURL(data);});}}
 }
 return conversation;
}
export async function syncPull(){
 const r=await gateway("sync-pull"),rows=(await r.json()).conversations||[];
 const output=[];for(const row of rows){if(row.payload)output.push({...row,payload:await hydrateConversation(row.payload)});}return output;
}
export async function syncPush(conversation){
 const user=await currentUser();if(!user)return null;
 const copy=structuredClone(conversation);
 for(const message of copy.messages||[])for(const attachment of message.attachments||[]){
  if(attachment.dataUrl&&!attachment.storagePath&&String(attachment.dataUrl).startsWith("data:")){
   const response=await fetch(attachment.dataUrl),blob=await response.blob(),path=user.id+"/"+copy.id+"/"+attachment.id;
   const {error}=await supabase.storage.from("nava-files").upload(path,blob,{upsert:true,contentType:attachment.mimeType||blob.type});
   if(error)throw error;attachment.storagePath=path;const original=(conversation.messages||[]).find(m=>m.id===message.id)?.attachments?.find(a=>a.id===attachment.id);if(original)original.storagePath=path;delete attachment.dataUrl;}else if(attachment.storagePath){delete attachment.dataUrl;
  }
 }
 const r=await gateway("sync-push",{conversation:copy});return r.json();
}
export async function reportEvent(record){try{const r=await gateway("event",record);return r.json();}catch{return null;}}
export async function currentUser(){const {data}=await supabase.auth.getUser();return data.user||null;}
