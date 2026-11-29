import test, { before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';

const require = createRequire(import.meta.url);
const port = process.env.SMOGSYNC_TEST_PORT ?? '43179';
const base = `http://127.0.0.1:${port}`;
let server;
let browser;

before(async () => {
  const env = { ...process.env, NODE_ENV: 'production', PORT: port, HOST: '127.0.0.1', EXTERNAL_AI_PROCESSING: 'disabled' };
  delete env.GEMINI_API_KEY;
  server = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], { env, stdio: 'ignore' });
  for (let attempt = 0; attempt < 50; attempt++) {
    if (server.exitCode !== null) throw Error('Production server exited before readiness.');
    const ready = await fetch(`${base}/api/health`).then((response) => response.ok).catch(() => false);
    if (ready) break;
    if (attempt === 49) throw Error('Production server readiness timed out.');
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined,
    args: ['--disable-background-networking'] });
});

after(async () => {
  await browser?.close();
  if (server && server.exitCode === null) server.kill('SIGTERM');
});

async function open(options = {}) {
  const context = await browser.newContext(options);
  const page = await context.newPage();
  return { context, page };
}

async function checkAxe(page) {
  await page.evaluate(await import('node:fs/promises').then(({ readFile }) => readFile(require.resolve('axe-core/axe.min.js'), 'utf8')));
  const violations = await page.evaluate(async () => (await axe.run({
    runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] },
  })).violations.map(({ id, nodes }) => ({ id, nodes: nodes.map(({ target }) => target) })));
  assert.deepEqual(violations, []);
}

test('production routes, JSON health and API 404, static 404, manifest, and service worker', async () => {
  for (const route of ['/', '/household', '/routine', '/community', '/indoor', '/impact', '/assistant', '/about']) {
    const res = await fetch(base + route);
    assert.equal(res.status, 200);
    assert.match(res.headers.get('content-type'), /text\/html/);
    assert.match(res.headers.get('content-security-policy'), /frame-ancestors 'none'/);
  }
  const health = await fetch(base + '/api/health');
  assert.equal((await health.json()).externalAiProcessing, 'disabled');
  const missingApi = await fetch(base + '/api/unknown');
  assert.equal(missingApi.status, 404);
  assert.equal((await missingApi.json()).code, 'NOT_FOUND');
  const missingAsset = await fetch(base + '/assets/missing.js');
  assert.equal(missingAsset.status, 404);
  assert.equal((await fetch(base + '/manifest.webmanifest')).status, 200);
  assert.equal((await fetch(base + '/sw.js')).status, 200);
});

test('desktop first visit traps focus and Escape opens a clean personal workspace', async () => {
  const { context, page } = await open({ viewport: { width: 1366, height: 900 }, reducedMotion: 'reduce' });
  try {
    await page.goto(base);
    const dialog = page.getByRole('dialog', { name: 'Welcome to SmogSync AI' });
    await dialog.waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), 'Start with Delhi Winter Smog Demo');
    await page.keyboard.press('Shift+Tab');
    assert.equal(await page.evaluate(() => document.activeElement.textContent.trim()), 'Configure My Household First');
    await page.keyboard.press('Tab');
    await checkAxe(page);
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await page.evaluate(() => document.activeElement.id), 'main-content');
    await page.goto(base + '/household');
    await page.getByRole('heading', { name: 'My household', exact: true }).waitFor();
    const state = await page.evaluate(() => JSON.parse(localStorage.getItem('smogsync_workspace_v1')));
    assert.equal(state.households.length, 1);
    assert.deepEqual(state.households[0].activities, []);
  } finally { await context.close(); }
});

