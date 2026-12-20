// Nava AI cloud gateway. Provider credentials are stored in Supabase Vault and never returned.
import "jsr:@supabase/functions-js/edge-runtime.d.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Cache-Control": "no-store"
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8" } });
const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const admin = (path: string, init: RequestInit = {}) =>
  fetch(supabaseUrl + "/rest/v1/" + path, { ...init, headers: { apikey: serviceKey, Authorization: "Bearer " + serviceKey, "Content-Type": "application/json", ...init.headers } });
const rpc = async (name: string, args: Record<string, unknown>) => {
  const r = await admin("rpc/" + name, { method: "POST", body: JSON.stringify(args) });
  if (!r.ok) throw new Error("Vault operation failed: " + r.status);
  return r.json();
};
const userFor = async (token: string) => {
  const r = await fetch(supabaseUrl + "/auth/v1/user", { headers: { apikey: Deno.env.get("SUPABASE_ANON_KEY") || serviceKey, Authorization: "Bearer " + token } });
  if (!r.ok) return null;
  return r.json();
};
const isAdmin = async (id: string) => {
  const r = await admin("nava_admins?user_id=eq." + encodeURIComponent(id) + "&select=user_id");
  return r.ok && (await r.json()).length > 0;
};
const audit = async (actor: string, action: string, target?: string, metadata: Record<string, unknown> = {}) => {
  await admin("nava_admin_audit", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ actor_id: actor, action, target, metadata }) });
};
const event = async (u: string, body: Record<string, unknown>) => {
  await admin("nava_events", { method: "POST", headers: { Prefer: "return=minimal" }, body: JSON.stringify({ user_id: u, ...body }) });
};
const getConfig = async () => {
  const r = await admin("nava_app_config?id=eq.1&select=config,revision");
  if (!r.ok) throw new Error("Cloud config unavailable");
  return (await r.json())[0] || { config: {}, revision: 1 };
};
const secret = (name: string) => rpc("nava_read_secret", { p_name: name });
const quota = (user: string, bucket: string, limit: number, windowSeconds: number) => rpc("nava_consume_quota", { p_user: user, p_bucket: bucket, p_limit: limit, p_window_seconds: windowSeconds });
const randomHex = (size = 32) => Array.from(crypto.getRandomValues(new Uint8Array(size)), b => b.toString(16).padStart(2, "0")).join("");
const sha256Hex = async (value: string) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))), b => b.toString(16).padStart(2, "0")).join("");
const readBody = async (req: Request) => {
  const raw = await req.text();
  if (new TextEncoder().encode(raw).byteLength > 25 * 1024 * 1024) throw new Error("Request too large (25 MB max)");
  return JSON.parse(raw);
};
const sse = (upstream: Response, headers: HeadersInit = {}) => new Response(upstream.body, { status: upstream.status, headers: { ...corsHeaders, ...headers, "Content-Type": upstream.headers.get("content-type") || "text/event-stream; charset=utf-8", "X-Accel-Buffering": "no" } });

Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "POST required" }, 405);
  const auth = req.headers.get("Authorization") || "";
  const token = auth.replace(/^Bearer\s+/i, "");
  const user = token ? await userFor(token) : null;
  if (!user?.id) return json({ error: "Sign in required", code: "AUTH_REQUIRED" }, 401);
  let input: Record<string, any>;
  try { input = await readBody(req); } catch { return json({ error: "Invalid or oversized JSON body" }, 400); }
  const action = String(input.action || "chat");
  const configRow = await getConfig();
  const config = configRow.config || {};
  const traceId = crypto.randomUUID();
  try {
    if (action === "bootstrap") {
      const claimed = await rpc("nava_claim_first_admin", {
        p_user: user.id,
        p_email: user.email || null,
        p_token: String(input.token || "")
      }).catch(() => false);
      if (!claimed) return json({ error: "Invalid bootstrap token or bootstrap has already been claimed" }, 403);
      return json({ ok: true });
    }
    const owner = await isAdmin(user.id);
    if (action.startsWith("admin-") && !owner) return json({ error: "Admin access required" }, 403);
    if (action === "config-get") return json({ config, revision: configRow.revision, admin: owner });
    if (action === "auth-handoff-create") {
      if (!(await quota(user.id, "auth-handoff", 10, 3600))) return json({ error: "تعداد تلاش‌های ورود بیش از حد است؛ کمی بعد دوباره امتحان کن." }, 429);
      const handoff = randomHex(32);
      const tokenHash = await sha256Hex(handoff);
      await admin("nava_auth_handoffs?expires_at=lt." + encodeURIComponent(new Date().toISOString()), { method: "DELETE" });
      const stored = await admin("nava_auth_handoffs", {
        method: "POST", headers: { Prefer: "return=minimal" },
        body: JSON.stringify({ token_hash: tokenHash, user_id: user.id, expires_at: new Date(Date.now() + 180000).toISOString() })
      });
      if (!stored.ok) throw new Error("Could not create one-time app sign-in handoff");
      return json({ token: handoff, expiresIn: 180 });
    }
    if (action === "admin-config-save") {
      const next = input.config;
      if (!next || typeof next !== "object" || JSON.stringify(next).length > 30000) return json({ error: "Invalid config" }, 400);
      const r = await admin("nava_app_config?id=eq.1", { method: "PATCH", headers: { Prefer: "return=representation" }, body: JSON.stringify({ config: next, revision: (configRow.revision || 0) + 1, updated_at: new Date().toISOString(), updated_by: user.id }) });
      if (!r.ok) throw new Error("Could not save config");
      await audit(user.id, "config-update", undefined, { revision: (configRow.revision || 0) + 1 });
      return json({ ok: true, revision: (configRow.revision || 0) + 1 });
    }
    if (action === "admin-secret-set") {
      const name = String(input.name || "");
      const value = String(input.value || "");
      if (!/^(KITANI_API_KEY|OPENAI_API_KEY|GEMINI_API_KEY|IMAGE_API_KEY)$/.test(name) || value.length < 12 || value.length > 4096) return json({ error: "Invalid provider secret" }, 400);
      await rpc("nava_store_secret", { p_name: name, p_value: value, p_description: "Nava AI provider credential", p_updated_by: user.id });
      await audit(user.id, "secret-update", name);
      return json({ ok: true, name });
    }
    if (action === "admin-secret-delete") {
      const name = String(input.name || "");
      if (!/^(KITANI_API_KEY|OPENAI_API_KEY|GEMINI_API_KEY|IMAGE_API_KEY)$/.test(name)) return json({ error: "Invalid provider secret" }, 400);
      await rpc("nava_delete_secret", { p_name: name });
      await audit(user.id, "secret-delete", name);
      return json({ ok: true });
    }
    if (action === "admin-events") {
      const r = await admin("nava_events?select=id,trace_id,user_id,conversation_id,level,event_type,stage,provider,model,code,message,metadata,created_at&order=created_at.desc&limit=200");
      if (!r.ok) throw new Error("Could not load diagnostics");
      return json({ events: await r.json() });
    }
    if (action === "event") {
      const level = ["debug","info","warning","error","critical"].includes(input.level) ? input.level : "info";
      await event(user.id, { trace_id: input.traceId || traceId, conversation_id: String(input.conversationId || "").slice(0,120), level, event_type: String(input.eventType || "client-event").slice(0,80), stage: String(input.stage || "").slice(0,80), code: String(input.code || "").slice(0,80), message: String(input.message || "").slice(0,500), metadata: input.metadata && typeof input.metadata === "object" ? input.metadata : {} });
      return json({ ok: true, traceId });
    }
    if (action === "sync-pull") {
      const r = await admin("nava_conversations?user_id=eq." + user.id + "&select=id,title,payload,created_at,updated_at&order=updated_at.desc&limit=200");
      if (!r.ok) throw new Error("Sync read failed");
      return json({ conversations: await r.json() });
    }
    if (action === "sync-push") {
      const c = input.conversation;
      if (!c?.id || typeof c.id !== "string" || JSON.stringify(c).length > 2_000_000) return json({ error: "Invalid conversation payload" }, 400);
      const r = await admin("nava_conversations?on_conflict=user_id,id", { method: "POST", headers: { Prefer: "resolution=merge-duplicates,return=minimal" }, body: JSON.stringify({ user_id: user.id, id: c.id, title: String(c.title || "گفتگوی جدید").slice(0,160), payload: c, created_at: new Date(c.createdAt || Date.now()).toISOString(), updated_at: new Date(c.updatedAt || Date.now()).toISOString() }) });
      if (!r.ok) throw new Error("Sync write failed: " + r.status);
      return json({ ok: true });
    }
    if (action === "sync-delete") {
      const id = encodeURIComponent(String(input.id || ""));
      const r = await admin("nava_conversations?user_id=eq." + user.id + "&id=eq." + id, { method: "DELETE" });
      if (!r.ok) throw new Error("Sync delete failed");
      return json({ ok: true });
    }
    if (action === "models") return json({ primary: config.primary, delegation: config.delegation, image: config.image, webSearch: config.webSearch, capabilities: { primary: ["text","reasoning"], specialist: ["web-search","pdf","image-understanding","image-generation"], collaboration: true } });
    if (action === "image-generate") {
      if (!(await quota(user.id, "image", 5, 3600))) return json({ error: "سهمیهٔ تولید تصویر موقتاً پر شده است؛ یک ساعت دیگر دوباره امتحان کن." }, 429);
      const key = await secret("OPENAI_API_KEY").catch(() => null);
      if (!key) return json({ error: "Image provider is not configured in the admin panel" }, 503);
      const prompt = String(input.prompt || "").slice(0, 4000);
      if (!prompt.trim()) return json({ error: "Image prompt required" }, 400);
      const model = String(config.image?.model || "gpt-image-2.5-flare");
      const upstream = await fetch("https://api.openai.com/v1/images/generations", { method: "POST", headers: { Authorization: "Bearer " + key, "Content-Type": "application/json" }, body: JSON.stringify({ model, prompt, size: input.size || config.image?.defaultSize || "1024x1024", n: 1 }) });
      const data = await upstream.json();
      if (!upstream.ok) throw new Error(data?.error?.message || "Image generation failed");
      await event(user.id, { trace_id: traceId, level: "info", event_type: "image-generation", provider: "openai", model, message: "Image generated" });
      return json({ data: data.data, model, traceId });
    }
    if (action === "chat") {
      if (!(await quota(user.id, "chat", 60, 60))) return json({ error: "تعداد درخواست‌ها زیاد است؛ کمی صبر کن." }, 429);
      const messages = Array.isArray(input.messages) ? input.messages.slice(-30) : [];
      const last = messages.filter((m: any) => m.role === "user").at(-1);
      const wantsSearch = !!input.webSearch || !!config.webSearch?.forceSearch;
      const attachments = Array.isArray(last?.attachments) ? last.attachments.slice(0,8) : [];
      const needSpecialist = attachments.some((a: any) => a.mimeType === "application/pdf" || String(a.mimeType || "").startsWith("image/")) || wantsSearch;
      let specialistSummary = "";
      const specialistKey = await secret("OPENAI_API_KEY").catch(() => null);
      if (needSpecialist && config.delegation?.enabled && specialistKey) {
        const inputContent: any[] = [{ type: "input_text", text: "Perform only the specialist task requested. For web search, find current trustworthy sources and cite URLs. For files/images/PDFs, extract relevant facts and uncertainty. Return concise findings for the primary Abliterated model; do not write the final user answer." }];
        for (const a of attachments) {
          if (a.dataUrl && String(a.mimeType).startsWith("image/")) inputContent.push({ type: "input_image", image_url: a.dataUrl });
          else if (a.dataUrl && a.mimeType === "application/pdf") inputContent.push({ type: "input_file", filename: a.name, file_data: a.dataUrl });
          else if (a.text) inputContent.push({ type: "input_text", text: "File " + a.name + ":\n" + String(a.text).slice(0,60000) });
        }
        if (wantsSearch) inputContent.push({ type: "input_text", text: "Search the web for: " + String(last?.content || "").slice(0,4000) });
        const model = String(config.delegation?.model || "gpt-6-luna");
        const resp = await fetch("https://api.openai.com/v1/responses", { method: "POST", headers: { Authorization: "Bearer " + specialistKey, "Content-Type": "application/json" }, body: JSON.stringify({ model, tools: wantsSearch ? [{ type: "web_search" }] : undefined, input: [{ role: "user", content: inputContent }] }) });
        const data = await resp.json();
        if (!resp.ok) throw new Error(data?.error?.message || "Specialist task failed");
        specialistSummary = (data.output || []).flatMap((o: any) => o.content || []).filter((c: any) => c.type === "output_text").map((c: any) => c.text).join("\n");
        await event(user.id, { trace_id: traceId, level: "info", event_type: "specialist-delegation", provider: "openai", model, message: "Specialist result returned to primary model", metadata: { webSearch: wantsSearch, attachments: attachments.map((a: any) => a.mimeType) } });
      }
      const kitaniKey = await secret("KITANI_API_KEY").catch(() => null);
      if (!kitaniKey) return json({ error: "Kitani API key is not configured in the Nava admin panel", code: "PRIMARY_KEY_MISSING" }, 503);
      const system = String(input.systemPrompt || "");
      const history = messages.map((m: any) => ({ role: m.role === "assistant" ? "assistant" : "user", content: String(m.content || "").slice(0,60000) }));
      const promptMessages = [{ role: "system", content: system + (specialistSummary ? "\n\nگزارش متخصص (ابزار کمکی؛ پاسخ نهایی را خودت بساز):\n" + specialistSummary.slice(0,30000) : "") }, ...history];
      const model = String(config.primary?.model || "qwen/qwen4-35b-a3b-abliterated");
      let upstream: Response;
      try {
        upstream = await fetch("https://api.kitani.ai/v1/chat/completions", {
          method: "POST",
          headers: { Authorization: "Bearer " + kitaniKey, "Content-Type": "application/json" },
          body: JSON.stringify({ model, messages: promptMessages, stream: true, temperature: Number(input.temperature ?? 0.7), max_tokens: 4096, reasoning_effort: input.thinking ? (input.reasoningEffort || "medium") : "none" }),
          signal: AbortSignal.any([req.signal, AbortSignal.timeout(115000)])
        });
      } catch (error) {
        const timedOut = error instanceof Error && error.name === "TimeoutError";
        const message = timedOut
          ? "سرویس مدل در زمان تعیین‌شده پاسخ نداد؛ دوباره تلاش کن."
          : "درخواست مدل لغو یا قطع شد.";
        await event(user.id, { trace_id: traceId, level: timedOut ? "error" : "warning", event_type: "provider-request", provider: "kitani", model, code: timedOut ? "UPSTREAM_TIMEOUT" : "UPSTREAM_ABORT", message });
        if (timedOut) return json({ error: message, code: "UPSTREAM_TIMEOUT", traceId }, 504);
        throw error;
      }
      if (!upstream.ok) { const detail = await upstream.text(); await event(user.id, { trace_id: traceId, level: "error", event_type: "provider-error", provider: "kitani", model, code: String(upstream.status), message: detail.slice(0,400) }); return new Response(detail, { status: upstream.status, headers: { ...corsHeaders, "Content-Type": "application/json" } }); }
      const transform = new TransformStream({
        transform(chunk, controller) {
          controller.enqueue(chunk);
        },
        flush() { event(user.id, { trace_id: traceId, level: "info", event_type: "chat-complete", provider: "kitani", model, message: "Primary response completed" }).catch(() => {}); }
      });
      return sse(upstream, { "X-Nava-Trace-Id": traceId });
    }
    return json({ error: "Unknown action" }, 400);
  } catch (error) {
    await event(user.id, { trace_id: traceId, level: "error", event_type: action, message: String(error).slice(0,500) });
    return json({ error: String(error).replace(/^Error:\s*/, ""), traceId }, 500);
  }
});
