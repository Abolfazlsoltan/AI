const API_ROOT = "https://generativelanguage.googleapis.com/v1beta";

function endpoint(settings, suffix) {
  if (settings.connectionMode === "proxy") {
    const base = (settings.proxyUrl || "").trim().replace(/\/+$/, "");
    return (base || "") + "/api/" + suffix;
  }
  return API_ROOT + "/" + suffix;
}

function authHeaders(settings) {
  const headers = { "Content-Type": "application/json" };
  if (settings.connectionMode === "proxy" && settings.proxyToken) {
    headers.Authorization = "Bearer " + settings.proxyToken;
  }
  return headers;
}

function withKey(url, settings) {
  if (settings.connectionMode === "proxy") return url;
  const separator = url.includes("?") ? "&" : "?";
  return url + separator + "key=" + encodeURIComponent(settings.apiKey || "");
}

async function parseError(response) {
  let payload = null;
  try { payload = await response.json(); } catch {}
  const detail = payload?.error?.message || payload?.message || response.statusText;
  if (response.status === 401 || response.status === 403) {
    return new Error("کلید Gemini معتبر نیست یا دسترسی پروژه محدود شده است. جزئیات: " + detail);
  }
  if (response.status === 429) {
    return new Error("سهمیه یا محدودیت نرخ Gemini پر شده است. کمی بعد دوباره امتحان کن. " + detail);
  }
  return new Error("خطای Gemini (" + response.status + "): " + detail);
}

export async function listGeminiModels(settings, signal) {
  if (settings.connectionMode !== "proxy" && !settings.apiKey) {
    throw new Error("ابتدا کلید Gemini را وارد کن.");
  }
  const response = await fetch(withKey(endpoint(settings, "models"), settings), {
    method: "GET",
    headers: authHeaders(settings),
    signal
  });
  if (!response.ok) throw await parseError(response);
  const data = await response.json();
  return (data.models || [])
    .filter((model) => (model.supportedGenerationMethods || []).includes("generateContent"))
    .map((model) => ({
      id: model.name.replace(/^models\//, ""),
      name: model.displayName || model.name.replace(/^models\//, ""),
      description: model.description || ""
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

function filePart(file) {
  const comma = file.dataUrl.indexOf(",");
  return {
    inline_data: {
      mime_type: file.mimeType,
      data: comma >= 0 ? file.dataUrl.slice(comma + 1) : file.dataUrl
    }
  };
}

export function toGeminiPayload(messages, settings) {
  const contents = [];
  for (const message of messages) {
    if (message.role !== "user" && message.role !== "assistant") continue;
    const parts = [];
    if (message.content) parts.push({ text: message.content });
    if (message.role === "user" && Array.isArray(message.attachments)) {
      for (const attachment of message.attachments) {
        if (attachment.dataUrl && attachment.mimeType !== "text/plain") parts.push(filePart(attachment));
        else if (attachment.text) parts.push({ text: "\n\nمحتوای فایل «" + attachment.name + "»:\n" + attachment.text });
      }
    }
    if (!parts.length) continue;
    contents.push({ role: message.role === "assistant" ? "model" : "user", parts });
  }

  const payload = {
    contents,
    generationConfig: {
      temperature: Number(settings.temperature ?? 0.7),
      maxOutputTokens: 4096
    }
  };
  if (settings.systemPrompt?.trim()) {
    payload.systemInstruction = { parts: [{ text: settings.systemPrompt.trim() }] };
  }
  if (settings.webSearch) payload.tools = [{ google_search: {} }];
  return payload;
}

function extractText(data) {
  return (data?.candidates?.[0]?.content?.parts || [])
    .map((part) => part.text || "")
    .join("");
}

export async function streamGemini({ messages, settings, signal, onChunk }) {
  if (settings.connectionMode !== "proxy" && !settings.apiKey) {
    throw new Error("برای استفاده از Gemini باید API Key را در تنظیمات وارد کنی.");
  }
  const model = settings.model || "gemini-2.5-flash";
  const url = settings.connectionMode === "proxy"
    ? withKey(endpoint(settings, "chat"), settings)
    : withKey(API_ROOT + "/models/" + encodeURIComponent(model) + ":streamGenerateContent?alt=sse", settings);
  const requestBody = toGeminiPayload(messages, settings);
  if (settings.connectionMode === "proxy") requestBody.model = model;
  const response = await fetch(url, {
    method: "POST",
    headers: authHeaders(settings),
    body: JSON.stringify(requestBody),
    signal
  });
  if (!response.ok) throw await parseError(response);
  if (!response.body) throw new Error("مرورگر امکان دریافت پاسخ جریانی را فراهم نکرد.");

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  let fullText = "";

  try {
    while (true) {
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
        if (event.error) throw new Error(event.error.message || "خطای سرویس Gemini");
        const text = extractText(event);
        if (text) {
          fullText += text;
          onChunk(text);
        }
      }
    }
    if (buffer.startsWith("data:")) {
      try {
        const event = JSON.parse(buffer.slice(5).trim());
        const text = extractText(event);
        if (text) { fullText += text; onChunk(text); }
      } catch {}
    }
  } finally {
    reader.releaseLock();
  }
  return fullText;
}
