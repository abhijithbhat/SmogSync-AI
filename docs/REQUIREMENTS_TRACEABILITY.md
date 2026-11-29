# PromptWars requirements traceability

| Challenge requirement | Implementation | Automated evidence | Demonstration and limitation |
| --- | --- | --- | --- |
| Location-tailored air guidance | AirPulse, timestamp normalisation and effective environmental context | environmentWorkspace.test.ts, production.test.mjs | Select a city or switch to labelled Delhi demo. Forecast represents a regional model. |
| Lifestyle and low-exposure routines | FamilyTwin, RoutineShift, effective-plan validation | effectivePlan.test.ts, domain.test.ts, invariants.test.ts | Compare a fixed commitment with a feasible shift and accept the revision. Travel time uses declared buffers. |
| Household sustainable alternative | Household journey option, shared matching and ledger | effectivePlan.test.ts, production.test.mjs | Add a trip and optional same-venue pickup with declared distances and limits. Review and confirm the combination. |
| Community clean-air coordination | CommunitySync and FairAir | effectivePlan.test.ts, invariants.test.ts | See the affected households, carrier limits and rejection reasons. Confirm only as a local attestation. |
| Resource-aware indoor air actions | IndoorShield evidence and environment selectors | environmentWorkspace.test.ts, domain.test.ts | Choose zero-budget existing resources. Ventilation timing needs a complete qualifying forecast window. |
| Explain the difference | ImpactLedger and deterministic SyncMind | effectivePlan.test.ts, syncMind.test.ts, production.test.mjs | Compare estimated potential and locally confirmed results. Actual real-world effects are unmeasured. |
| Generative AI assistant | SyncMind Edge runs opt-in SmolLM2 in a browser worker against the current plan | edgeGrounding.test.ts, production.test.mjs and the real-model syncmind-edge.mjs smoke | Ask about a routine or approved indoor action. English, bounded wording, desktop Chrome verified. Local rules also work without the download. |
| Public availability | Node production and Vercel deployment configuration | production.test.mjs | Repeat health, readiness, live forecast and real-model checks at smogsync.vercel.app for each release. |
