function qwenHeaders(settings) {
  const headers = { "Content-Type": "application/json" };
  if (settings.qwenProxyToken) headers.Authorization = "Bearer " + settings.qwenProxyToken;
  return headers;
}
export async function streamQwen({ messages, settings, signal, onChunk }) {
  const base = (settings.qwenEndpoint || "").trim().replace(/\/+$/, "");
  const url = (base || "") + "/api/qwen/chat";
  const history = messages.filter(m => ["user", "assistant"].includes(m.role)).slice(-24).map(m => ({
    role: m.role,
    content: String(m.content || "")
  }));
  if (settings.systemPrompt?.trim()) history.unshift({ role: "system", content: settings.systemPrompt.trim() });
  const response = await fetch(url, {
    method: "POST",
    headers: qwenHeaders(settings),
    signal,
    body: JSON.stringify({
      model: settings.qwenModel || "Qwen3-4B-2507-abliterated",
      messages: history,
      stream: true,
      temperature: Number(settings.temperature ?? 0.7),
      max_tokens: 2048
    })
  });
  if (!response.ok) {
    let detail = "";
    try { const data = await response.json(); detail = data?.error?.message || data?.error || ""; } catch {}
    if (response.status === 401 || response.status === 403) throw new Error("توکن دسترسی API ابری Qwen معتبر نیست.");
    if (response.status === 503) throw new Error("سرویس Qwen هنوز پیکربندی یا راه‌اندازی نشده است.");
    throw new Error("خطای سرویس Qwen (" + response.status + "): " + detail);
  }
  if (!response.body) throw new Error("پاسخ جریانی Qwen در دسترس نیست.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "", fullText = "";
  try {
    while (true) {
      if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() || "";
      for (const line of lines) {
        if (!line.startsWith("data:")) continue;
        const raw = line.slice(5).trim();
        if (!raw || raw === "[DONE]") continue;
        let event;
        try { event = JSON.parse(raw); } catch { continue; }
        if (event.error) throw new Error(event.error.message || "خطای سرویس Qwen");
        const part = event.choices?.[0]?.delta?.content || "";
        if (part) { fullText += part; onChunk(part); }
      }
    }
  } finally { reader.releaseLock(); }
  if (!fullText.trim()) throw new Error("سرویس Qwen پاسخ متنی برنگرداند.");
  return fullText;
}
