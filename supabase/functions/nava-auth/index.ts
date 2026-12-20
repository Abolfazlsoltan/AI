import "jsr:@supabase/functions-js/edge-runtime.d.ts";
const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, apikey, content-type, x-client-info",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Cache-Control": "no-store"
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...corsHeaders, "Content-Type": "application/json; charset=utf-8" } });
const sha256Hex = async (value: string) =>
  Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value))), b => b.toString(16).padStart(2, "0")).join("");
async function adminFetch(path: string, init: RequestInit = {}) {
  return fetch(supabaseUrl + path, { ...init, headers: {
    apikey: serviceKey, Authorization: "Bearer " + serviceKey, "Content-Type": "application/json", ...init.headers
  }});
}
Deno.serve(async (req: Request) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ error: "POST required" }, 405);
  try {
    const input = await req.json().catch(() => ({}));
    const token = String(input?.token || "");
    if (!/^[a-f0-9]{64}$/.test(token)) return json({ error: "پیوند ورود معتبر نیست یا منقضی شده است." }, 401);
    const consumed = await adminFetch("/rest/v1/rpc/nava_consume_auth_handoff", {
      method: "POST", body: JSON.stringify({ p_token_hash: await sha256Hex(token) })
    });
    if (!consumed.ok) return json({ error: "بررسی پیوند ورود انجام نشد." }, 503);
    const userId = await consumed.json();
    if (typeof userId !== "string" || !userId) return json({ error: "پیوند ورود قبلاً استفاده شده یا منقضی شده است." }, 401);
    const userResponse = await adminFetch("/auth/v1/admin/users/" + encodeURIComponent(userId));
    if (!userResponse.ok) return json({ error: "حساب کاربری پیدا نشد." }, 404);
    const user = await userResponse.json();
    if (!user?.email || !user.email_confirmed_at) return json({ error: "ایمیل این حساب هنوز تأیید نشده است." }, 403);
    const generated = await adminFetch("/auth/v1/admin/generate_link", {
      method: "POST", body: JSON.stringify({ type: "magiclink", email: user.email })
    });
    const linkData = await generated.json().catch(() => ({}));
    // The GoTrue admin REST endpoint returns hashed_token at the response root.
    // The Supabase JS SDK wraps it under data.properties, so accept both forms.
    const tokenHash = linkData?.hashed_token ?? linkData?.properties?.hashed_token;
    if (!generated.ok || !tokenHash) return json({ error: "ساخت نشست ورود برای برنامه ناموفق بود." }, 502);
    return json({ token_hash: tokenHash, type: "magiclink" });
  } catch (error) {
    return json({ error: String(error).replace(/^Error:\s*/, "").slice(0, 300) || "Auth exchange failed" }, 500);
  }
});
