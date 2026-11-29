# Security & Privacy Architecture — SmogSync AI

## 1. Server-Side Safeguards

- **Secret Isolation:** `GEMINI_API_KEY` is read strictly on the server via `process.env`. No credentials are exposed in `VITE_*` variables, client bundles, health endpoints, or logs.
- **Fixed Upstream Allowlist:** Outbound environmental fetches construct URLs strictly from hardcoded Open-Meteo endpoints (`geocoding-api.open-meteo.com/v1/search` and `air-quality-api.open-meteo.com/v1/air-quality`). User-supplied arbitrary outbound URLs are never accepted.
- **Input & Payload Bounds:** Express JSON body limit is `64kb`. All route queries and bodies are validated via strict Zod schemas (latitude `-90..90`, longitude `-180..180`, max string lengths, max 20 households / 100 errands).
- **Rate Limiting & Timeouts:** Bounded sliding-window rate limiter protects `/api/air-quality/*` (45 req/min) and `/api/syncmind/*` (12 req/min) with HTTP 429 + `Retry-After`. Upstream fetches and Gemini calls use 8s timeouts (never retrying timeouts) with automatic fallback.
- **CORS & Security Headers:** Same-origin frontend-to-backend requests are supported by default with `Cross-Origin-Resource-Policy: same-origin` and no wildcard CORS headers. Cross-origin access requires an explicit comma-separated origin list in optional `ALLOWED_ORIGIN`; wildcard `*` entries are rejected and unauthorized cross-origin `OPTIONS` preflights return HTTP 403. Sets `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, disables `x-powered-by`, and returns sanitized error JSON with no stack traces. Structured logs exclude request bodies and secrets.

## 2. Frontend & Data Export Safeguards

- **Safe Rendering:** React JSX text binding only; zero `dangerouslySetInnerHTML`, zero `eval`, zero dynamic script execution.
- **CSV Formula Injection Mitigation:** `sanitizeCsvCell()` neutralizes spreadsheet formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`) with a leading `'`.
- **Validated Workspace Imports:** `parseImportedWorkspaceJson()` enforces a 500 KB ceiling and strict `WorkspaceStateV1Schema` validation before updating client state.
- **Prompt Injection Defense:** User text sent to SyncMind is wrapped inside `<untrusted_user_input>` data tags; outputs are validated against strict Zod schemas, and indoor recommendation IDs are filtered against the approved static EPA catalogue allowlist.

## 3. Privacy & Known MVP Limitations

- **Minimal Collection:** No accounts, no tracking, no names, no home addresses, no medical records, and no children's schedules. All persistence is browser-local `localStorage` with one-click deletion.
- **Documented Limitations:**
  1. Browser `localStorage` is unencrypted on shared devices; users should avoid entering PII into free-text notes.
  2. In-memory rate limiting is per runtime instance; public high-traffic deployments should pair the API with an edge/CDN rate limiter or disable `GEMINI_API_KEY` to run in pure deterministic demonstration mode.
