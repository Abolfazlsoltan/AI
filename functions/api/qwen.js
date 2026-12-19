function cors(request, env) {
  const origin = request.headers.get("Origin");
  const headers = new Headers({
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type, Authorization",
    "Access-Control-Max-Age": "86400",
    "Vary": "Origin",
    "Cache-Control": "no-store"
  });
  const allowed = (env.ALLOWED_ORIGIN || "").trim();
  if (origin && allowed && origin !== allowed) return { error: true, headers };
  if (origin && allowed === origin) headers.set("Access-Control-Allow-Origin", origin);
  return { error: false, headers };
}
function json(body, status, headers) {
  const output = new Headers(headers);
  output.set("Content-Type", "application/json; charset=utf-8");
  output.set("Cache-Control", "no-store");
  return new Response(JSON.stringify(body), { status, headers: output });
}
function authorized(request, env) {
  return !!env.APP_ACCESS_TOKEN && request.headers.get("Authorization") === "Bearer " + env.APP_ACCESS_TOKEN;
}
function endpointUrl(env) {
  const base = (env.QWEN_ENDPOINT_URL || "").trim().replace(/\/+$/, "");
  if (!base) return "";
  return /\/v1$/i.test(base) ? base + "/chat/completions" : base + "/v1/chat/completions";
}
export async function onRequestOptions(context) {
  const p = cors(context.request, context.env);
  return new Response(null, { status: p.error ? 403 : 204, headers: p.headers });
}
export async function onRequestGet(context) {
  const { request, env } = context;
  const p = cors(request, env);
  if (p.error) return json({ error: "Origin not allowed" }, 403, p.headers);
  if (!authorized(request, env)) return json({ error: "Unauthorized" }, 401, p.headers);
  const url = endpointUrl(env);
  if (!url || !env.QWEN_API_TOKEN) return json({ error: "QWEN_ENDPOINT_URL and QWEN_API_TOKEN must be configured as server secrets." }, 503, p.headers);
  const health = url.replace(/\/v1\/chat\/completions$/i, "/health");
  try {
    const upstream = await fetch(health, { headers: { Authorization: "Bearer " + env.QWEN_API_TOKEN } });
    if (!upstream.ok) return json({ error: "The Qwen inference endpoint is not healthy yet.", upstream_status: upstream.status }, 503, p.headers);
    return json({ ok: true, model: env.QWEN_MODEL || "Qwen3-4B-2507-abliterated" }, 200, p.headers);
  } catch {
    return json({ error: "Could not reach the Qwen inference endpoint." }, 502, p.headers);
  }
}
export async function onRequestPost(context) {
  const { request, env } = context;
  const p = cors(request, env);
  if (p.error) return json({ error: { message: "Origin not allowed" } }, 403, p.headers);
  if (!authorized(request, env)) return json({ error: { message: "Unauthorized" } }, 401, p.headers);
  const url = endpointUrl(env);
  if (!url || !env.QWEN_API_TOKEN) return json({ error: { message: "QWEN_ENDPOINT_URL and QWEN_API_TOKEN must be configured as server secrets." } }, 503, p.headers);
  const raw = await request.text();
  if (new TextEncoder().encode(raw).byteLength > 2 * 1024 * 1024) return json({ error: { message: "Request is too large (2 MB maximum)." } }, 413, p.headers);
  let incoming;
  try { incoming = JSON.parse(raw); } catch { return json({ error: { message: "Invalid JSON body." } }, 400, p.headers); }
  if (!incoming || typeof incoming !== "object" || Array.isArray(incoming) || !Array.isArray(incoming.messages)) return json({ error: { message: "Invalid chat request." } }, 400, p.headers);
  const messages = incoming.messages.filter(m => m && ["system", "user", "assistant"].includes(m.role) && typeof m.content === "string").slice(-25);
  if (!messages.length) return json({ error: { message: "At least one message is required." } }, 400, p.headers);
  const payload = {
    messages,
    stream: true,
    temperature: Math.max(0, Math.min(1.5, Number(incoming.temperature ?? 0.7))),
    max_tokens: Math.max(1, Math.min(4096, Number(incoming.max_tokens ?? 2048)))
  };
  const model = String(env.QWEN_MODEL || incoming.model || "").trim();
  if (model) payload.model = model;
  let upstream;
  try {
    upstream = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": "Bearer " + env.QWEN_API_TOKEN },
      body: JSON.stringify(payload),
      signal: request.signal
    });
  } catch {
    return json({ error: { message: "Could not reach the Qwen inference endpoint." } }, 502, p.headers);
  }
  if (!upstream.ok) {
    const detail = await upstream.text();
    return json({ error: { message: "Qwen inference endpoint returned HTTP " + upstream.status + ".", detail: detail.slice(0, 1200) } }, upstream.status, p.headers);
  }
  const headers = new Headers(p.headers);
  headers.set("Content-Type", "text/event-stream; charset=utf-8");
  headers.set("X-Accel-Buffering", "no");
  return new Response(upstream.body, { status: 200, headers });
}
