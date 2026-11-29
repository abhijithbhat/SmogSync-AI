# SmogSync AI

A local-first clean-air planning assistant for households and residential communities. Built for Google for Developers and Hack2Skill PromptWars Virtual Challenge 06.

SmogSync uses modelled outdoor air quality to suggest feasible routine changes, helps households avoid redundant vehicle journeys, and prioritises indoor actions that fit their resources. It explains the planned difference using declared distances and forecast data.

## Run locally

Use **Node 22.23.5** (see [.node-version](.node-version)) and **Bun 1.4.4**. Bun installs dependencies from [bun.lock](bun.lock). Node runs the application and tests.

```sh
bun install --frozen-lockfile
bun run dev
```

Open http://localhost:3000. Choose the Delhi synthetic demo or start with an empty household. An optional local .env can override HOST, PORT and the browser origin allowlist. The app starts without credentials. Standalone production uses the same API alongside the built browser app.

```sh
bun run lint
bun run test
bun run bench
bun run build
bun run verify:artifacts
HOST=127.0.0.1 bun run start
```

Use bun run preview for a static Vite preview. Use bun run start for the complete production app. For browser tests and coverage commands, see [Testing](docs/TESTING.md).

## Try the workflow

1. **AirPulse.** Select a city or refresh the forecast. Labels distinguish synthetic, live, cached, expired and unavailable data. Current conditions use the selected location's clock.
2. **FamilyTwin.** Set budget, equipment, commitments, duration and travel buffers. Personal onboarding starts empty. An optional browser-based note parser previews exact proposed changes.
3. **RoutineShift.** Review the proposed timing, assumptions and outdoor concentration-time proxy. Accept or reject an individual revision. The baseline remains available for unaccepted routines.
4. **Household journey.** In FamilyTwin, enter an existing vehicle trip and a flexible optional vehicle errand for the same venue. Use the exact same venue identifier, declare distances, verify fulfilment without extra vehicle travel, and set acceptable daily added time, exposure and carrying limits. In RoutineShift, review and confirm the household alternative.
5. **CommunitySync and FairAir.** Review compatible, voluntarily shared errands and the carrier's projected burden. A local attestation records that the coordinator checked the agreement. It does not collect consent from other devices.
6. **IndoorShield and ImpactLedger.** Review budget-appropriate indoor actions and compare potential with locally confirmed planned impact. Replay a saved snapshot with its archived forecast and planning time.
7. **SyncMind.** Ask about the plan. The browser renders a rule-based explanation from the computed results. The repository has an injected provider interface, with public external AI processing disabled.

See [Architecture](docs/ARCHITECTURE.md), [Methodology](docs/METHODOLOGY.md), and [Requirements traceability](docs/REQUIREMENTS_TRACEABILITY.md).

## Public hosting preparation

See the [deployment guide](docs/DEPLOYMENT.md) for exact project settings, optional environment values and production smoke tests.

After review, an eligible account holder can configure the repository as a Vite project on Vercel with Node 22.x. The checked-in configuration sets frozen Bun install and build commands, dist output, browser-route rewrites and security headers. The function under api/ exports the same Express API implementation as the standalone server. Keep external AI disabled. Vercel's current terms specify an account eligibility minimum of 16 and restrict Hobby to personal or non-commercial use. Use an eligible host and verify the applicable terms before creating a project. [Vercel terms](https://vercel.com/legal/terms)

After an authorised deployment, verify the public URL in a fresh browser, including a direct /routine visit, /api/health, /api/ready, an unknown /api path, one live forecast, the rule-based assistant, and service-worker activation. Then add the verified URL to the submission. Public hosting and competition submission are separate release gates.

## Limits

- Real-world impact is unmeasured. The outdoor PM2.5 proxy has units of µg·h/m³. It cannot estimate an indoor concentration or inhaled dose. Tailpipe CO₂ is an illustrative, separate estimate.
- CAMS forecasts are regional models. Ambiguous or missing hours are withheld from scheduling. Expired data cannot support new changes.
- Consolidation uses user-declared venue, road distance and hand-off feasibility. It has no live routing, bookings, inventory checks or cross-device agreement. Matching is bounded to 100 eligible errands across at most 20 households. A household can have up to 25 activities.
- Profiles, decisions and archives live in browser storage. Exports can include location and schedules. [Security and privacy](docs/SECURITY.md)
- Browser navigation and selected labels support Hindi. Detailed workflow text is primarily English. [Accessibility](docs/ACCESSIBILITY.md)
- Live external GenAI access and competition acceptance of a deterministic demonstration are separate decisions. [Gemini API terms](https://aistudio.google.com/docs/terms)

Air quality and geocoding by [Open-Meteo](https://open-meteo.com/) with CAMS air-quality data. Indoor guidance draws on the [US EPA indoor air quality guidance](https://www.epa.gov/indoor-air-quality-iaq/improving-indoor-air-quality).
