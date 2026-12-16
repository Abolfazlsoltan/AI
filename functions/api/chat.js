function cors(request, env) {
  const origin = request.headers.get("Origin");
  const headers = new Headers({"Access-Control-Allow-Methods":"POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type, Authorization","Access-Control-Max-Age":"86400","Vary":"Origin","Cache-Control":"no-store"});
  const allowed = (env.ALLOWED_ORIGIN || "").trim();
  if (origin && allowed && origin !== allowed) return { error: true, headers };
  if (origin && allowed === origin) headers.set("Access-Control-Allow-Origin", origin);
  return { error: false, headers };
}
function authorized(request, env) {
  if (!env.APP_ACCESS_TOKEN) return true;
  return request.headers.get("Authorization") === "Bearer " + env.APP_ACCESS_TOKEN;
}
export async function onRequestOptions(context) {
  const policy = cors(context.request, context.env);
  return new Response(null,{status:policy.error?403:204,headers:policy.headers});
}
export async function onRequestPost(context) {
  const {request,env}=context, policy=cors(request,env), headers=policy.headers;
  if(policy.error)return new Response("Origin not allowed",{status:403,headers});
  if(!authorized(request,env))return new Response(JSON.stringify({error:{message:"Unauthorized"}}),{status:401,headers});
  if(!env.GEMINI_API_KEY)return new Response(JSON.stringify({error:{message:"GEMINI_API_KEY is not configured."}}),{status:503,headers});
  const length=Number(request.headers.get("Content-Length")||0);
  if(length>12*1024*1024)return new Response(JSON.stringify({error:{message:"Request is too large (12 MB maximum)."}}),{status:413,headers});
  let incoming;
  try{incoming=await request.json();}catch{return new Response(JSON.stringify({error:{message:"Invalid JSON body."}}),{status:400,headers});}
  const model=String(incoming.model||"");
  if(!/^[a-zA-Z0-9._-]{1,100}$/.test(model))return new Response(JSON.stringify({error:{message:"Invalid model identifier."}}),{status:400,headers});
  delete incoming.model;
  const url="https://generativelanguage.googleapis.com/v1beta/models/"+encodeURIComponent(model)+":streamGenerateContent?alt=sse&key="+encodeURIComponent(env.GEMINI_API_KEY);
  const upstream=await fetch(url,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(incoming)});
  if(!upstream.ok){const body=await upstream.text();headers.set("Content-Type","application/json; charset=utf-8");return new Response(body,{status:upstream.status,headers});}
  headers.set("Content-Type","text/event-stream; charset=utf-8");headers.set("X-Accel-Buffering","no");
  return new Response(upstream.body,{status:200,headers});
}