test('390px navigation restores focus and community/impact tables pass sampled axe rules', async () => {
  const { context, page } = await open({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  try {
    await page.goto(base + '/?autostart=1');
    await page.getByRole('heading', { name: /New Delhi/ }).waitFor();
    const opener = page.getByRole('button', { name: 'Open navigation menu' });
    await opener.focus();
    await page.keyboard.press('Enter');
    const drawer = page.getByRole('dialog', { name: 'Mobile navigation' });
    await drawer.waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Close navigation menu');
    await page.keyboard.press('Escape');
    await drawer.waitFor({ state: 'hidden' });
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Open navigation menu');
    for (const [path, heading] of [['/community', /CommunitySync Errand/], ['/impact', /ImpactLedger/]]) {
      await page.goto(base + path);
      await page.getByRole('heading', { name: heading }).first().waitFor();
      const width = await page.evaluate(() => [innerWidth, document.documentElement.scrollWidth]);
      assert.deepEqual(width, [390, 390]);
      await checkAxe(page);
    }
  } finally { await context.close(); }
});

test('assistant fallback, chart keyboard selector, Hindi state, and offline route chunks', async () => {
  const { context, page } = await open({ timezoneId: 'America/Los_Angeles' });
  try {
    await page.goto(base + '/?autostart=1');
    const hour = page.getByLabel('Inspect forecast hour');
    await hour.focus();
    assert.equal(await hour.evaluate((field) => field === document.activeElement), true);
    await hour.selectOption('0');
    await page.getByText('Hour 00:00', { exact: true }).waitFor();
    await page.goto(base + '/assistant');
    await page.getByRole('button', { name: 'Explain Plan', exact: true }).click();
    await page.getByText(/Deterministic Rule-Based Fallback/).waitFor();
    await page.getByRole('button', { name: 'हिन्दी', exact: true }).first().click();
    assert.equal(await page.evaluate(() => document.documentElement.lang), 'hi');
    await page.evaluate(async () => { await navigator.serviceWorker.ready; });
    await page.reload();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await context.setOffline(true);
    const response = await page.goto(base + '/routine', { waitUntil: 'domcontentloaded' });
    assert.equal(response.status(), 200);
    await page.getByRole('heading', { name: /Baseline vs Proposed Routine/ }).waitFor();
  } finally { await context.close(); }
});

test('personal household creates, confirms and restores a low-emission journey without community consent', async () => {
  const { context, page } = await open({ viewport: { width: 1366, height: 900 } });
  try {
    await page.goto(base);
    await page.getByRole('button', { name: 'Configure My Household First' }).click();
    await page.getByRole('heading', { name: 'My household', exact: true }).waitFor();
    await page.locator('#limit-time').fill('30');
    await page.locator('#limit-exposure').fill('80');
    await page.locator('#limit-capacity').fill('8');
    for (const [title, time, km, optional] of [['Existing shop visit', '14:00', '3', false], ['Optional parcel pickup', '18:00', '6', true]]) {
      await page.getByRole('button', { name: 'Add Routine / Errand' }).click();
      await page.locator('#new-act-title').fill(title);
      await page.locator('#new-act-start').fill(time);
      await page.locator('#new-act-mode').selectOption('petrol_car');
      await page.locator('#new-act-km').fill(km);
      await page.locator('#new-act-dest').fill('Fixture Market');
      await page.locator('#new-venue-id').fill('fixture-market');
      if (optional) await page.getByLabel('Essential commitment', { exact: true }).uncheck();
      await page.getByLabel('Allow this errand to be considered for journey combining').check();
      await page.getByLabel(/I checked the pickup or hand-off/).check();
      await page.getByRole('button', { name: /^Save Activity to / }).click();
      await page.getByRole('cell', { name: new RegExp(title) }).first().waitFor();
    }
    await page.goto(base);
    await page.getByRole('button', { name: 'Use Demo Fixture' }).click();
    await page.goto(base + '/routine');
    const option = page.getByRole('article').filter({ has: page.getByRole('heading', { name: 'Fixture Market', exact: true }) });
    await option.getByText(/6 vehicle km estimated avoided/).waitFor();
    await option.getByRole('button', { name: 'Confirm household alternative' }).click();
    await option.getByRole('button', { name: 'Undo household confirmation' }).waitFor();
    await page.reload();
    await option.getByRole('button', { name: 'Undo household confirmation' }).waitFor();
    await page.goto(base + '/impact');
    const distance = page.getByRole('row').filter({ hasText: 'Motorized Vehicle Distance (km)' }).first();
    assert.equal(await distance.getByRole('cell').nth(3).innerText(), '3 km (-6 km)');
    const consent = await page.evaluate(() => JSON.parse(localStorage.getItem('smogsync_workspace_v1')).households[0].communityPrefs);
    assert.equal(consent.voluntaryParticipation, false);
  } finally { await context.close(); }
});

test('iOS installation instructions use the same dialog semantics', async () => {
  const { context, page } = await open({ viewport: { width: 390, height: 844 },
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile Safari/604.1',
    serviceWorkers: 'block' });
  try {
    await page.goto(base + '/?autostart=1');
    const opener = page.getByRole('button', { name: 'Install on iOS' });
    await opener.focus();
    await page.keyboard.press('Enter');
    const dialog = page.getByRole('dialog', { name: 'Install SmogSync AI on iPhone / iPad' });
    await dialog.waitFor();
    assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Close installation instructions');
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await opener.evaluate((element) => element === document.activeElement), true);
  } finally { await context.close(); }
});

test('a delayed location result cannot replace a newer demo selection or another location', async () => {
  const { context, page } = await open({ timezoneId: 'America/Los_Angeles', serviceWorkers: 'block' });
  try {
    let release;
    const pending = new Promise((resolve) => { release = resolve; });
    let arrival;
    const requestArrived = new Promise((resolve) => { arrival = resolve; });
    await page.route('**/api/air-quality/forecast?*', async (route) => {
      arrival();
      await pending;
      await route.fulfill({ status: 503, json: { error: 'Test provider unavailable' } }).catch(() => {});
    });
    await page.goto(base + '/?autostart=1');
    await page.getByRole('button', { name: 'Refresh Live AirPulse' }).click();
    await requestArrived;
    await page.getByRole('button', { name: 'Use Demo Fixture' }).click();
    release();
    await page.getByRole('button', { name: 'Refresh Live AirPulse' }).waitFor();
    await page.getByText('Synthetic Demo Fixture', { exact: false }).first().waitFor();
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('smogsync_workspace_v1')).forecastSelection.kind);
    assert.equal(saved, 'demo');
  } finally { await context.close(); }
});

