# Nava AI — Android

A Persian, RTL, Android-first AI chat PWA. Install it from Chrome for Android as a standalone app. The project is deliberately focused on Android browser and Android-local runtimes.

## Features

- ChatGPT-inspired mobile chat interface, RTL Persian UI and dark/light themes
- Installable PWA with cached app shell
- Gemini API with live model discovery, streaming responses and Google Search tool support
- Puter.js provider (no personal provider API key; account / service terms may apply)
- WebLLM local browser inference on compatible Android WebGPU devices
- llmf-compatible local endpoint support for an Android Termux setup
- Conversation history in IndexedDB, search, delete, export, regenerate and copy
- Image/PDF/text file attachments (Gemini), Markdown and code blocks
- Optional speech-to-text where supported by the browser
- Cloudflare Pages Functions proxy for keeping Gemini key server-side

## Install on Android

1. Deploy this repository to HTTPS using the included GitHub Pages workflow.
2. Open the published URL in Chrome on Android.
3. Open Chrome's menu and choose **Install app** (or **Add to Home screen**).
4. Launch Nava AI from the home screen.

The UI and PWA shell can reopen offline after first installation, but cloud AI providers need an internet connection. WebLLM downloads its model on first use and then runs inference locally when the device/browser supports WebGPU.

## Choose an AI engine

Open **Settings → اتصال هوش مصنوعی**:

- **Gemini** — create a key in [Google AI Studio](https://aistudio.google.com/app/apikey). Direct mode stores it in this browser's IndexedDB and is intended for personal use only. For a safer deployment use the Cloudflare proxy described below. Gemini free access has model-specific quota/rate limits; it is not unlimited.
- **Puter.js** — loaded on demand from the official CDN. It avoids your own API key, but it does not guarantee every model is free or unlimited. Puter's user-pays model, account flow and model availability determine usage and potential charges.
- **WebLLM** — runs a small selected model in the browser with WebGPU, without an inference server or API key. Model download and memory use can be significant; Android GPU/driver compatibility varies, so it may fail even when WebGPU is exposed.
- **llmf** — connect this app to your own OpenAI-compatible endpoint, for example a local Termux service. Nava AI does not install or manage Python/Termux. The endpoint must expose /v1/chat/completions, support streaming SSE and allow requests from this app's origin. CORS and Android loopback/mixed-content rules may require local server configuration.

See [ANDROID_ENGINES.md](./ANDROID_ENGINES.md) for engine details and trade-offs.

## Deploy the static PWA with GitHub Pages

1. In GitHub, open **Settings → Pages**.
2. Under **Build and deployment**, choose **GitHub Actions**.
3. The included workflow deploys the static PWA whenever a commit is pushed to main.
4. Wait for the workflow to finish and open the Pages URL.
5. Install it from Chrome on Android.

GitHub Pages is static hosting; it does not run Cloudflare Pages Functions.

## Optional Gemini proxy on Cloudflare Pages

To keep the Gemini key off the browser:

1. Create a Cloudflare Pages project connected to this repository. Use the repository root as the project root and / as the output directory; no build command is required.
2. Add GEMINI_API_KEY as an encrypted secret in Pages environment variables.
3. Strongly recommended: set a long random APP_ACCESS_TOKEN secret and set ALLOWED_ORIGIN to the exact deployed app origin (for example https://your-project.pages.dev).
4. Deploy. The functions/api/chat.js and functions/api/models.js endpoints forward requests to Gemini and stream the answer.
5. In Nava AI Settings, choose Gemini → Secure proxy. Leave the proxy URL blank when app and API share the same origin. Enter the Pages origin only if the app is hosted elsewhere. Enter the same APP_ACCESS_TOKEN if configured.

This proxy includes a request-size limit and model-ID validation, but it is not a complete public multi-user gateway. For public access, add proper per-user authentication, abuse prevention and rate limiting. Do not distribute one shared proxy token publicly.

## Privacy and storage

- Chats, settings and direct-mode API keys are stored in the current browser profile using IndexedDB.
- There is no account system or cloud synchronization. Clearing site data removes local chats and settings.
- Prompts and attachments are sent to the selected AI provider. Avoid sending passwords, private keys or other sensitive material.
- Anonymous free endpoints used by llmf may be unofficial and unstable; do not send private information to them.

## Android-only scope

Apple Private Cloud Compute and Windows Foundry Local are not included because they are not Android options. llamadart is a Flutter/Dart route for a separately built native Android APK, not a drop-in JavaScript module for this PWA. LiteRT.js is not presented as an AI-chat provider until a complete Android-compatible conversational model integration is validated.

## Development

Serve this folder over HTTPS or localhost (service workers and PWA installation require a secure context). For local testing:

~~~bash
python -m http.server 8000
~~~

Open http://localhost:8000 in a browser. This local server does not configure any API key or provider.

## License

MIT. The UI and application code are original; no third-party application source code is copied.
