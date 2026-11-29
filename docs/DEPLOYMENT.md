# SmogSync AI deployment guide

## Standalone production check

Use Node 22.23.5 and Bun 1.4.4. The application runs on Node and Bun installs from the checked-in lockfile. No environment variables are required.

```sh
bun install --frozen-lockfile
bun run build
HOST=127.0.0.1 PORT=3000 bun run start
```

Open http://127.0.0.1:3000 and select **Start with Delhi Winter Smog Demo**. The optional public hosting workflow below requires separate approval.

## Vercel project settings

| Setting | Project value |
| --- | --- |
| Repository and production branch | SmogSync-AI, main |
| Root directory | Repository root |
| Framework preset | Vite |
| Node.js | 22.x. The repository and GitHub Actions pin 22.23.5. |
| Install command | `bun install --frozen-lockfile` |
| Build command | `bun run build` |
| Output directory | `dist` |
| API | The catch-all function under `api/` exports the same Express app that standalone production serves. |
| SPA routes | The eight named routes rewrite to `/index.html`. The browser uses same-origin API requests. |

Use an eligible hosting account. Check the account eligibility, plan terms and forecast provider’s usage terms before authorising a public release. [Vercel build configuration](https://vercel.com/docs/builds/configure-a-build), [Vercel Node.js functions](https://vercel.com/docs/functions/runtimes/node-js), [Vercel terms](https://vercel.com/legal/terms), [Open-Meteo terms](https://open-meteo.com/en/terms)

### Environment

- **External AI.** `EXTERNAL_AI_PROCESSING` can be omitted or set to `disabled`. The current application always uses deterministic processing and ignores other enablement values. No provider key is needed.
- **Origins.** Leave `ALLOWED_ORIGIN` unset for a same-origin release. Optional separated services can supply an explicit comma-separated HTTP(S) origin list.
- **Standalone binding.** `HOST` defaults to `0.0.0.0` and `PORT` to `3000`. For local checks use loopback. `bun run start` sets `NODE_ENV=production`. Vercel manages its serverless runtime and binding.
- **Injected adapter tests.** `GEMINI_MODEL` can select a model identifier for separately injected tests. It has no effect on public deterministic processing.

### Production smoke test

Run locally first. Repeat against the public URL after authorised deployment.

1. Open the root URL and a direct `/routine` link in a fresh browser. Verify `/api/health` and `/api/ready` return JSON 200. Verify `/api/unknown` returns JSON 404 and a missing static asset returns 404.
2. Verify the manifest and service worker load. Verify the production CSP restricts scripts to the same origin and disallows framing. After the worker controls the app, go offline and reopen a direct route.
3. From the synthetic demo, review a routine and a FairAir decision, record a local attestation, compare the confirmed metrics in ImpactLedger and its export, and reload. Run one standard location forecast request. Check that the data mode is labelled.
4. Open SyncMind and review its **Deterministic Rule-Based Fallback** label. Confirm the API health response reports external processing disabled.

## GenAI release gate

The browser currently performs constraint extraction and plan explanations with deterministic rules. The Express application supports an injected `SyncMindProvider` with structured extraction and bounded explanation. Tests use provider doubles for approved IDs, output validation, deterministic rendering, concurrency, cancellation, and fallback. Live generation, service access, cost, region and provider terms remain unverified. The current Gemini Developer API terms include an 18+ operator requirement and restrictions on clients aimed at or likely to be accessed by minors. Resolve operator, audience, region, handling and consent requirements before considering any external processing. [Gemini API terms](https://aistudio.google.com/docs/terms)

A future evaluation could use a locally installed open-weight model on an authorised machine, or browser inference with a compatible WebGPU runtime. Check the model licence, age terms, hardware, download size, retention and device-only data flow. Keep deterministic feasibility and impact calculations authoritative and validate any model-selected explanation IDs before rendering. These alternatives are evaluation options. [Transformers.js WebGPU documentation](https://huggingface.co/docs/transformers.js/main/en/guides/webgpu)