test('Delhi time is shown from a Los Angeles browser and a failed different city remains unavailable', async () => {
  const { context, page } = await open({ timezoneId: 'America/Los_Angeles', serviceWorkers: 'block' });
  try {
    const now = new Date('2026-11-29T04:35:00Z');
    await page.clock.setFixedTime(now);
    const b = { id: 'b', name: 'Fixture City B', country: 'India', latitude: 19.07, longitude: 72.87, timezone: 'Asia/Kolkata' };
    const a = { ...b, id: 'a', name: 'Fixture City A', latitude: 28.61, longitude: 77.21 };
    await page.route('**/api/air-quality/geocode?*', (route) => {
      const query = new URL(route.request().url()).searchParams.get('q');
      return route.fulfill({ json: { locations: [query === b.name ? b : a], cached: false } });
    });
    await page.route('**/api/air-quality/forecast?*', async (route) => {
      const query = new URL(route.request().url()).searchParams;
      if (query.get('name') === b.name) {
        return route.fulfill({ status: 503, json: { error: 'Fixture provider is unavailable', code: 'UPSTREAM_UNAVAILABLE' } });
      }
      const start = Date.parse('2026-11-28T18:30:00Z');
      return route.fulfill({ json: {
        location: { id: 'a', name: 'Fixture City A', country: 'India', latitude: Number(query.get('lat')),
          longitude: Number(query.get('lon')), timezone: 'Asia/Kolkata' },
        dataState: 'live', source: 'Controlled browser forecast', attribution: 'Test fixture',
        forecastTimestamp: '2026-11-29T00:00', retrievedAt: now.toISOString(), isStale: false, notice: 'Test fixture',
        hourly: Array.from({ length: 24 }, (_, i) => ({
          timestamp: `2026-11-29T${String(i).padStart(2, '0')}:00`, epochMs: start + i * 3_600_000,
          hourOfDay: i, dayOffset: 0, pm25: 100 + i, pm10: 140, usAqi: 120,
        })),
      } });
    });
    await page.goto(base + '/?autostart=1');
    await page.getByRole('searchbox').fill(a.name);
    await page.getByRole('button', { name: /Fixture City A/ }).click();
    await page.getByRole('heading', { name: /Fixture City A/ }).waitFor();
    const reading = page.getByRole('region', { name: 'Key environmental and plan indicators' });
    await reading.getByText(/^110(?:\s*µg\/m³)?$/).first().waitFor();
    await page.reload();
    await page.getByRole('heading', { name: /Fixture City A/ }).waitFor();
    await page.getByRole('searchbox').fill('Fixture City B');
    await page.getByRole('button', { name: /Fixture City B/ }).click();
    await page.getByText('Fixture provider is unavailable', { exact: true }).first().waitFor();
    await page.getByRole('heading', { name: /Fixture City B/ }).waitFor();
    assert.equal(await page.getByRole('heading', { name: /Fixture City A/ }).count(), 0);
  } finally { await context.close(); }
});

function liveForecastForRequest(request, {
  dataState = 'live', retrievedAt = '2026-11-29T04:35:00Z', forecastTimestamp = '2026-11-29T00:00',
} = {}) {
  const params = new URL(request.url()).searchParams;
  const start = Date.parse('2026-11-28T18:30:00Z');
  return {
    location: { id: 'server-location', name: params.get('name'), country: params.get('country'), latitude: Number(params.get('lat')),
      longitude: Number(params.get('lon')), timezone: 'Asia/Kolkata' },
    dataState, source: 'Open-Meteo response fixture', attribution: 'Test fixture',
    forecastTimestamp, retrievedAt, isStale: false, notice: 'Controlled forecast response',
    hourly: Array.from({ length: 24 }, (_, hourOfDay) => ({
      timestamp: `2026-11-29T${String(hourOfDay).padStart(2, '0')}:00`, epochMs: start + hourOfDay * 3_600_000,
      hourOfDay, dayOffset: 0, pm25: 100 + hourOfDay, pm10: 140, usAqi: 120,
    })),
  };
}

test('AirPulse refresh reports routing and upstream failures, rejects untimestamped and synthetic replies, then recovers', async () => {
  const { context, page } = await open({ serviceWorkers: 'block' });
  try {
    await page.clock.setFixedTime(new Date('2026-11-29T04:35:00Z'));
    let serve;
    await page.route('**/api/air-quality/forecast?*', (route) => serve(route));
    await page.goto(base + '/?autostart=1');
    const controls = page.getByRole('region', { name: 'AirPulse environmental controls' });
    const refresh = controls.getByRole('button', { name: 'Refresh Live AirPulse' });
    await controls.getByText('Synthetic Demo Fixture', { exact: true }).waitFor();
    let release;
    const pending = new Promise((resolve) => { release = resolve; });
    serve = async (route) => {
      await pending;
      await route.fulfill({ status: 404, contentType: 'text/plain', body: 'NOT_FOUND' });
    };
    await refresh.click();
    await controls.getByRole('status').getByText('Loading AirPulse forecast…').waitFor();
    release();
    await controls.getByRole('alert').getByText(/route is unavailable/).waitFor();
    await controls.getByText('Retrieved: Not available').waitFor();
    await controls.getByText('Forecast Unavailable', { exact: true }).waitFor();
    assert.equal(await page.getByText('Invalid Date', { exact: false }).count(), 0);

    serve = (route) => route.fulfill({ status: 502, json: { code: 'UPSTREAM_HTTP', error: 'Provider returned HTTP 503.' } });
    await refresh.click();
    await controls.getByRole('alert').getByText(/Open-Meteo could not supply data/).waitFor();

    for (const body of [{ retrievedAt: '' }, { forecastTimestamp: '2026-02-30T00:00' }, { dataState: 'demo' }]) {
      serve = (route) => route.fulfill({ json: liveForecastForRequest(route.request(), body) });
      await refresh.click();
      await controls.getByRole('alert').getByText(/no timestamped forecast/).waitFor();
      assert.equal(await controls.getByText('Live Modelled Forecast', { exact: true }).count(), 0);
    }

    serve = (route) => route.fulfill({ json: liveForecastForRequest(route.request()) });
    await refresh.click();
    await controls.getByRole('status').getByText('AirPulse live forecast updated.').waitFor();
    await controls.getByText('Live Modelled Forecast', { exact: true }).waitFor();
    assert.equal(await controls.getByText('Retrieved: Not available').count(), 0);
  } finally { await context.close(); }
});

