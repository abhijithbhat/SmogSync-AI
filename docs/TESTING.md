# Testing & Verification Strategy — SmogSync AI

## 1. Automated Test Suites

Run all automated suites with:

```bash
npm test
npm run bench
```

| Suite | File | Scope |
| :--- | :--- | :--- |
| **Unit Tests** | `tests/unit/domain.test.ts` | Partial-hour exposure proxy, midnight boundary, null/missing hours, lower-pollution windows, US AQI classification, RoutineShift fixed preservation & conflicts, FairAir consent/time/exposure/capacity/unknown-data violations, CommunitySync accepted & rejected groups without duplicates, IndoorShield zero-budget ranking, ImpactLedger reconciliation & zero denominators, CSV formula injection protection, JSON import validation, workspace migration |
| **Property-Based Tests** | `tests/property/invariants.test.ts` | `fast-check` proofs across randomized households & forecasts: FairAir compliance, positive km savings, zero duplicate errands, fixed commitment immutability, determinism, null-preservation, non-overridable fairness violations, ImpactLedger reconciliation |
| **HTTP Integration Tests** | `tests/integration/api.test.ts` | `/api/health`, mocked Open-Meteo success/invalid/timeout/cache reuse, HTTP 400 validation, HTTP 429 rate limiting + `Retry-After`, SyncMind Gemini double success, malformed Gemini fallback, missing-key fallback, and prompt-injection ID filtering |
| **Optimisation Benchmark** | `tests/benchmark/optimisation.bench.ts` | Reproducible latency measurement on 5-household demo and 20-household / 100-errand upper bound |

## 2. Browser End-to-End & Accessibility Verification

End-to-end journeys (onboarding, demo scenario, household editing, routine acceptance, community confirmation, IndoorShield filtering, ImpactLedger inspection, SyncMind explanation, EN/HI toggle, mobile responsive layout, and `axe-core` audit) are executed against the running full-stack server via `playwright-cli`.

## 3. Honest Coverage Reporting

All test counts, benchmark timings, and `axe-core` findings reported in the final release summary reflect actual observed command executions rather than unmeasured targets.
