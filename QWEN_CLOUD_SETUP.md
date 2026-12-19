# Nava AI — Qwen3 Abliterated cloud connector

This connector keeps the GGUF weights off the Android device. Nava AI sends chat requests to its Cloudflare Pages Function, which forwards them to a private Hugging Face Inference Endpoint running the llama.cpp engine.

## Important deployment requirement

The selected Hugging Face model currently shows **no hosted Inference Provider deployment**. It cannot be called as a free serverless model by simply using the Hub model ID. Hugging Face Inference Endpoints supports GGUF through its managed llama.cpp container, but it is a dedicated, metered service and requires billing setup.

Model: https://huggingface.co/prithivMLmods/Qwen3-4B-2507-abliterated-GGUF

Recommended initial quantization: `Q4_K_M` (about 2.5 GB). Choose the Instruct variant for chat. The model card also includes a Thinking variant; this app connector targets the Instruct chat model.

## Hugging Face endpoint

1. Create a Hugging Face Inference Endpoint from the model repository above.
2. Select the Instruct GGUF file `Qwen3-4B-Instruct-2507-abliterated.Q4_K_M.gguf` (or the matching repository subfolder/file shown in the Hub UI).
3. Use the llama.cpp engine, private/authenticated access, and an EU region where available.
4. Wait until the endpoint is running, then copy its HTTPS endpoint URL and create a Hugging Face token allowed to call that endpoint.
5. The endpoint must expose the OpenAI-compatible `/v1/chat/completions` API and a `/health` endpoint.

Hugging Face docs: https://huggingface.co/docs/inference-endpoints/guides/llamacpp_container

## Cloudflare Pages secrets

In the Pages project's Settings → Variables and Secrets, configure:

- `QWEN_ENDPOINT_URL`: endpoint base URL, optionally ending in `/v1`.
- `QWEN_API_TOKEN`: Hugging Face token. Secret only; never commit it.
- `APP_ACCESS_TOKEN`: a separate long random secret shared with Nava AI settings.
- `ALLOWED_ORIGIN`: exact HTTPS origin hosting Nava AI (recommended).

Deploy the Pages project after adding the secrets. In Nava AI choose **Qwen3 Abliterated · ابری**, enter the same `APP_ACCESS_TOKEN` in the app, and use the endpoint's Pages origin only if the API and app are hosted on different origins.

## Cost and privacy

Hugging Face Inference Endpoints are not a free unlimited hosting tier. Select hardware carefully, enable scale-to-zero if appropriate, and pause/delete the endpoint when not in use. Requests pass through Cloudflare to Hugging Face; the HF token remains server-side. The model card identifies the model as experimental and warns that it has reduced refusal behavior, so review outputs before relying on them.