test('browser location is requested on click and resolves the coordinates’ time zone after service recovery', async () => {
  const { context, page } = await open({ timezoneId: 'America/Los_Angeles', serviceWorkers: 'block',
    permissions: ['geolocation'], geolocation: { latitude: 28.6139, longitude: 77.2090 } });
  try {
    await page.clock.setFixedTime(new Date('2026-11-29T04:35:00Z'));
    const requestedZones = [];
    await page.route('**/api/air-quality/forecast?*', (route) => {
      const params = new URL(route.request().url()).searchParams;
      requestedZones.push(params.get('timezone'));
      if (requestedZones.length === 1) return route.fulfill({ status: 500, contentType: 'text/plain', body: 'FUNCTION_INVOCATION_FAILED' });
      return route.fulfill({ json: liveForecastForRequest(route.request()) });
    });
    await page.goto(base + '/?autostart=1');
    const useLocation = page.getByRole('button', { name: 'Use My Location' });
    await useLocation.waitFor();
    assert.deepEqual(requestedZones, []);
    await useLocation.click();
    await page.getByRole('alert').getByText(/Approximate location found, but the forecast could not load.*backend is unavailable/).waitFor();
    assert.equal(await page.getByRole('searchbox').isEditable(), true);
    await page.getByRole('button', { name: 'Refresh Live AirPulse' }).click();
    await page.getByRole('status').getByText('AirPulse live forecast updated.').waitFor();
    await page.getByText(/^110(?:\s*µg\/m³)?$/).first().waitFor();
    const selection = await page.evaluate(() => JSON.parse(localStorage.getItem('smogsync_workspace_v1')).forecastSelection);
    assert.equal(selection.location.timezone, 'Asia/Kolkata');
    assert.equal(selection.location.latitude, 28.61);
    assert.equal(selection.location.longitude, 77.21);
    assert.deepEqual(requestedZones, ['auto', 'auto']);
  } finally { await context.close(); }
});

test('a transient unavailable device position retries once and uses the resulting forecast', async () => {
  const { context, page } = await open({ serviceWorkers: 'block',
    permissions: ['geolocation'], geolocation: { latitude: 12.9716, longitude: 77.5946 } });
  try {
    await page.clock.setFixedTime(new Date('2026-11-29T04:35:00Z'));
    await page.addInitScript(() => {
      const nativeRead = navigator.geolocation.getCurrentPosition.bind(navigator.geolocation);
      window.positionReads = [];
      navigator.geolocation.getCurrentPosition = (success, fail, options) => {
        window.positionReads.push(options);
        if (window.positionReads.length === 1) fail({ code: 2 });
        else nativeRead(success, fail, options);
      };
    });
    const forecasts = [];
    await page.route('**/api/air-quality/forecast?*', (route) => {
      const query = new URL(route.request().url()).searchParams;
      forecasts.push([query.get('lat'), query.get('lon'), query.get('timezone')]);
      return route.fulfill({ json: liveForecastForRequest(route.request()) });
    });
    await page.goto(base + '/?autostart=1');
    const locate = page.getByRole('button', { name: 'Use My Location' });
    await locate.waitFor();
    assert.deepEqual(await page.evaluate(() => window.positionReads), []);
    await locate.click();
    await page.getByRole('status').getByText('AirPulse live forecast updated.').waitFor();
    assert.deepEqual(await page.evaluate(() => window.positionReads), [
      { enableHighAccuracy: false, timeout: 30_000, maximumAge: 600_000 },
      { enableHighAccuracy: false, timeout: 8_000, maximumAge: 0 },
    ]);
    assert.deepEqual(forecasts, [['12.97', '77.59', 'auto']]);
    assert.equal(await page.getByRole('alert').count(), 0);
  } finally { await context.close(); }
});

