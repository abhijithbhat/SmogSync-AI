// Opt-in real model smoke. Use a temporary browser profile and the synthetic demo only.
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import { chromium } from 'playwright-core';

const base = new URL(process.env.EDGE_BASE_URL ?? 'http://127.0.0.1:3000');
const browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined });
try {
  const context = await browser.newContext();
  const requests = [];
  context.on('request', r => requests.push({ origin: new URL(r.url()).origin, method: r.method() }));
  const page = await context.newPage();
  await page.goto(new URL('/assistant?autostart=1', base).href);
  const panel = page.getByRole('region', { name: 'SyncMind Edge' });
  await panel.getByRole('button', { name: 'Load on-device model' }).waitFor();
  assert(requests.every(r => r.origin === base.origin));
  if (process.env.EDGE_CPU === '1') await panel.getByLabel('Use CPU').check();
  const start = performance.now();
  await panel.getByRole('button', { name: 'Load on-device model' }).click();
  await panel.getByRole('status').filter({ hasText: /Model ready|Explain Plan/ }).waitFor({ timeout: 185_000 });
  assert.match(await panel.getByRole('status').innerText(), /^Model ready on/);
  const readyMs = Math.round(performance.now() - start);
  const device = await panel.getByRole('status').innerText();
  const worker = page.workers().find(w => new URL(w.url()).pathname === '/edge/worker.js');
  assert(worker);
  const resources = await worker.evaluate(() => performance.getEntriesByType('resource').map(r => ({
    origin: new URL(r.name).origin, path: new URL(r.name).pathname, decoded: r.decodedBodySize,
  })));
  const graph = resources.find(r => r.origin === 'https://huggingface.co' && r.path.endsWith('.onnx'));
  assert(graph, 'Expected the pinned public model graph in worker resource timing');
  const allowed = new Set([base.origin, 'https://huggingface.co', 'https://us.aws.cdn.hf.co']);
  assert(resources.every(r => allowed.has(r.origin)));
  assert(requests.every(r => allowed.has(r.origin) && r.method === 'GET'));
  const runtimeBytes = resources.filter(r => r.origin === base.origin).reduce((sum, r) => sum + r.decoded, 0);
  const runs = [];
  for (const [question, offline, expectedSource] of [
    ['What indoor cleaning step fits my equipment?', false, /IndoorShield · IAQ-003/],
    ['Why did FairAir reject a shared trip?', false, /FairAir/],
    ['What vehicle distance savings are locally confirmed?', true, /ImpactLedger · (local confirmations|distance coverage)/],
    ['Which routine can shift while keeping my fixed commute?', true, /Plan evidence · .+/],
  ]) {
    if (offline) await context.setOffline(true);
    const requestCount = requests.length;
    const resourceCount = await worker.evaluate(() => performance.getEntriesByType('resource').length);
    await page.getByLabel('Ask SyncMind about your active plan').fill(question);
    const generate = performance.now();
    await panel.getByRole('button', { name: 'Generate on device' }).click();
    await panel.getByText(/^Generated on device/).waitFor({ timeout: 50_000 });
    const latencyMs = Math.round(performance.now() - generate);
    const label = panel.getByText(/^Generated on device/);
    const answer = await label.locator('..').locator('p').nth(1).innerText();
    const source = await panel.getByText(/^Plan evidence/).innerText();
    assert.match(source, expectedSource);
    assert.equal(requests.length, requestCount, 'Unexpected request during generation');
    assert.equal(await worker.evaluate(() => performance.getEntriesByType('resource').length), resourceCount);
    runs.push({ question, offline, latencyMs, answer, source });
  }
  console.log(JSON.stringify({ origin: base.origin, browser: browser.version(), device, graph: graph.path.split('/').at(-1),
    readyMs, runtimeBytes, runs, generationRequests: 0 }, null, 2));
} finally { await browser.close(); }
