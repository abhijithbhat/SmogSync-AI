# Architecture — SmogSync AI

## 1. Architectural Pattern: Modular Monolith with Explicit Boundaries

SmogSync AI separates deterministic environmental math from generative AI reasoning and UI presentation across six clean layers:

1. **Shared Contracts (`shared/schemas/domain.ts`):** Strict Zod schemas and TypeScript interfaces shared between client, domain engines, and Express routes.
2. **Pure Domain Layer (`src/domain/*`):** Zero React, zero network, zero Gemini imports.
   - `exposure/exposureProxy.ts` — Partial-hour PM2.5 exposure integration, midnight crossing, US AQI classification, lower-pollution window detection.
   - `scheduling/routineShift.ts` — Deterministic constraint-aware routine optimiser with decision traces.
   - `fairness/fairAir.ts` — Independent mandatory hard-constraint validator with machine-readable reason codes.
   - `matching/communitySync.ts` — Bounded greedy errand consolidation (≤ 20 households, ≤ 100 errands).
   - `recommendations/indoorShield.ts` — Evidence-backed, source-control-first indoor recommendation ranker.
   - `impact/impactLedger.ts` — Single-source-of-truth counterfactual calculator separating potential, locally confirmed, and unmeasured actual outcomes.
   - `export/reportExport.ts` — Formula-injection-safe CSV export and Zod-validated JSON workspace export/import.
3. **Curated Data & Fixtures (`src/data/`):** Versioned EPA indoor catalogue, documented illustrative India tailpipe CO2 factors, and the Shanti Residential Community Delhi Winter Smog demo + scenario presets.
4. **Infrastructure & Persistence (`src/storage/`, `src/services/api/`, `src/hooks/`):** Versioned `localStorage` with migrations, corruption recovery, timestamped offline forecast cache, AbortController API client, and PWA install/connectivity hooks.
5. **Presentation Layer (`src/app/`, `src/components/`, `src/features/`, `src/i18n/`):** Application-level ErrorBoundary, AppContext orchestrator, accessible SVG charts with tabular equivalents, EN/HI localization, and 8 connected views.
6. **Server & External Adapters (`server/`, `server.ts`, `api/[...route].ts`):** Express API with security headers, bounded LRU/TTL cache, request deduplication, sliding-window rate limiter, allowlisted Open-Meteo adapter, and provider-independent SyncMind adapter (`@google/genai` + deterministic fallback).

## 2. Deployment Portability

- **Standalone Node / AI Studio:** `server.ts` mounts `server/app.ts` alongside Vite middleware in dev (`npm run dev`) and static `dist/` + SPA fallback in production (`npm start`).
- **Vercel Serverless:** `vercel.json` routes `/api/*` to `api/[...route].ts` (which exports the same `createApiApp()` Express handler) and rewrites client routes to `/index.html`.
