# Nava AI

A mobile-first Persian AI chat PWA powered by Google Gemini. Install it on Android from Chrome or use it on desktop.

## Features

- RTL Persian interface with responsive ChatGPT-style chat workspace
- Installable PWA with offline app shell
- Gemini model discovery from the API (no hard-coded model catalogue)
- Streaming responses, conversation history, rename/delete/export, regenerate and copy
- Image, PDF and text-file attachments
- Markdown and code-block rendering with copy controls
- Local IndexedDB storage for chats and settings
- Optional voice dictation where the browser supports Web Speech API
- Direct personal mode, plus an optional Cloudflare Pages secure proxy

## Quick start

1. Open [Google AI Studio](https://aistudio.google.com/app/apikey) and create a Gemini API key.
2. Open the deployed app, choose **Settings → Connection**, select **Direct (this device)** and paste your key.
3. Save, test the connection, then start a chat.

The direct mode stores the key only in this browser's local IndexedDB and calls Gemini from the device. It is convenient for a personal installation, but it is **not a secure choice for a public multi-user deployment**: browser storage and browser requests can be inspected by the device owner and exposed by compromised extensions or scripts. Never commit an API key to this repository.

## Deploy to GitHub Pages

1. In GitHub, open **Settings → Pages**.
2. Under **Build and deployment**, choose **GitHub Actions**.
3. The included workflow deploys the static PWA on pushes to `main`.
4. Wait for the Pages workflow to finish and open the URL shown in the Pages settings.
5. On Android Chrome, open the URL, use the browser menu, and choose **Install app** / **Add to Home screen**.

GitHub Pages is static hosting; it does not run the optional secure API proxy.

## Optional secure deployment (Cloudflare Pages)

For a safer deployment where the Gemini key is kept server-side:

1. Create a Cloudflare Pages project connected to this repository. Use the repository root as the project root; no build command is required and the output directory is `/`.
2. In **Settings → Environment variables**, add the secret `GEMINI_API_KEY` (use a secret, not a plain text public variable).
3. Deploy the project. The included `functions/api/chat.js` and `functions/api/models.js` proxy requests to Gemini using the server-side secret.
4. In the app, open **Settings → Connection**, select **Secure proxy**, and leave the proxy URL blank when the app and function share the same origin. If they are hosted separately, enter the Cloudflare Pages origin.

The optional proxy restricts model identifiers, applies basic request-size checks, and streams Gemini responses. Configure an origin allow-list via `ALLOWED_ORIGIN` for a cross-origin deployment. Do not expose the Pages Functions endpoints as an unrestricted public API without adding authentication/rate limiting appropriate to your deployment.

## Privacy and data

- Chats, settings, and (in direct mode) the API key are stored locally in the current browser profile using IndexedDB.
- This project does not include an account system or sync server. Clearing browser site data removes local chats and settings.
- Prompts and attached files are sent to Google Gemini when you submit them. Review Google's current terms and data-use policies before using sensitive information.
- The secure proxy does not store prompts; it forwards the request to Gemini.

## Development

No Node, package manager, or build step is required. Serve the repository over HTTPS or localhost (service workers and PWA installation require a secure context). For local development, Python's static server is sufficient:

```bash
python -m http.server 8000
```

Then visit `http://localhost:8000`.

## License

MIT. UI and implementation are original; the project does not bundle third-party application code.
