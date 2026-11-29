# Testing and verification

Run from the repository root with the pinned Node and Bun versions.

```sh
bun install --frozen-lockfile
bun run lint
bun run test
bun run coverage
bun run bench
bun run build
bun run verify:artifacts
bun audit
```

The test suite covers the original unit, property and loopback API tests plus direct independent expectations for effective schedules, aggregate limits, fixed activities, confirmation revisions, mixed-mode trips, carrier exposure, forecast gaps and DST, workspace validation, and bounded local explanations. Provider behavior is tested with doubles. Coverage uses Node's test runner and the explicit critical deterministic module globs in package.json. CI requires at least 95% line, 90% branch and 95% function coverage for those planning modules. React components, provider code, storage and deployment wiring are outside this denominator.

Benchmarks measure the shared planning and ledger path on a demo, the existing distributed fixture, a dense venue, and the maximum number of workspace routines. Report the runtime, machine, mean and p95. Timing is workload-dependent.

## Browser production checks

```sh
bun run build
node node_modules/playwright-core/cli.js install chromium
bun run test:browser
```

On a machine with local Chrome, set CHROME_PATH to its executable and omit the browser download. The production harness opens a loopback server on port 43179 by default. Override SMOGSYNC_TEST_PORT if another process owns that port. CI uses Playwright's pinned Chromium on Linux.

Browser cases cover HTTP routing, keyboard focus and dialog handling, sampled axe rules at 390 px, a household confirmation round trip, draft isolation, pickup re-verification, obsolete city-search results, offline navigation and location request ordering. Integration tests mock both providers. One normal live forecast can be checked separately after starting the production app. Public host routing requires a separate deployment smoke.

## Real browser model smoke

After building and starting the production server, run the following with a supported Chrome installation. This optional smoke uses a fresh synthetic workspace and downloads the real model. Each run uses a new browser profile.

```sh
CHROME_PATH="/path/to/chrome" EDGE_BASE_URL=http://127.0.0.1:3000 node tests/benchmark/syncmind-edge.mjs
CHROME_PATH="/path/to/chrome" EDGE_CPU=1 EDGE_BASE_URL=https://smogsync.vercel.app node tests/benchmark/syncmind-edge.mjs
```

The smoke records the browser, selected graph, activation-to-ready time, displayed model output, cited evidence and latency. It checks an online and an offline generation, verifies the worker fetched the public graph and asserts that generation adds zero requests. CI uses worker doubles to cover cancellation, timeouts, init failure, unsupported devices, stale or invalid output, cold offline use and the deterministic fallback without relying on external model availability.
