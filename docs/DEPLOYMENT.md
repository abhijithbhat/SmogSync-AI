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
| API | `/api/*` rewrites to the explicit Node function at `api/index.ts`. The function restores the API path, preserves the request query, and passes the request to the same Express app used in standalone production. |
| SPA routes | The eight named routes rewrite to `/index.html`. The browser uses same-origin API requests. |

Use an eligible hosting account. Check the account eligibility, plan terms and forecast provider’s usage terms before authorising a public release. [Vercel build configuration](https://vercel.com/docs/builds/configure-a-build), [Vercel Node.js functions](https://vercel.com/docs/functions/runtimes/node-js), [Vercel terms](https://vercel.com/legal/terms), [Open-Meteo terms](https://open-meteo.com/en/terms)

### Environment

- **External AI.** `EXTERNAL_AI_PROCESSING` can be omitted or set to `disabled`. The server uses deterministic processing and ignores other enablement values. SyncMind Edge runs on the user’s device. No provider key is needed.
- **Origins.** Leave `ALLOWED_ORIGIN` unset for a same-origin release. Optional separated services can supply an explicit comma-separated HTTP(S) origin list.
- **Standalone binding.** `HOST` defaults to `0.0.0.0` and `PORT` to `3000`. For local checks use loopback. `bun run start` sets `NODE_ENV=production`. Vercel manages its serverless runtime and binding.
- **Injected adapter tests.** `GEMINI_MODEL` can select a model identifier for separately injected tests. It has no effect on public deterministic processing.

### Production smoke test

Run locally first. Repeat against the public URL after authorised deployment.

1. Open the root URL and a direct `/routine` link in a fresh browser. Verify `/api/health` and `/api/ready` return JSON 200. Verify `/api/unknown` returns JSON 404 and a missing static asset returns 404.
2. Verify the manifest and service worker load. Verify the production CSP restricts scripts to the same origin and disallows framing. After the worker controls the app, go offline and reopen a direct route.
3. From the synthetic demo, review a routine and a FairAir decision, record a local attestation, compare the confirmed metrics in ImpactLedger and its export, and reload. Search for Delhi and select it. Check for JSON from the geocode and forecast endpoints, hourly PM2.5, PM10 and US AQI, a retrieval timestamp, and the location time zone. An Open-Meteo response may be marked cached after the first request. The API and service worker do not cache HTTP responses in the browser. Check the browser-location flow by granting or denying permission after clicking **Use My Location**. An unavailable position triggers one fresh retry. If the browser still cannot get a position, choose **Search by city** or load the live forecast for the displayed demo city.
4. Open SyncMind and review its **Deterministic Rule-Based Fallback** label. Confirm the API health response reports external processing disabled.

To verify Vercel routing locally, run `vercel build --prod` with the Vite and Node settings above. In `.vercel/output`, confirm `config.json` routes multi-segment API paths to `/api/index` and the compiled Node entry point in `functions/api/index.func` loads without a TypeScript loader. Standalone tests alone do not exercise this artifact.

If Chrome still cannot supply a position on macOS, allow Location in the site controls beside the address bar and make sure macOS Location Services are enabled for Chrome under **System Settings → Privacy & Security → Location Services**. [Chrome location settings](https://support.google.com/chrome/answer/142065?co=GENIE.Platform%3DDesktop&hl=en) · [macOS Location Services](https://support.apple.com/en-gb/guide/mac-help/mh27621/mac)

## On-device generation

Deploy the generated static `dist/edge` files alongside the app. Only the dedicated model worker has WebAssembly compilation and access to the two model asset hosts in its CSP. The document retains its original policy. The app-shell service worker excludes Edge assets. A fresh activation requires network access. An already loaded model can generate offline until the user unloads it or leaves SyncMind.

Use the opt-in real-model smoke in the testing guide against the production HTTPS origin. It validates an actual graph load, generated answers online and offline, and request counts during generation. The cloud adapter remains disabled. [Testing](TESTING.md)
