# Android AI engines

Nava AI is an Android-first installable web app (PWA). Its provider choices are limited to options that can be used from Android Chrome or an Android-local service.

## Automatic engine routing

Automatic routing is the default. When a Gemini key or secure proxy URL is configured, Nava AI tries Gemini first, then falls back to Puter, then WebLLM when WebGPU is available, and finally a custom llmf endpoint. The app clears a failed provider's partial output before retrying the next provider. Puter may still require its own sign-in/consent and is subject to its service limits. WebLLM requires a compatible Android WebView/GPU and sufficient free memory; WebGPU detection alone does not guarantee that a model can run.

Manual provider selection remains available in Settings for troubleshooting, but it is not required for normal use.

## Engine availability

| Engine | Android path | Important limitation |
|---|---|---|
| Gemini | Cloud API | Free tier is quota-limited; key in direct mode is only for personal use. |
| Puter.js | JavaScript SDK in Android browser | No personal API key, but not guaranteed free/unlimited; user account, service policy and selected model determine availability/cost. |
| WebLLM | In-browser WebGPU | Requires supported Android Chrome/GPU and free memory. Model files are large; some phones fail during GPU pipeline initialization. |
| llmf | Python/Termux on Android + OpenAI-compatible local endpoint | Requires the user to install/run Python/Termux service and configure endpoint CORS. The PWA does not install or run Termux. |

Apple Private Cloud Compute and Windows Foundry Local are not included because they are not Android runtimes. llamadart is a Flutter/Dart native-app route, not a drop-in PWA module; it can be used in a separate native Android APK in a later project stage. LiteRT.js is not shown as a chat provider until a supported conversational model/runtime adapter is validated on Android devices.

## Puter.js

Puter is loaded on demand from its official CDN. It may show an account sign-in or consent UI on first use. Its user-pays model means that "no API key" does not mean "free for every model" or "unlimited." The chosen model and current Puter terms govern actual usage.

## WebLLM

The app offers two small WebLLM prebuilt model choices. The first message downloads model/runtime assets. Keep the app open and connected to Wi-Fi during first load. WebGPU availability is not a guarantee of successful model initialization; device GPU drivers, memory pressure and browser versions can still cause failures. Use Gemini/Puter when the local model cannot initialize.

## llmf on Android / Termux

llmf is a separate Python package that can run in Termux and can expose a local OpenAI-compatible HTTP endpoint. This app only calls that endpoint; it does not install or control Termux. Set the endpoint base URL in Settings → Engine → llmf, and make sure the server:
- listens on 127.0.0.1 (or the chosen local interface),
- exposes /v1/chat/completions,
- supports streaming SSE responses,
- allows CORS for the app's origin,
- is protected from other apps/devices on the network.

The package describes its free endpoints as public and unofficial; they can throttle, disappear or change and prompts are sent to third parties. Do not send sensitive information through anonymous free endpoints.

## Android install

Deploy the static app to HTTPS (GitHub Pages is supported). Open the HTTPS address in Chrome for Android, choose Chrome menu → Install app (or Add to Home screen) and launch Nava AI from its icon.

## Privacy

Gemini direct mode keeps the API key in the current browser's IndexedDB. This is not a secure secrets vault. For safer hosting, use the included Cloudflare Pages Functions and set GEMINI_API_KEY as a secret. For a public deployment, also configure APP_ACCESS_TOKEN, ALLOWED_ORIGIN, rate limiting and appropriate authentication. Do not share one public proxy token between all users.

All chat history and preferences remain in the browser's IndexedDB; there is no account or cross-device synchronization in this release.

## Android APK updates

The app checks the stable GitHub release endpoint on startup and exposes a manual check in Settings → برنامه و به‌روزرسانی. GitHub Actions builds a debug-signed personal APK and refreshes the stable `android-latest` release after successful main-branch builds. Android requires the user to approve APK installation; silent self-installation is not supported. The same personal debug signing key is retained in a GitHub Actions cache and periodically touched by a scheduled build. This is not a production Play Store signing setup.

## Phone sign-in

Phone OTP is not active in this local-first build. Sending and verifying SMS requires a real auth project plus an SMS provider and secrets configured by the account owner. The UI does not simulate SMS verification or claim that a locally stored number has been verified.
