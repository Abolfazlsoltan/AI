import { createClient } from "https://esm.sh/@supabase/supabase-js@2.57.4";
export const SUPABASE_URL="https://zpppzodawvttgvcxlher.supabase.co";
export const SUPABASE_KEY="sb_publishable_xKo_OFkSXLChcvDppk7qHA_3P2pSOHR";
export const supabase=createClient(SUPABASE_URL,SUPABASE_KEY,{auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true}});
export async function session(){const {data}=await supabase.auth.getSession();return data.session||null;}
export async function gateway(action,payload={}){
 const s=await session();if(!s)throw new Error("ابتدا وارد حساب Nava AI شو.");
 const response=await fetch(SUPABASE_URL+"/functions/v1/nava-api",{method:"POST",headers:{apikey:SUPABASE_KEY,Authorization:"Bearer "+s.access_token,"Content-Type":"application/json"},body:JSON.stringify({action,...payload})});
 if(!response.ok){let msg="درخواست ابری ناموفق بود.";try{const d=await response.json();msg=d.error||d.message||msg;}catch{}throw new Error(msg);}
 return response;
}
export async function signIn(email,password){return supabase.auth.signInWithPassword({email,password});}
export async function signUp(email,password){return supabase.auth.signUp({email,password});}
export async function signOut(){return supabase.auth.signOut();}
export async function syncPull(){const r=await gateway("sync-pull");return (await r.json()).conversations||[];}
export async function syncPush(conversation){const r=await gateway("sync-push",{conversation});return r.json();}
export async function reportEvent(record){try{const r=await gateway("event",record);return r.json();}catch{return null;}}
export async function currentUser(){const {data}=await supabase.auth.getUser();return data.user||null;}
