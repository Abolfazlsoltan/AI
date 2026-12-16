function cors(request,env) {
  const origin=request.headers.get("Origin");
  const headers=new Headers({"Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type, Authorization","Access-Control-Max-Age":"86400","Vary":"Origin","Cache-Control":"no-store"});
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
export async function onRequestPost(context) {
  const {request,env}=context,p=cors(request,env),headers=p.headers;
  if(p.error)return json({error:{message:"Origin not allowed"}},403,headers);
  if(!authorized(request,env))return json({error:{message:"Unauthorized"}},401,headers);
  if(!env.GEMINI_API_KEY)return json({error:{message:"GEMINI_API_KEY is not configured."}},503,headers);
  const raw=await request.text();
  if(new TextEncoder().encode(raw).byteLength>12*1024*1024)return json({error:{message:"Request is too large (12 MB maximum)."}},413,headers);
  let incoming;
  try{incoming=JSON.parse(raw);}catch{return json({error:{message:"Invalid JSON body."}},400,headers);}
  if(!incoming||typeof incoming!=="object"||Array.isArray(incoming))return json({error:{message:"Invalid request body."}},400,headers);
  const model=String(incoming.model||"");
  if(!/^[a-zA-Z0-9._-]{1,100}$/.test(model))return json({error:{message:"Invalid model identifier."}},400,headers);
  delete incoming.model;
  const url="https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(model)+":streamGenerateContent?alt=sse&key="+encodeURIComponent(env.GEMINI_API_KEY);
  const upstream=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(incoming)});
  if(!upstream.ok){const body=await upstream.text();const resultHeaders=new Headers(headers);resultHeaders.set("Content-Type","application/json; charset=utf-8");return new Response(body,{status:upstream.status,headers:resultHeaders});}
  const streamHeaders=new Headers(headers);streamHeaders.set("Content-Type","text/event-stream; charset=utf-8");streamHeaders.set("X-Accel-Buffering","no");
  return new Response(upstream.body,{status:200,headers:streamHeaders});
}