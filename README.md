# Nava AI 1.4.2 — Android, Web and Cloud

Nava AI is a Persian RTL chat client with an Abliterated-first model router, a secure Supabase cloud gateway, private conversation/file sync, optional specialist delegation, image generation, and an admin dashboard.

## Live services

- App: https://abolfazlsoltan.github.io/AI/
- Companion site: https://abolfazlsoltan.github.io/AI/website/
- Admin dashboard: https://abolfazlsoltan.github.io/AI/website/admin.html
- Setup guide: https://abolfazlsoltan.github.io/AI/website/guide.html
- Android APK release: https://github.com/Abolfazlsoltan/AI/releases/latest
- Play Store AAB workflow: Actions → Build Nava AI Play Store Bundle

## Model routing

1. Primary: `qwen/qwen4-35b-a3b-abliterated` through Kitani. It remains the default text/reasoning model.
2. Specialist: optional OpenAI Responses API model, invoked only when the primary model lacks a capability (PDF/image understanding, live web search, etc.). Its findings are appended as a specialist report and the primary model writes the final response.
3. Image generation: OpenAI Images API, separate from the primary chat model.
4. A specialist failure is surfaced; the system does not silently replace the primary model.

Provider keys are never stored in the browser or repository. They are stored in Supabase Vault through the authenticated admin gateway.

## Cloud architecture

- Supabase project in eu-west-1.
- Supabase Auth email/password.
- Edge Function `nava-api` with JWT verification.
- PostgreSQL tables: `nava_conversations`, `nava_user_settings`, `nava_events`, `nava_admins`, `nava_app_config`, `nava_admin_audit`, and `nava_secret_refs`.
- Private Storage bucket `nava-files`, scoped by user ID.
- RLS is enabled on user data. Diagnostics omit message prompts and provider payloads by default.
- Admin: https://abolfazlsoltan.github.io/AI/website/admin.html

## First-time setup

1. Open the Nava AI profile menu and choose sign in or create account. The hosted login page opens in the system browser and returns to the Android app after authentication.
2. Open the admin dashboard and sign in with that account.
3. Claim the first admin using the one-time bootstrap token provided to the repository owner. Only one account can claim bootstrap.
4. Save the Kitani API key and, if specialist/file/web/image features are wanted, the OpenAI API key in the admin dashboard. Keys are written to Vault and are never displayed again.
5. Check the model settings and diagnostics page.

The cloud gateway and database schema are deployed. Provider credentials are kept in Supabase Vault and are not bundled in the website or APK. Image generation and specialist delegation require a valid provider account and quota.

## Capabilities and caveats

- Cloud chat sync is account-scoped; private attachments are uploaded to Storage.
- File/image/PDF specialist analysis is delegated to the configured specialist; the Abliterated model composes the final answer.
- Web search uses the Responses API web-search tool when enabled.
- Image generation requires an OpenAI image-capable API account.
- The specialist model name and image model are admin-configurable. Verify that the chosen model is enabled for the API account.
- Diagnostic events retain status, stage, provider/model, error code and trace ID; no full prompt or uploaded file content is logged.
- A secure public service still needs abuse/rate controls, user quotas, privacy policy, terms, and operational monitoring before broad public launch.

## Android and Play Store

The existing personal APK workflow remains separate from Play Store signing. A manual workflow now builds a signed Android App Bundle and can optionally upload it to the Play Console internal track. It requires these repository Actions secrets:

- `NAVA_UPLOAD_KEYSTORE_BASE64`
- `NAVA_KEYSTORE_PASSWORD`
- `NAVA_KEY_ALIAS`
- `NAVA_KEY_PASSWORD`
- `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` (only when enabling upload)

The app package ID is `com.navaai.assistant`. A Play Console developer account, app listing, data safety declarations, content rating, privacy policy, store assets, Play App Signing setup, and policy review are still required. A workflow cannot create or approve the Play Console account on the owner's behalf.

## Development

```bash
npm run prepare:web
npm run validate:release
```

Android builds use Capacitor and Gradle via GitHub Actions. Cloud Edge Function source is in `supabase/functions/nava-api/index.ts`; the migration and RLS/storage policies are in the connected Supabase project.
