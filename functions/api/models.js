function cors(request, env) {
  const origin = request.headers.get("Origin");
  const headers = new Headers({"Access-Control-Allow-Methods":"GET, POST, OPTIONS","Access-Control-Allow-Headers":"Content-Type, Authorization","Access-Control-Max-Age":"86400","Vary":"Origin"});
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
  return new Response(null, { status: policy.error ? 403 : 204, headers: policy.headers });
}
export async function onRequestGet(context) {
  const { request, env } = context, policy = cors(request, env);
  if (policy.error) return new Response("Origin not allowed", { status: 403, headers: policy.headers });
  if (!authorized(request, env)) return new Response(JSON.stringify({error:"Unauthorized"}), {status:401,headers:{"Content-Type":"application/json"}});
  if (!env.GEMINI_API_KEY) return new Response(JSON.stringify({error:"GEMINI_API_KEY is not configured."}), {status:503,headers:{"Content-Type":"application/json"}});
  const upstream = await fetch("https://generativelanguage.googleapis.com/v1beta/models?key=" + encodeURIComponent(env.GEMINI_API_KEY));
  const body = await upstream.text();
  const headers = new Headers(policy.headers); headers.set("Content-Type","application/json; charset=utf-8"); headers.set("Cache-Control","no-store");
  return new Response(body,{status:upstream.status,headers});
}