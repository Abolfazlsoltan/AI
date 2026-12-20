import { supabase, signIn, signUp, signOut, gateway } from "../cloud.js";

const $ = (id) => document.getElementById(id);
const params = new URLSearchParams(location.search);
const nativeReturn = params.get("native") === "1" || localStorage.getItem("nava.auth.nativeReturn") === "1";
if (params.get("native") === "1") localStorage.setItem("nava.auth.nativeReturn", "1");

let mode = "signin";
let lastEmail = "";

function setMessage(id, message, error = false) {
  const node = $(id);
  node.textContent = message;
  node.hidden = !message;
  node.classList.toggle("error", !!error);
}
function showView(name) {
  $("auth-form-view").hidden = name !== "form";
  $("signed-in-view").hidden = name !== "signed";
  $("verify-email-view").hidden = name !== "verify";
}
function setMode(nextMode) {
  mode = nextMode;
  $("auth-title").textContent = mode === "signup" ? "حساب NavaAI بساز" : "به فضای شخصی‌ات وارد شو";
  $("auth-subtitle").textContent = mode === "signup" ? "با یک حساب، گفتگوهایت را بین دستگاه‌ها همراه داشته باش." : "برای همگام‌سازی گفتگوها، وارد حساب NavaAI شو.";
  $("submit-auth").textContent = mode === "signup" ? "ساخت حساب" : "ورود به حساب";
  $("switch-copy").textContent = mode === "signup" ? "قبلاً حساب ساخته‌ای؟" : "حساب نداری؟";
  $("switch-mode").textContent = mode === "signup" ? "ورود" : "ساخت حساب";
  $("password").autocomplete = mode === "signup" ? "new-password" : "current-password";
  setMessage("auth-message", "");
}
function busy(on) {
  $("submit-auth").disabled = on;
  $("submit-auth").textContent = on ? "در حال بررسی…" : mode === "signup" ? "ساخت حساب" : "ورود به حساب";
}
async function goBackToApp() {
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (!session) throw new Error("نشست ورود پیدا نشد؛ دوباره وارد حساب شو.");
  if (!nativeReturn) {
    location.replace("../?auth=complete");
    return;
  }
  setMessage("return-message", "در حال اتصال حساب به برنامه…");
  const response = await gateway("auth-handoff-create");
  const handoff = await response.json();
  if (!handoff.token) throw new Error("ساخت پیوند بازگشت ناموفق بود.");
  const callback = "navaai://auth/callback?token=" + encodeURIComponent(handoff.token);
  $("manual-app-link").href = callback;
  $("manual-app-link").hidden = false;
  localStorage.removeItem("nava.auth.nativeReturn");
  location.href = callback;
  setTimeout(() => setMessage("return-message", "اگر برنامه خودکار باز نشد، دکمهٔ «باز کردن NavaAI» را بزن."), 1400);
}
async function showSignedIn(user, autoReturn = false) {
  showView("signed");
  $("signed-in-email").textContent = user?.email || "حساب NavaAI متصل است.";
  if (autoReturn) {
    try { await goBackToApp(); }
    catch (error) { setMessage("return-message", error.message || "بازگشت به برنامه ناموفق بود.", true); }
  }
}
async function submitAuth(event) {
  event.preventDefault();
  const email = $("email").value.trim(), password = $("password").value;
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setMessage("auth-message", "یک نشانی ایمیل معتبر وارد کن.", true); return; }
  if (password.length < 8) { setMessage("auth-message", "گذرواژه باید دست‌کم ۸ نویسه داشته باشد.", true); return; }
  lastEmail = email;busy(true);setMessage("auth-message", "");
  try {
    if (mode === "signup") {
      const redirectTo = new URL("./login.html" + (nativeReturn ? "?native=1" : ""), location.href).href;
      const result = await signUp(email, password, { emailRedirectTo: redirectTo });
      if (result.error) throw result.error;
      if (!result.data.session) {
        showView("verify");
        $("verify-copy").textContent = "پیام تأیید برای " + email + " ارسال شد. لینک داخل ایمیل را باز کن؛ پس از تأیید، به این صفحه برمی‌گردی.";
        return;
      }
      await showSignedIn(result.data.user, true);
    } else {
      const result = await signIn(email, password);
      if (result.error) throw result.error;
      await showSignedIn(result.data.user, true);
    }
  } catch (error) { setMessage("auth-message", error.message || "ورود ناموفق بود.", true); }
  finally { busy(false); }
}
async function resendVerification() {
  if (!lastEmail) return;
  $("resend-verify").disabled = true;
  try {
    const redirectTo = new URL("./login.html" + (nativeReturn ? "?native=1" : ""), location.href).href;
    const { error } = await supabase.auth.resend({ type: "signup", email: lastEmail, options: { emailRedirectTo: redirectTo } });
    if (error) throw error;
    setMessage("verify-message", "ایمیل تأیید دوباره ارسال شد.");
  } catch (error) { setMessage("verify-message", error.message || "ارسال ایمیل انجام نشد.", true); }
  finally { $("resend-verify").disabled = false; }
}
$("auth-form").addEventListener("submit", submitAuth);
$("switch-mode").addEventListener("click", () => setMode(mode === "signin" ? "signup" : "signin"));
$("resend-verify").addEventListener("click", resendVerification);
$("return-to-app").addEventListener("click", async () => {
  $("return-to-app").disabled = true;
  try { await goBackToApp(); }
  catch (error) { setMessage("return-message", error.message || "بازگشت به برنامه ناموفق بود.", true); }
  finally { $("return-to-app").disabled = false; }
});
$("switch-account").addEventListener("click", async () => {
  await signOut();showView("form");$("email").value = lastEmail;setMode("signin");
});
$("back-to-login").addEventListener("click", () => { showView("form");setMode("signin"); });
try {
  const { data: { session }, error } = await supabase.auth.getSession();
  if (error) throw error;
  if (session?.user) await showSignedIn(session.user, true);
  else { showView("form");setMode("signin"); }
} catch (error) { showView("form");setMode("signin");setMessage("auth-message", error.message || "بارگذاری حساب ناموفق بود.", true); }
