# Nava AI — Android

A Persian, RTL, Android-first AI assistant delivered as both a native Capacitor APK and an installable PWA. The native APK bundles the app interface locally and uses Android WebView; cloud AI services and model downloads require internet access.

## Features

- ChatGPT-inspired mobile chat interface, RTL Persian UI and dark/light themes
- Installable PWA with cached app shell
- Automatic engine selection with fallback between configured Gemini, Puter, WebLLM and custom llmf options
- Gemini API with live model discovery, streaming responses and Google Search tool support
- Puter.js provider (no personal provider API key; account / service terms may apply)
- WebLLM local browser inference on compatible Android WebGPU devices
- OpenAI-compatible GGUF model API connection for local Termux/llama.cpp or temporary free Colab GPU runtimes
- Conversation history in IndexedDB, search, delete, export, regenerate and copy
- Image/PDF/text file attachments (Gemini), Markdown and code blocks
- Optional speech-to-text where supported by the browser
- Cloudflare Pages Functions proxy for keeping Gemini key server-side

## Install the native Android APK

1. Open the [latest Android release](https://github.com/Abolfazlsoltan/AI/releases/latest).
2. Download `Nava-AI.apk` from the release assets.
3. Open the downloaded APK on Android and approve installation. Android may ask you to allow installs from the app used to open the file.
4. Launch Nava AI from the app drawer.

The app checks for newer published versions when it starts and also has a manual check under **Settings → برنامه و به‌روزرسانی**. Android still requires the user to confirm installation of an APK; applications cannot silently install their own updates. The first APK built with the persistent personal signing key may need to replace an older test APK: uninstall the earlier test build first if Android reports a signature conflict.

### Install the PWA instead

1. Open the published GitHub Pages URL in Chrome for Android.
2. Open Chrome's menu and choose **Install app** (or **Add to Home screen**).
3. Launch Nava AI from the home screen.

The UI and PWA shell can reopen offline after first installation, but cloud AI providers need an internet connection. WebLLM downloads its model on first use and then runs inference locally when the device/browser supports WebGPU.

## Choose an AI engine

Open **Settings → اتصال هوش مصنوعی**:

- **Gemini** — create a key in [Google AI Studio](https://aistudio.google.com/app/apikey). Direct mode stores it in this browser's IndexedDB and is intended for personal use only. For a safer deployment use the Cloudflare proxy described below. Gemini free access has model-specific quota/rate limits; it is not unlimited.
- **Puter.js** — loaded on demand from the official CDN. It avoids your own API key, but it does not guarantee every model is free or unlimited. Puter's user-pays model, account flow and model availability determine usage and potential charges.
- **WebLLM** — runs a small selected model in the browser with WebGPU, without an inference server or API key. Model download and memory use can be significant; Android GPU/driver compatibility varies, so it may fail even when WebGPU is exposed.
- **GGUF API** — connect to an OpenAI-compatible llama.cpp endpoint. It works with a local Termux server or a temporary cloud model runtime from the Colab notebook. For Cloudflare Quick Tunnels Nava AI automatically requests non-streaming JSON because Quick Tunnels do not support SSE. The cloud runtime must be started manually and its temporary URL/key copied into settings.

See [ANDROID_ENGINES.md](./ANDROID_ENGINES.md) for engine details and trade-offs. For free Colab hosting of Qwen3 Abliterated GGUF, follow [COLAB_ABLITERATED_SETUP.md](./COLAB_ABLITERATED_SETUP.md).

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
- Temporary cloud endpoints such as Colab Quick Tunnels are public URLs protected by a bearer key and disappear when the runtime stops. Keep URL/key private and do not send sensitive information.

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

## Build the native Android APK

The repository also builds a native Android package with Capacitor and GitHub Actions. The APK contains the web UI as local assets; it is not a browser shortcut.

1. Open the repository's **Actions** tab.
2. Select **Build Nava AI Android APK** and open the latest successful run.
3. In **Artifacts**, download **Nava-AI-Android-APK** and extract `Nava-AI.apk`.
4. Open the APK on your Android phone and approve installation when Android asks.

Every push to `main` starts an APK build. You can also start one manually with **Run workflow**. Pull requests run the same build as a verification check. The workflow signs personal APK builds with a persistent debug key cached in GitHub Actions so subsequent builds can update the same installation. This is a personal/testing signature, not a Play Store production signing key.

### Native app notes

- The app's HTML, CSS, JavaScript and icon assets are packaged locally in the APK.
- Gemini direct mode works with the user's own Gemini API key. A secure proxy must be hosted separately and its full HTTPS origin entered in the app settings; GitHub Pages does not execute the included Cloudflare Functions.
- Puter.js and WebLLM load their runtime/model assets from their supported remote sources. First use needs internet access; WebLLM additionally depends on Android WebView/WebGPU and available memory.
- The GGUF API option can use a temporary Colab Quick Tunnel from Android; local Termux endpoints may still require Android cleartext-HTTP, loopback and CORS configuration.
- Phone-number sign-in and cloud synchronization are not enabled. Real SMS verification requires a configured authentication backend and SMS provider; the app explicitly labels this instead of pretending that a local PIN is a verified phone login.
- GitHub Actions publishes or refreshes the stable `android-latest` release on each successful main-branch build. The release includes the APK and version metadata. A scheduled build refreshes the signing-key cache so personal update signatures remain available.