test('denied, persistently unavailable, and timed-out locations preserve manual recovery', async () => {
  const { context, page } = await open({ serviceWorkers: 'block' });
  try {
    await page.clock.setFixedTime(new Date('2026-11-29T04:35:00Z'));
    await page.addInitScript(() => {
      window.positionReads = 0;
      navigator.geolocation.getCurrentPosition = (_success, fail) => fail({ code: [1, 2, 2, 3][window.positionReads++] });
    });
    const forecastCities = [];
    await page.route('**/api/air-quality/forecast?*', (route) => {
      const forecast = liveForecastForRequest(route.request());
      forecastCities.push(forecast.location.name);
      return route.fulfill({ json: forecast });
    });
    await page.goto(base + '/?autostart=1');
    const button = page.getByRole('button', { name: 'Use My Location' });
    for (const [message, count] of [[/permission was denied/, 1], [/could not determine your location after retrying/, 3],
      [/Getting your location timed out/, 4]]) {
      await button.click();
      await page.getByRole('alert').getByText(message).waitFor();
      assert.equal(await page.getByRole('searchbox').isEditable(), true);
      assert.equal(await page.evaluate(() => window.positionReads), count);
    }
    await page.getByText('Synthetic Demo Fixture', { exact: true }).waitFor();
    assert.deepEqual(forecastCities, []);
    await page.getByRole('button', { name: 'Load live forecast for New Delhi' }).click();
    await page.getByRole('status').getByText('AirPulse live forecast updated.').waitFor();
    assert.deepEqual(forecastCities, ['New Delhi']);
    assert.equal(await page.getByRole('alert').count(), 0);
  } finally { await context.close(); }
});

test('a device timeout supersedes the refresh message, keeps the city readings, and offers manual recovery', async () => {
  const { context, page } = await open({ serviceWorkers: 'block' });
  try {
    await page.clock.setFixedTime(new Date('2026-11-29T04:35:00Z'));
    await page.addInitScript(() => {
      navigator.geolocation.getCurrentPosition = (_success, fail) => {
        window.expireDeviceLookup = () => fail({ code: 3 });
      };
    });
    const forecastCities = [];
    await page.route('**/api/air-quality/forecast?*', (route) => {
      const forecast = liveForecastForRequest(route.request());
      forecastCities.push(forecast.location.name);
      return route.fulfill({ json: forecast });
    });
    const pune = { id: 'pune', name: 'Pune', latitude: 18.52, longitude: 73.86, timezone: 'Asia/Kolkata', country: 'India' };
    await page.route('**/api/air-quality/geocode?*', (route) => route.fulfill({ json: { locations: [pune], cached: false } }));

    await page.goto(base + '/?autostart=1');
    const controls = page.getByRole('region', { name: 'AirPulse environmental controls' });
    await controls.getByRole('button', { name: 'Refresh Live AirPulse' }).click();
    await controls.getByRole('status').getByText('AirPulse live forecast updated.').waitFor();
    const indicators = page.getByRole('region', { name: 'Key environmental and plan indicators' });
    const before = await indicators.innerText();
    await controls.getByRole('button', { name: 'Use My Location' }).click();
    await controls.getByRole('status').getByText(/Finding your approximate location/).waitFor();
    await page.evaluate(() => window.expireDeviceLookup());
    await controls.getByRole('alert').getByText(/location timed out.*Still showing the forecast for New Delhi/).waitFor();
    assert.equal(await controls.getByRole('status').textContent(), '');
    assert.equal(await indicators.innerText(), before);
    await controls.getByText('Live Modelled Forecast', { exact: true }).waitFor();
    assert.deepEqual(forecastCities, ['New Delhi']);

    await controls.getByRole('button', { name: 'Search by city' }).click();
    const search = controls.getByRole('searchbox');
    assert.equal(await search.evaluate((input) => document.activeElement === input), true);
    await search.fill('Pune');
    await controls.getByRole('button', { name: /Pune, India/ }).click();
    await controls.getByRole('heading', { name: 'Pune' }).waitFor();
    await controls.getByRole('status').getByText('AirPulse live forecast updated.').waitFor();
    assert.equal(await controls.getByRole('alert').count(), 0);
    assert.deepEqual(forecastCities, ['New Delhi', 'Pune']);
  } finally { await context.close(); }
});

test('a slow device reading can complete after eight seconds and cannot replace a later demo selection', async () => {
  const { context, page } = await open({ serviceWorkers: 'block' });
  try {
    await page.clock.install({ time: new Date('2026-11-29T04:35:00Z') });
    await page.addInitScript(() => {
      navigator.geolocation.getCurrentPosition = (success, fail, { timeout }) => {
        const readingDelay = 12_000;
        setTimeout(() => {
          if (timeout < readingDelay) fail({ code: 3 });
          else success({ coords: { latitude: 28.6139, longitude: 77.2090 } });
        }, Math.min(readingDelay, timeout));
      };
    });
    let forecasts = 0;
    await page.route('**/api/air-quality/forecast?*', (route) => {
      forecasts++;
      return route.fulfill({ json: liveForecastForRequest(route.request()) });
    });
    await page.goto(base + '/?autostart=1');
    const controls = page.getByRole('region', { name: 'AirPulse environmental controls' });
    const locate = controls.getByRole('button', { name: 'Use My Location' });
    await locate.click();
    await page.getByRole('button', { name: 'Try Demo Scenario', exact: true }).click();
    await page.clock.fastForward(13_000);
    await controls.getByText('Synthetic Demo Fixture', { exact: true }).waitFor();
    assert.equal(forecasts, 0);
    assert.equal(await controls.getByRole('alert').count(), 0);

    await locate.click();
    await page.clock.fastForward(13_000);
    await controls.getByRole('status').getByText('AirPulse live forecast updated.').waitFor();
    await controls.getByRole('heading', { name: /My Approximate Location/ }).waitFor();
    assert.equal(forecasts, 1);
  } finally { await context.close(); }
});

