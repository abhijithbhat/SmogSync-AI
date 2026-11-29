# SmogSync AI — Collective Clean-Air Orchestration Engine

**Cleaner routines. Fairer communities. Measurable impact.**

Built for **Google for Developers & Hack2Skill PromptWars Virtual Challenge 06** (*Urban Air Quality Assistant*).

---

## 1. Official Problem Statement

> Create a GenAI-powered assistant that helps families and communities navigate severe winter smog and urban air pollution. The application should suggest low-emission daily routines, indoor air quality hacks, and sustainable alternatives tailored to their location and lifestyle, while clearly explaining the direct impact of their choices.

### Provisional Vertical & Persona

- **Primary Persona (Provisional — pending organizer vertical confirmation):** Adult household coordinator living in an urban residential community in India.
- **Secondary Stakeholders:** Families, apartment associations, and Resident Welfare Associations (RWAs).

---

## 2. Problem Motivation & Distinctive Innovation

Conventional air quality applications focus solely on monitoring pollution and helping individuals avoid exposure. SmogSync AI addresses **two interconnected problems**:

1. **Exposure reduction:** Shifting flexible outdoor routines away from diurnal winter smog peaks without disturbing fixed commitments.
2. **Avoidable emission reduction:** Consolidating redundant neighbourhood vehicle errands across voluntary adult-managed households.

**Core Innovation:** A **constraint-aware, fairness-aware deterministic optimisation engine (`RoutineShift` + `CommunitySync` + `FairAir`)** paired with a **strictly bounded GenAI reasoning layer (`SyncMind`)**. Generative AI never controls math, never alters metrics, and can never override hard fairness constraints (`CONSENT_REQUIRED`, `TIME_LIMIT_EXCEEDED`, `EXPOSURE_LIMIT_EXCEEDED`, `CAPACITY_EXCEEDED`, `INSUFFICIENT_DATA`, `NO_DISTANCE_SAVING`).

---

## 3. Architecture Overview

```mermaid
flowchart TB
  subgraph Client["React + TypeScript + Tailwind PWA (Local-First)"]
    UI["8 Connected Views\n(AirPulse, FamilyTwin, RoutineShift, CommunitySync,\nIndoorShield, ImpactLedger, SyncMind, Methodology)"]
    Domain["Pure Deterministic Domain Layer (src/domain/*)\nExposureProxy · RoutineShift · CommunitySync\nFairAir Guard · IndoorShield · ImpactLedger"]
    Storage["Versioned localStorage (v1)\nMigrations · Saved Plans · Timestamped AQ Cache"]
    UI --> Domain
    UI --> Storage
  end

  subgraph Server["Node.js / Express & Vercel Serverless API (/api/*)"]
    Sec["Security Middleware\nZod Validation · 64KB Limit · Rate Limiter · Headers"]
    OM["Open-Meteo Adapter\nAllowlisted Hosts · 8s Timeout · Bounded LRU/TTL Cache"]
    SM["SyncMind Provider Adapter\n@google/genai (gemini-4-hydrogen) + Deterministic Fallback"]
    Sec --> OM
    Sec --> SM
  end

  UI -- "/api/air-quality/* & /api/syncmind/*" --> Sec
  OM -- "HTTPS (allowlisted)" --> OpenMeteo["Open-Meteo Geocoding & CAMS Air Quality API"]
  SM -- "Server-side GEMINI_API_KEY only" --> Gemini["Google Gemini API"]
```

Detailed module boundaries are documented in [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md).

---

## 4. Core Domain Algorithms & Mathematical Formulas

1. **Outdoor Concentration-Time Exposure Proxy (`src/domain/exposure/exposureProxy.ts`):**
   $$E = \sum_{h} \text{PM2.5}_{h} \times \Delta t_{h} \quad [\mu\text{g}\cdot\text{h/m}^3]$$
   Integrates exact partial-hour overlaps and handles midnight boundary crossings (`dayOffset = 0..1`). Missing (`null`) forecast hours return `valid: false` (`exposureUgH: null`) and are **never** silently replaced with zero.

2. **RoutineShift (`src/domain/scheduling/routineShift.ts`):**
   Enumerates candidate start times in 15-minute increments inside `[windowStartMinute, windowEndMinute - durationMinutes]`. Preserves fixed commitments exactly, checks travel-buffer conflicts, flags outdoor exertion during elevated PM2.5 (`≥ 100 µg/m³`), and breaks ties deterministically by minimum schedule disruption then earliest slot.

3. **CommunitySync (`src/domain/matching/communitySync.ts`) & FairAir (`src/domain/fairness/fairAir.ts`):**
   Bounded to `≤ 20` households and `≤ 100` errands. Groups `errandCompatible` activities by shared `destinationId`, prefers adding errands onto an existing motorized planned trip, and validates every bundle through the independent **FairAir** hard-constraint guard.
   - $\text{Baseline Vehicle km} = \sum \text{independent motorized roundTripKm}$
   - $\text{Proposed Vehicle km} = \sum \text{remaining + consolidated motorized roundTripKm}$
   - $\text{Vehicle km Avoided} = \text{Baseline} - \text{Proposed}$ (must be strictly $> 0$).

4. **ImpactLedger (`src/domain/impact/impactLedger.ts`):**
   Single source of truth separating **Potential Planned**, **User-Confirmed Planned**, and **Unmeasured Actual** impact. Optional illustrative tailpipe CO2 ($\sum \text{avoided km} \times \text{g CO}_2/\text{km} \div 1000$) is explicitly separated from PM2.5/PM10 and never converted into neighbourhood AQI changes.

