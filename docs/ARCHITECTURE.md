# Architecture

## Effective planning

FamilyTwin keeps household preferences, routine drafts, note review and workspace archives in separate components. The activity draft parser validates clock times, overnight windows and journey fields before the workspace accepts an activity. Drafts and previews belong to the selected household. Editing journey details clears prior hand-off verification so it can be reviewed again. An activity can declare an existing physical journey using the same household-scoped journey ID, mode and road distance across stops.

RoutineShift reserves every original interval and each emitted alternative, including travel on both sides. This conservative policy allows an individually accepted shift to coexist with retained items and other potential shifts. A pre-existing conflict stays visible.

CommunitySync and the household option evaluate same-venue bundles against the retained and reserved intervals. FairAir checks fixed commitments, windows, owner and declared hand-off feasibility, carrying capacity, distance, daily additional time and outdoor exposure. After selection, subsequent destination groups see existing carrier reservations and daily burden. The search is bounded and greedy. It considers candidate starts by exposure and disruption and can use a feasible second choice. It produces at most one active bundle per venue in a run.

The effective-plan module constructs potential and confirmed projections and validates the entire result independently. Its records include baseline activities, effective intervals, fulfilment by a carrier, participating households, journey identities, exposure coverage, burdens and revisions. If a new schedule or burden violation remains after projection, both projections withhold changes. The ledger reads the projection, so a retained carrier's added outdoor handling and absorbed activity effects are included together.

A SHA-256 revision represents forecast identity/content, activity constraints, journey and participant terms, times and burdens. Legacy ID-only decisions receive no confirmed credit. The browser records an exact local decision. A changed revision needs review. An attestation cannot prove consent from another device.

## Runtime and data

Open-Meteo provides geocoding and timestamped forecast values. The AirPulse location panel owns city-search input and results. The forecast hook owns location acquisition, request cancellation, freshness and time-zone handling. The adapter checks upstream arrays and requests epoch timestamps. The browser projects civil-day bins for the selected zone, holds an exact location cache and uses independently cancellable requests. Missing bins stay missing. Current conditions resolve by instant even across DST. Date rollover and freshness feed the planning horizon.

Snapshot replay uses the saved forecast, methodology, planning clock and revision. Restoring inputs rechecks freshness before permitting a new plan. Vite precaches route chunks so local planning and rule-based SyncMind remain available after service-worker activation.

The two Node paths share the Express application. Standalone attaches development middleware or serves a production build. Vercel configuration declares the Vite build and an API function. Public platform routing still requires a hosted smoke test after authorisation.

## SyncMind Edge

The optional browser worker runs Hugging Face SmolLM2-135M-Instruct with Transformers.js 4.3.2. It prefers WebGPU with shader-f16 and otherwise uses single-thread WebAssembly. The CPU checkbox lets a user retry on a device whose GPU cannot initialise the model. The worker, runtime and weights load only after activation. The build copies the browser runtime from the frozen Bun installation. Model weights stay outside the repository and deployment.

SyncMind selects facts from effective routine revisions, relevant FairAir rejections, available household equipment and ImpactLedger. For each fact it binds exact values, required qualifications and permissible phrases. A worker tokenises these alternatives. At each generation step the language model predicts the next token from the question, context and preceding tokens. A prefix tree masks unsupported continuations and permits up to two distinct statements. The UI checks completed sentences against the active evidence, displays the sources and discards stale responses. A sentence can only describe evidence supplied to the model. This is constrained English generation with limited phrasing. It cannot create a new action, schedule or metric.

The smaller candidate requires 119,800,439 bytes for its q4f16 model graph and metadata on WebGPU, or 139,257,180 bytes for int8 on CPU. The browser runtime adds 27,502,751 uncompressed bytes. The 360M candidate’s graph alone requires 272,737,275 or 364,564,558 bytes respectively. Both model releases use Apache 2.0. The selected public checkpoint is revision `12fd25f77366fa6b3b4b768ec3050bf629380bac`. Transformers.js uses Apache 2.0 and ONNX Runtime Web uses MIT. The build serves licence texts and runtime notices under `/edge/`. [135M model and licence](https://huggingface.co/HuggingFaceTB/SmolLM2-135M-Instruct/tree/12fd25f77366fa6b3b4b768ec3050bf629380bac) · [360M model](https://huggingface.co/HuggingFaceTB/SmolLM2-360M-Instruct)

On an 8 GB Apple M3, a fresh local production Chrome worker downloaded and verified the WebGPU assets and initialised in 32.6 s. It generated a two-sentence distance comparison in 0.44 s. Aggregate Chrome process RSS rose about 869 MiB above baseline during this run, sampled every 300 ms. This includes shared browser and GPU allocations and is an observation on one machine, not a minimum system requirement. Performance depends on connection, browser, device and question.

In a fresh Chrome 158 demo workspace the production UI became ready on WebGPU in 34.1 s. For “What indoor cleaning step fits my equipment?” it generated “Use a damp mop on suitable floors and avoid leaving standing water.” in 0.32 s, citing IndoorShield IAQ-003. With the browser offline it explained the 08:30 fixed commitment in 0.31 s. No requests were observed during either generation. The CPU backend also completed real online and offline generation on the same machine.