test('AirPulse requests bypass PWA caches and report offline separately from backend failures', async () => {
  const { context, page } = await open();
  try {
    await page.goto(base + '/?autostart=1');
    await page.waitForFunction(() => navigator.serviceWorker.controller !== null);
    const cacheEntries = await page.evaluate(async () => {
      const response = await fetch('/api/does-not-exist');
      const urls = await Promise.all((await caches.keys()).map(async (key) => (await (await caches.open(key)).keys()).map(({ url }) => url)));
      return { status: response.status, apiCached: urls.flat().some((url) => new URL(url).pathname.startsWith('/api/')) };
    });
    assert.deepEqual(cacheEntries, { status: 404, apiCached: false });
    await context.setOffline(true);
    await page.getByRole('button', { name: 'Refresh Live AirPulse' }).click();
    await page.getByRole('alert').getByText(/You’re offline/).waitFor();
    await page.goto(base + '/routine');
    await page.getByRole('heading', { name: 'RoutineShift Constraint Optimiser' }).waitFor();
  } finally { await context.close(); }
});

test('first-time evaluator can confirm, reconcile, export, and reload the synthetic community plan', async () => {
  const { context, page } = await open({ viewport: { width: 1366, height: 900 } });
  try {
    const nav = page.getByRole('navigation', { name: 'Modules', exact: true });
    await page.goto(base);
    await page.getByRole('button', { name: 'Start with Delhi Winter Smog Demo' }).click();
    await page.getByRole('heading', { name: /New Delhi/ }).waitFor();
    await page.getByText('Synthetic Demo Fixture', { exact: true }).first().waitFor();

    await nav.getByRole('button', { name: 'My Household', exact: true }).click();
    await page.getByRole('heading', { name: /Household A-101/ }).waitFor();
    await nav.getByRole('button', { name: 'Smart Routine', exact: true }).click();
    await page.getByRole('button', { name: 'Accept Shift', exact: true }).first().waitFor();
    await page.getByRole('heading', { name: /Office Commute/ }).waitFor();

    await nav.getByRole('button', { name: 'CommunitySync', exact: true }).click();
    const market = page.getByRole('article').filter({
      has: page.getByRole('heading', { name: 'Sector 14 Fresh Market', exact: true }),
    });
    await market.getByText('FairAir Passed', { exact: true }).waitFor();
    await market.getByText('Fulfilled Errands (3)', { exact: true }).waitFor();
    await market.getByRole('button', { name: 'Record Local Attestation' }).click();
    const confirmation = market.getByRole('button', { name: 'Confirmed Locally', exact: true });
    await confirmation.waitFor();
    assert.equal(await confirmation.getAttribute('aria-pressed'), 'true');

    await nav.getByRole('button', { name: 'ImpactLedger', exact: true }).click();
    const distance = page.getByRole('row').filter({ hasText: 'Motorized Vehicle Distance (km)' }).first();
    assert.match(await distance.getByRole('cell').nth(3).innerText(), /12\.8 km/);

    await nav.getByRole('button', { name: 'IndoorShield', exact: true }).click();
    await page.getByRole('heading', { name: /IndoorShield/ }).last().waitFor();
    await page.getByRole('heading', { name: /Incense|Dhoop/i }).first().waitFor();
    await nav.getByRole('button', { name: 'SyncMind AI', exact: true }).click();
    await page.getByRole('button', { name: 'Explain Plan', exact: true }).click();
    await page.getByText(/Deterministic Rule-Based Fallback/).waitFor();
    await page.getByText(/locally confirmed distance avoided is 12\.8 km/i).waitFor();

    await nav.getByRole('button', { name: 'ImpactLedger', exact: true }).click();
    await distance.waitFor();
    page.once('dialog', (dialog) => { void dialog.accept(); });
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('button', { name: 'Export JSON Report', exact: true }).click(),
    ]);
    const path = await download.path();
    const { readFile } = await import('node:fs/promises');
    const report = JSON.parse(await readFile(path, 'utf8'));
    assert.equal(report.impactLedger.confirmed.distanceDifferenceKm, 12.8);
    assert.equal(report.impactLedger.confirmed.tripsAvoided, 2);
    assert.equal(report.airQualityMeta.dataState, 'demo');
    await page.reload();
    assert.match(await distance.getByRole('cell').nth(3).innerText(), /12\.8 km/);
    await nav.getByRole('button', { name: 'CommunitySync', exact: true }).click();
    await confirmation.waitFor();
  } finally { await context.close(); }
});

async function mockEdge(page) {
  await page.addInitScript(() => {
    const NativeWorker = window.Worker;
    window.edgeMessages = [];
    window.Worker = class extends EventTarget {
      constructor(url, options) {
        super();
        if (url !== '/edge/worker.js') return new NativeWorker(url, options);
        window.edgeWorker = this;
      }
      postMessage(data) { window.edgeMessages.push(data); }
      terminate() { this.terminated = true; }
    };
  });
}