Full scientific assumptions and limitations are detailed in [`docs/METHODOLOGY.md`](docs/METHODOLOGY.md).

---

## 5. Technology Stack

- **Frontend:** React 19, TypeScript (strict), Vite 8, Tailwind CSS 4, Lucide React, `vite-plugin-pwa`, custom accessible SVG visualizations
- **Backend:** Node.js, Express 4 (also exported as Vercel Serverless catch-all `api/[...route].ts`), Zod, official `@google/genai` SDK
- **External Free-Tier Services:** Open-Meteo Geocoding API, Open-Meteo Air Quality API (CAMS), Google Gemini API (`gemini-4-hydrogen` default, configurable via `GEMINI_MODEL`)
- **Testing:** Node built-in test runner (`tsx --test`), `fast-check` property-based testing, Playwright CLI (`playwright-cli`), `axe-core`

---

## 6. Installation & Local Development

```bash
# 1. Install dependencies
npm install

# 2. Optional: copy environment template (all variables are optional; app starts without .env)
cp .env.example .env

# 3. Start full-stack dev server (Express API + Vite SPA on port 3000)
npm run dev
```

Open `http://localhost:3000`. Use `?autostart=1` to skip the first-time onboarding dialog directly into the **Shanti Residential Community — Delhi Winter Smog** scenario.

### Environment Variables

All environment variables are **optional** and read strictly on the server. Never prefix server secrets with `VITE_`.

| Variable | Required | Default | Purpose & Security Notes |
| --- | --- | --- | --- |
| `GEMINI_API_KEY` | No | Unset (`null`) | Server-side Google Gemini API key for SyncMind explanations and natural-language constraint extraction. When omitted or left blank, the application boots normally and uses the deterministic rule-based fallback. |
| `GEMINI_MODEL` | No | `gemini-4-hydrogen` | Optional Gemini model name override. Deprecated or unsupported model names automatically fall back to `gemini-4-hydrogen`. |
| `ALLOWED_ORIGIN` | No | Unset (same-origin only) | Explicit cross-origin CORS allowlist (single origin or comma-separated `http(s)://...` origins). Leave unset when serving the frontend and `/api/*` from the same origin (default for standalone Node and Vercel). Wildcard `*` is explicitly rejected and never used. |
| `PORT` | No | `3000` | Listening port for standalone Node execution (`npm run dev` / `npm start`). |
| `NODE_ENV` | No | `development` | Set to `production` when serving pre-built `dist/` assets via `npm start`. |
| `APP_URL` | No | Unset (`null`) | Optional public hosting URL for deployment reference and metadata. |

### Production Build & Deployment

```bash
# Type-check & build static client + PWA service worker
npm run lint
npm run build

# Run standalone Node production server on port 3000
npm start
```

**Vercel Deployment:** `vercel.json` and `api/[...route].ts` are pre-configured so `/api/*` routes to the Express serverless handler while SPA routes rewrite to `dist/index.html` on the same origin. Leave `ALLOWED_ORIGIN` unset for same-origin Vercel deployments; optionally configure `GEMINI_API_KEY` (and optionally `GEMINI_MODEL`) in Vercel Project Environment Variables without any `VITE_` prefix.

---

## 7. Testing, Benchmarks & Quality Verification

```bash
# Run all unit, property-based (fast-check), and HTTP integration tests
npm test

# Run reproducible optimisation benchmark (5-household & 20-household/100-errand bounds)
npm run bench
```

### Measured Local Results

- **Automated Test Suite (`npm test`):** 20/20 tests passing (unit tests for all 8 domain modules, `fast-check` property-based invariants, and Express API integration tests including optional environment variable defaults, same-origin/explicit CORS allowlist enforcement, mocked Open-Meteo failures, caching, rate limiting, and SyncMind prompt-injection boundaries).
- **Measured Benchmark (`npm run bench`):**
  - 5 households / 12 activities (Shanti Demo): **0.47 ms mean**, **0.73 ms p95** (100 iterations)
  - 20 households / 100 activities (MVP upper bound): **7.49 ms mean**, **14.76 ms p95** (50 iterations)

See [`docs/TESTING.md`](docs/TESTING.md), [`docs/SECURITY.md`](docs/SECURITY.md), [`docs/ACCESSIBILITY.md`](docs/ACCESSIBILITY.md), and [`docs/REQUIREMENTS_TRACEABILITY.md`](docs/REQUIREMENTS_TRACEABILITY.md).

---

## 8. Known MVP Limitations

- Local-first persistence uses browser `localStorage`; there is no remote cloud sync or multi-device real-time consensus. Community confirmations represent local planning records only.
- In-memory server caching and sliding-window rate limiting are per-runtime-instance in serverless deployments.
- Regional CAMS air quality forecasts are modelled grids, not hyper-local street sensors, and cannot measure indoor PM2.5.
- Public deployment of Gemini endpoints requires provider quota monitoring or upstream edge rate limiting; deterministic fallback keeps the core app usable even when quota is exhausted.

---

## 9. Open-Source & Data Attribution

- **Air Quality & Geocoding Data:** [Open-Meteo](https://open-meteo.com/) using Copernicus Atmosphere Monitoring Service (CAMS) forecasts.
- **Indoor Air Quality Evidence:** US Environmental Protection Agency (US EPA) Indoor Air Quality guides.
- **Icons & UI Tooling:** Lucide React, Tailwind CSS, React, Vite, Zod, `fast-check`, `@google/genai`.
