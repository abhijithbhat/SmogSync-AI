# Architecture

## Effective planning

FamilyTwin validates household and activity records before updating the browser workspace. An activity can declare an existing physical journey using the same household-scoped journey ID, mode and road distance across stops.

RoutineShift reserves every original interval and each emitted alternative, including travel on both sides. This conservative policy allows an individually accepted shift to coexist with retained items and other potential shifts. A pre-existing conflict stays visible.

CommunitySync and the household option evaluate same-venue bundles against the retained and reserved intervals. FairAir checks fixed commitments, windows, owner and declared hand-off feasibility, carrying capacity, distance, daily additional time and outdoor exposure. After selection, subsequent destination groups see existing carrier reservations and daily burden. The search is bounded and greedy. It considers candidate starts by exposure and disruption and can use a feasible second choice. It produces at most one active bundle per venue in a run.

The effective-plan module constructs potential and confirmed projections and validates the entire result independently. Its records include baseline activities, effective intervals, fulfilment by a carrier, participating households, journey identities, exposure coverage, burdens and revisions. If a new schedule or burden violation remains after projection, both projections withhold changes. The ledger reads the projection, so a retained carrier's added outdoor handling and absorbed activity effects are included together.

A SHA-256 revision represents forecast identity/content, activity constraints, journey and participant terms, times and burdens. Legacy ID-only decisions receive no confirmed credit. The browser records an exact local decision. A changed revision needs review. An attestation cannot prove consent from another device.

## Runtime and data

Open-Meteo provides geocoding and timestamped forecast values. The adapter checks upstream arrays and requests epoch timestamps. The browser projects civil-day bins for the selected zone, holds an exact location cache and uses independently cancellable requests. Missing bins stay missing. Current conditions resolve by instant even across DST. Date rollover and freshness feed the planning horizon.

Snapshot replay uses the saved forecast, methodology, planning clock and revision. Restoring inputs rechecks freshness before permitting a new plan. Vite precaches route chunks so local planning and rule-based SyncMind remain available after service-worker activation.

The two Node paths share the Express application. Standalone attaches development middleware or serves a production build. Vercel configuration declares the Vite build and an API function. Public platform routing still requires a hosted smoke test after authorisation.