test('Edge requires consent, reports progress, cancels the download and ignores late messages', async () => {
  const { context, page } = await open();
  try {
    await mockEdge(page);
    await page.goto(base + '/assistant?autostart=1');
    const panel = page.getByRole('region', { name: 'SyncMind Edge' });
    assert.deepEqual(await page.evaluate(() => window.edgeMessages), []);
    await panel.getByRole('button', { name: 'Load on-device model' }).click();
    assert.deepEqual(await page.evaluate(() => window.edgeMessages), [{ type: 'load', cpuOnly: false }]);
    await page.evaluate(() => window.edgeWorker.onmessage({ data: { type: 'progress', loaded: 10, total: 100 } }));
    assert.equal(await panel.getByRole('progressbar').getAttribute('value'), '10');
    await panel.getByRole('button', { name: 'Cancel' }).click();
    await page.evaluate(() => window.edgeWorker.onmessage({ data: { type: 'ready', device: 'webgpu' } }));
    assert(await page.evaluate(() => window.edgeWorker.terminated));
    await panel.getByText(/^Cancelled/).waitFor();
    assert.equal(await panel.getByText(/^Model ready/).count(), 0);
    await panel.getByRole('button', { name: 'Load on-device model' }).click();
    await page.evaluate(() => window.edgeWorker.onmessage({ data: { type: 'failed' } }));
    await panel.getByText(/could not complete/).waitFor();
    await page.getByRole('button', { name: 'Explain Plan', exact: true }).click();
    await page.getByText(/Deterministic Rule-Based Fallback/).waitFor();
  } finally { await context.close(); }
});

test('Edge rechecks results, ignores stale answers and handles inference timeout with local rules', async () => {
  const { context, page } = await open();
  try {
    await mockEdge(page);
    const requests = [];
    context.on('request', r => requests.push(r));
    await page.goto(base + '/assistant?autostart=1');
    const panel = page.getByRole('region', { name: 'SyncMind Edge' });
    await panel.getByRole('button', { name: 'Load on-device model' }).click();
    const ready = () => page.evaluate(() => window.edgeWorker.onmessage({ data: { type: 'ready', device: 'wasm' } }));
    const respond = text => page.evaluate(value => window.edgeWorker.onmessage({ data: { type: 'result', text: value } }), text);
    await ready();
    const question = page.getByLabel('Ask SyncMind about your active plan');
    await question.fill('Which indoor step fits private-example-8324?');
    const generate = panel.getByRole('button', { name: 'Generate on device' });
    await generate.click();
    const message = await page.evaluate(() => window.edgeMessages.at(-1));
    assert.deepEqual(Object.keys(message).sort(), ['facts', 'question', 'type']);
    assert(message.facts.flat().every(s => typeof s === 'string' && !s.includes('private-example')));
    await respond(message.facts[0][0]);
    await panel.getByText(/^Generated on device/).waitFor();
    await generate.click();
    await question.fill('What distance is confirmed?');
    await respond(message.facts[0][0]);
    await panel.getByText(/question or plan changed/).waitFor();
    assert.equal(await panel.getByText(/^Generated on device/).count(), 0);
    await generate.click();
    await respond('A purifier will improve neighbourhood AQI by 75%.');
    await page.getByText(/Deterministic Rule-Based Fallback/).waitFor();
    assert.equal(await page.getByText(/75%/).count(), 0);
    assert(requests.every(r => new URL(r.url()).origin === base && !r.url().includes('private-example') && !r.postData()));
    await panel.getByRole('button', { name: 'Load on-device model' }).click();
    await ready();
    await page.clock.install();
    await generate.click();
    await page.clock.fastForward(46_000);
    await panel.getByText(/Generation timed out/).waitFor();
    assert(await page.evaluate(() => window.edgeWorker.terminated));
  } finally { await context.close(); }
});

test('cold offline and unsupported browsers can still explain plans without starting a worker', async () => {
  for (const unsupported of [false, true]) {
    const { context, page } = await open();
    try {
      if (unsupported) await page.addInitScript(() => { window.Worker = undefined; });
      await page.goto(base + '/assistant?autostart=1');
      const panel = page.getByRole('region', { name: 'SyncMind Edge' });
      await panel.waitFor();
      if (!unsupported) await context.setOffline(true);
      await panel.getByRole('button', { name: 'Load on-device model' }).click();
      await panel.getByText(unsupported ? /lacks secure worker/ : /offline/).waitFor();
      await page.getByRole('button', { name: 'Explain Plan', exact: true }).click();
      await page.getByText(/Deterministic Rule-Based Fallback/).waitFor();
    } finally { await context.close(); }
  }
});

test('Edge has a worker-only fetch and Wasm policy and stays outside the offline app shell', async () => {
  const main = (await fetch(base + '/assistant')).headers.get('content-security-policy');
  const worker = await fetch(base + '/edge/worker.js');
  const policy = worker.headers.get('content-security-policy');
  assert(!main.includes('huggingface') && !main.includes('wasm-unsafe-eval'));
  assert(policy.includes("'wasm-unsafe-eval'") && !policy.includes("'unsafe-eval'") && !policy.includes('*'));
  assert.match(policy, /connect-src 'self' https:\/\/huggingface\.co https:\/\/us\.aws\.cdn\.hf\.co;/);
  const vercel = JSON.parse(await import('node:fs/promises').then(fs => fs.readFile('vercel.json', 'utf8')));
  assert.equal(vercel.headers.find(rule => rule.source === '/edge/worker.js').headers[0].value, policy);
  assert(!(await (await fetch(base + '/sw.js')).text()).includes('edge/runtime'));
});

