# SmogSync AI

SmogSync AI is a local-first clean-air planner for households and residential communities. It uses modelled air quality to find lower-exposure times for flexible activities, combines compatible vehicle errands, and suggests indoor actions that fit household budgets and equipment.

**[Launch the live app](https://smogsync.vercel.app/)** · [Try SyncMind Edge](https://smogsync.vercel.app/assistant) · [GitHub Actions](https://github.com/abhijithbhat/SmogSync-AI/actions/workflows/ci.yml)

Built for Google for Developers and Hack2Skill PromptWars Virtual Challenge 06.

## Try the demo

1. On the dashboard, choose **Start with Delhi Winter Smog Demo**. If onboarding is already complete, use **Try Demo Scenario**. The demo is labelled synthetic so you can explore the workflow without waiting for a live forecast.
2. Open **Smart Routine**. Compare a flexible activity’s proposed time with its original time and review why fixed commitments stay in place. Use **Accept Shift** or **Keep Original** where a change is offered.
3. Open **CommunitySync** to inspect proposed shared errands and FairAir’s reasons for rejecting any that violate constraints. Review **ImpactLedger** to compare the baseline, potential plan and locally confirmed plan.
4. Open **IndoorShield** for actions matched to household resources. In **SyncMind AI**, ask “What indoor cleaning step fits my equipment?” Choose **Explain Plan** for a rule-based answer, or load SyncMind Edge and select **Generate on device**.

For current conditions, search for a city on the dashboard or choose **Refresh Live AirPulse**. **Use My Location** requests browser permission only when selected. AirPulse shows hourly modelled PM2.5, PM10 and US AQI in the selected location’s time zone and labels the forecast source and freshness.

## From forecast to household plan

```mermaid
flowchart TB
    accTitle: SmogSync AI architecture
    accDescr: The Express API supplies public forecasts to AirPulse. In the browser, forecast data and household inputs drive routine planning, journey matching and indoor guidance. ImpactLedger calculates estimates from the validated plans. SyncMind explains the results using local rules or an optional on-device model.

    weather["Open-Meteo / CAMS<br/>via the Express API on Vercel"]

    subgraph browser["SmogSync AI · in your browser"]
        air["AirPulse<br/>Live or synthetic forecast"]
        home["FamilyTwin<br/>Household inputs and decisions"]
        air --> plan["RoutineShift · CommunitySync · FairAir<br/>Schedule and journey options"]
        home --> plan
        air --> indoor["IndoorShield<br/>Resource-aware actions"]
        home --> indoor
        plan --> ledger["ImpactLedger<br/>Estimated plan impact"]
        plan --> assistant["SyncMind<br/>Local rules or on-device generation"]
        indoor --> assistant
        ledger --> assistant
    end

    weather --> air

    classDef external fill:#EAF2FA,stroke:#58789D,color:#19334D;
    classDef local fill:#EDF7F4,stroke:#4E8B7D,color:#143A34;
    classDef output fill:#12594E,stroke:#12594E,color:#FFFFFF;
    class weather external;
    class air,home,plan,indoor local;
    class ledger,assistant output;
    style browser fill:transparent,stroke:#4E8B7D,stroke-width:1px;
```

The Express API fetches public forecast data. Inside the browser, the planning engine evaluates feasible routine and journey changes, ImpactLedger calculates the estimates, and SyncMind explains the result. [Architecture](docs/ARCHITECTURE.md)

| Feature | What it does |
| --- | --- |
| **AirPulse** | Uses Open-Meteo geocoding and CAMS air-quality forecasts to identify relatively lower-pollution windows. |
| **FamilyTwin** | Stores household activities, fixed commitments, travel buffers, equipment and budget in the browser. A local note parser previews proposed edits before applying them. |
| **RoutineShift** | Proposes feasible changes for flexible activities using forecast PM2.5 and time spent outdoors. |
| **CommunitySync and FairAir** | Evaluate same-venue errand combinations against participation requirements, fixed commitments, hand-off feasibility, carrying capacity and daily burden limits. A single household can also combine its own eligible trips. |
| **IndoorShield** | Filters evidence-backed indoor actions by household resources and forecast conditions. |
| **ImpactLedger** | Compares estimated vehicle kilometres, outdoor PM2.5 exposure proxy and illustrative tailpipe CO₂ across plan scenarios. Exports are available as CSV and JSON. |
| **SyncMind** | Offers rule-based explanations and optional on-device generation grounded in the active plan. |

## SyncMind Edge

Select **Load on-device model** to download the pinned **SmolLM2-135M-Instruct** model. The interface shows progress and supports cancellation. Once loaded, the model can keep generating offline while SyncMind stays open. **Explain Plan** uses local rules and needs no model download.

| Verified backend | Model download | Cold load | Response time |
| --- | ---: | ---: | ---: |
| WebGPU | 119.8 MB | 38.2 s | 0.21–1.34 s |
| CPU with WebAssembly | 139.3 MB | 34.1 s | 1.31–1.33 s |

Timings are from fresh Chrome 158 sessions on the public deployment using an 8 GB Apple M3. Both backends also load 27.5 MB of runtime assets before compression.

The worker generates short English explanations from validated plan facts. In the Delhi demo it generated “Use a damp mop on suitable floors and avoid leaving standing water.” and cited IndoorShield IAQ-003.

Household data and prompts stay in the browser during generation. Edge downloads public model files only after activation. Cloud AI is disabled. [Model card and Apache 2.0 licence](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct/tree/12fd25f77366fa6b3b4b768ec3050bf629380bac) · [Architecture and measurements](docs/ARCHITECTURE.md#syncmind-edge)

## Run locally

Use **Node 22.23.5** and **Bun 1.4.4**. Bun installs the frozen dependencies and Node runs the app. The default setup needs no credentials or environment variables. [Pinned Node version](.node-version) · [Optional environment settings](.env.example)

```sh
git clone https://github.com/abhijithbhat/SmogSync-AI.git
cd SmogSync-AI
bun install --frozen-lockfile
bun run dev
```

Open [http://localhost:3000](http://localhost:3000). For a local production check, build and start the app.

```sh
bun run build
HOST=127.0.0.1 PORT=3000 bun run start
```

The frontend uses React, TypeScript and Vite. Express handles the API in both standalone Node and the Vercel function. The service worker caches the app shell for offline use after activation. Vercel deploys from `main`. [Deployment guide](docs/DEPLOYMENT.md)

## Verify the build

```sh
bun run lint
bun run test
bun run coverage
bun run bench
bun run build
bun run verify:artifacts
bun audit
node node_modules/playwright-core/cli.js install chromium
bun run test:browser
```

The suite covers schedule and fairness constraints, forecast gaps, browser navigation, sampled accessibility checks, and SyncMind Edge failure and fallback paths. A separate smoke test downloads the real model and checks online and offline inference. [Testing guide](docs/TESTING.md) · [Release CI run](https://github.com/abhijithbhat/SmogSync-AI/actions/runs/46266426232)

## Scope and limitations

- AirPulse uses regional forecasts. It withholds scheduling changes when data is missing or expired. AQI follows the **US reporting scale**.
- The outdoor PM2.5 proxy measures modelled concentration multiplied by time outdoors in **µg·h/m³**. Actual inhaled dose, indoor concentrations and neighbourhood AQI changes are unmeasured. Tailpipe CO₂ figures use declared distances and illustrative factors. [Methodology](docs/METHODOLOGY.md)
- Shared journeys depend on declared distances and hand-off feasibility. A local attestation records that someone checked an agreement outside the app. Profiles and decisions are stored in the current browser, and exports can include private locations and schedules. [Security and privacy](docs/SECURITY.md)
- SyncMind Edge supports English and needs a compatible browser, sufficient memory and an initial network connection. Selected navigation and controls support Hindi. [Accessibility](docs/ACCESSIBILITY.md)

## Project references

- [Architecture](docs/ARCHITECTURE.md)
- [PromptWars requirements traceability](docs/REQUIREMENTS_TRACEABILITY.md)
- [Open-Meteo air quality and CAMS data](https://open-meteo.com/en/docs/air-quality-api) · [Open-Meteo geocoding](https://open-meteo.com/en/docs/geocoding-api)
- [US EPA indoor air quality guidance](https://www.epa.gov/indoor-air-quality-iaq/improving-indoor-air-quality)
