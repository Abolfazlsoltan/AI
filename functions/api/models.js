function cors(request, env) {
  const origin=request.headers.get("Origin");
  const headers=new Headers({"Access-Control-Allow-Methods":"GET, OPTIONS","Access-Control-Allow-Headers":"Content-Type, Authorization","Access-Control-Max-Age":"86400","Vary":"Origin"});
  const allowed=(env.ALLOWED_ORIGIN||"").trim();
  if(origin&&allowed&&origin!==allowed)return {error:true,headers};
  if(origin&&allowed===origin)headers.set("Access-Control-Allow-Origin",origin);
  return {error:false,headers};
}
function json(body,status,headers) {
  const output=new Headers(headers);output.set("Content-Type","application/json; charset=utf-8");output.set("Cache-Control","no-store");
  return new Response(JSON.stringify(body),{status,headers:output});
}
function authorized(request,env) {
  return !env.APP_ACCESS_TOKEN||request.headers.get("Authorization")==="Bearer "+env.APP_ACCESS_TOKEN;
}
export async function onRequestOptions(context) {
  const p=cors(context.request,context.env);return new Response(null,{status:p.error?403:204,headers:p.headers});
}
export async function onRequestGet(context) {
  const {request,env}=context,p=cors(request,env);
  if(p.error)return json({error:"Origin not allowed"},403,p.headers);
  if(!authorized(request,env))return json({error:"Unauthorized"},401,p.headers);
  if(!env.GEMINI_API_KEY)return json({error:"GEMINI_API_KEY is not configured."},503,p.headers);
  const upstream=await fetch("https://generativelanguage.googleapis.com/v1beta/models?key="+encodeURIComponent(env.GEMINI_API_KEY));
  const body=await upstream.text(),headers=new Headers(p.headers);
  headers.set("Content-Type","application/json; charset=utf-8");headers.set("Cache-Control","no-store");
  return new Response(body,{status:upstream.status,headers});
}