test('household drafts and note previews are scoped to the current household and note', async () => {
  const { context, page } = await open({ viewport: { width: 390, height: 844 } });
  try {
    await page.goto(base + '/household?autostart=1');
    const add = page.getByRole('button', { name: 'Add Routine / Errand' });
    await add.click();
    const title = page.getByLabel('Activity Title');
    await title.fill('Draft for HH-A101');
    await page.getByRole('button', { name: 'HH-B204', exact: true }).click();
    assert.equal(await title.count(), 0);
    await add.click();
    assert.equal(await title.inputValue(), '');
    await page.getByRole('button', { name: 'Save Activity to HH-B204', exact: true }).waitFor();

    const notePanel = page.getByRole('region', { name: 'Household note for HH-B204' });
    const note = notePanel.getByLabel('Describe household routine constraints');
    assert.equal(await page.getByLabel('Describe household routine constraints').count(), 1);
    await note.fill('We opt out of community errand sharing.');
    const extract = notePanel.getByRole('button', { name: 'Extract Structured Constraints', exact: true });
    await extract.click();
    const review = page.getByRole('region', { name: 'Review extracted constraints' });
    await review.getByText('Review changes for HH-B204', { exact: true }).waitFor();
    assert.equal(await review.getByRole('button', { name: 'Confirm & Apply to HH-B204' }).isEnabled(), false);
    await note.fill('I have an air purifier.');
    assert.equal(await review.count(), 0);
    await checkAxe(page);
  } finally { await context.close(); }
});

test('every new journey and revised route needs its own pickup verification', async () => {
  const { context, page } = await open();
  try {
    await page.goto(base + '/household?autostart=1');
    const openForm = page.getByRole('button', { name: 'Add Routine / Errand' });
    await openForm.click();
    await page.getByLabel('Activity Title').fill('Explicit pickup');
    await page.locator('#new-act-mode').selectOption('petrol_car');
    await page.locator('#new-act-km').fill('2.35');
    await page.getByLabel('Venue display name').fill('Verified Market');
    await page.locator('#new-venue-id').fill('verified-market');
    await page.getByLabel('Allow this errand to be considered for journey combining').check();
    const verify = page.getByLabel(/^I checked the pickup or hand-off/);
    await verify.check();
    await page.locator('#new-venue-id').fill('other-market');
    assert.equal(await verify.isChecked(), false);
    await verify.check();
    await page.getByRole('button', { name: 'Save Activity to HH-A101' }).click();

    const row = page.getByRole('row').filter({ hasText: 'Explicit pickup' });
    await row.getByText('Edit journey details', { exact: true }).click();
    const originalVerification = row.getByLabel('Verified pickup without extra vehicle travel');
    assert.equal(await originalVerification.isChecked(), true);
    await row.getByLabel('Round-trip km').fill('3.45');
    assert.equal(await originalVerification.isChecked(), false);
    await row.getByRole('button', { name: 'Save journey' }).click();
    await row.getByText('3.45 km', { exact: true }).waitFor();
    const activity = await page.evaluate(() => JSON.parse(localStorage.getItem('smogsync_workspace_v1'))
      .households.find(h => h.id === 'HH-A101').activities.find(a => a.title === 'Explicit pickup'));
    assert.equal(activity.handoffVerified, false);

    await openForm.click();
    assert.equal(await page.getByLabel('Allow this errand to be considered for journey combining').isChecked(), false);
    assert.equal(await verify.count(), 0);
  } finally { await context.close(); }
});

test('city search hides obsolete matches while a new query is pending', async () => {
  const { context, page } = await open({ serviceWorkers: 'block' });
  try {
    const delhi = { id: 'delhi', name: 'Delhi', latitude: 28.61, longitude: 77.21, timezone: 'Asia/Kolkata', country: 'India' };
    const pune = { id: 'pune', name: 'Pune', latitude: 18.52, longitude: 73.86, timezone: 'Asia/Kolkata', country: 'India' };
    let finishPune;
    const pausePune = new Promise(resolve => { finishPune = resolve; });
    await page.route('**/api/air-quality/geocode?*', async (route) => {
      const query = new URL(route.request().url()).searchParams.get('q');
      if (query === 'Pune') await pausePune;
      return route.fulfill({ json: { locations: [query === 'Pune' ? pune : delhi], cached: false } });
    });
    await page.goto(base + '/?autostart=1');
    const controls = page.getByRole('region', { name: 'AirPulse environmental controls' });
    const search = controls.getByRole('searchbox');
    const previousMatch = controls.getByRole('button', { name: /^Delhi, India/ });
    await search.fill('Delhi');
    await previousMatch.waitFor();
    await search.fill('Pune');
    await previousMatch.waitFor({ state: 'hidden', timeout: 1000 });
    finishPune();
    await controls.getByRole('button', { name: /^Pune, India/ }).waitFor();
    assert.equal(await previousMatch.count(), 0);
  } finally { await context.close(); }
});
