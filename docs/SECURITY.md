# Security and privacy

## Browser and data

Household profiles, decision revisions and archives remain in versioned browser storage. Data remains available on the same browser until cleared. On a shared device, erase your workspace when you finish and keep exported JSON or CSV files private. Reset removes workspace and forecast keys and requests removal of the older forecast service-worker cache. App-shell static assets remain cached for offline use.

The default UI parses household notes and renders explanations in the browser. Its AirPulse actions send city search queries and selected coordinates to the app's proxy, which sends those fields to Open-Meteo. The explicit geolocation action rounds browser coordinates before use and uses the device’s time zone. City search uses the geocoder’s time zone. Structured application logs use route names and error codes.

The optional direct JSON SyncMind API uses the same deterministic rules. It processes submitted data on the deployment's server. An injected model adapter supports controlled verification with neutral fact IDs and allowlisted vocabulary. The public app ignores external AI enablement requests and does not read a Gemini key. Operator, regional, audience, provider and disclosure requirements must be settled before introducing external processing. [Gemini API terms](https://aistudio.google.com/docs/terms)

## API and release controls

API JSON requests use typed schemas and a 64 KiB cap. Forecast requests strictly validate coordinates and time zone, construct fixed Open-Meteo URLs and reject redirects. Same-origin deployment is the default. The optional CORS allowlist controls browser cross-origin reads. Production sets a restrictive script and frame CSP.

The public process limits direct client requests, total requests and concurrency. It ignores request-supplied forwarding identity by default. Multiple serverless instances have separate limits. Use deployment-native quota controls and verify trusted ingress before relying on a global user quota.

Imports enforce file bytes, IDs, activity ownership and journey consistency before update. Spreadsheet exports neutralise common formula prefixes in user strings while keeping numbers numeric. Run the quiet release scan and review the advisory job before publishing. The pattern scan covers common credential formats. [.github workflow](../.github/workflows/ci.yml)
