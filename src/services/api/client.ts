import {
  AirQualitySnapshotSchema,
  GeoLocationSchema,
  type AirQualitySnapshot,
  type GeoLocation,
} from '../../../shared/schemas/domain';
import { z } from 'zod';

const GeocodeResponseSchema = z.object({
  locations: z.array(GeoLocationSchema),
  cached: z.boolean(),
});

export class ApiClientError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(message: string, status = 0, code = 'NETWORK_ERROR') {
    super(message);
    this.status = status;
    this.code = code;
  }
}

async function fetchJsonWithTimeout(
  url: string,
  init: RequestInit = {},
  timeoutMs = 12_000,
): Promise<unknown> {
  const controller = new AbortController();
  const externalSignal = init.signal;
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }

  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetch(url, { ...init, cache: 'no-store', signal: controller.signal });
    const isJson = res.headers.get('content-type')?.includes('application/json');
    if (!isJson) {
      const routingError = res.ok || res.status === 404;
      throw new ApiClientError(routingError
        ? 'The AirPulse route is unavailable on this deployment. Try again later or use the demo.'
        : 'The SmogSync backend is unavailable. Try again later or use the demo.',
      res.status, routingError ? 'API_ROUTE_UNAVAILABLE' : 'BACKEND_UNAVAILABLE');
    }
    const body = await res.json();
    if (!res.ok) {
      const errMsg =
        body && typeof body === 'object' && 'error' in body && typeof body.error === 'string'
          ? body.error
          : `Request failed with status ${res.status}`;
      const errCode =
        body && typeof body === 'object' && 'code' in body && typeof body.code === 'string'
          ? body.code
          : 'HTTP_ERROR';
      if (res.status === 404 && errCode === 'NOT_FOUND') {
        throw new ApiClientError('The AirPulse route is unavailable on this deployment. Try again later or use the demo.',
          res.status, 'API_ROUTE_UNAVAILABLE');
      }
      const upstreamFailure = ['UPSTREAM_HTTP', 'UPSTREAM_RATE_LIMIT', 'MALFORMED_RESPONSE', 'NETWORK_ERROR', 'TIMEOUT'].includes(errCode);
      throw new ApiClientError(upstreamFailure ? `Open-Meteo could not supply data. ${errMsg} Try again shortly.` : errMsg,
        res.status, errCode);
    }
    return body;
  } catch (err) {
    if (err instanceof ApiClientError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ApiClientError('The SmogSync request timed out. Check your connection and try again.', 408, 'TIMEOUT_OR_ABORT');
    }
    if (err instanceof SyntaxError) throw new ApiClientError('SmogSync returned unreadable data. Try again shortly.', 502, 'INVALID_JSON');
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      throw new ApiClientError('You’re offline. Reconnect to refresh AirPulse. Saved plans and the demo are available.', 0, 'OFFLINE');
    }
    throw new ApiClientError('Could not reach the SmogSync backend. Check your connection and retry.', 0, 'NETWORK_ERROR');
  } finally {
    clearTimeout(timer);
    if (externalSignal) {
      externalSignal.removeEventListener('abort', onExternalAbort);
    }
  }
}

export async function searchCitiesApi(
  query: string,
  signal?: AbortSignal,
): Promise<{ locations: GeoLocation[]; cached: boolean }> {
  const params = new URLSearchParams({ q: query });
  const raw = await fetchJsonWithTimeout(`/api/air-quality/geocode?${params.toString()}`, {
    method: 'GET',
    signal,
  });
  const parsed = GeocodeResponseSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ApiClientError('Unexpected city search response format.', 502, 'INVALID_SCHEMA');
  }
  return parsed.data;
}

export async function fetchAirQualityApi(
  location: GeoLocation,
  signal?: AbortSignal,
  resolveTimeZone = false,
): Promise<AirQualitySnapshot> {
  const params = new URLSearchParams({
    lat: String(location.latitude),
    lon: String(location.longitude),
    name: location.name,
    country: location.country,
    timezone: resolveTimeZone ? 'auto' : location.timezone,
  });
  if (location.admin1) params.set('admin1', location.admin1);

  const raw = await fetchJsonWithTimeout(`/api/air-quality/forecast?${params.toString()}`, {
    method: 'GET',
    signal,
  });
  const parsed = AirQualitySnapshotSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ApiClientError('AirPulse returned an unreadable forecast. Try again shortly.', 502, 'INVALID_SCHEMA');
  }
  const forecast = parsed.data;
  const firstHour = Date.parse(`${forecast.forecastTimestamp}Z`);
  if ((forecast.dataState !== 'live' && forecast.dataState !== 'cached') || !forecast.hourly.length ||
      !Number.isFinite(Date.parse(forecast.retrievedAt)) || !Number.isFinite(firstHour) ||
      new Date(firstHour).toISOString().slice(0, 16) !== forecast.forecastTimestamp) {
    throw new ApiClientError('AirPulse returned no timestamped forecast. Try again shortly.', 502, 'INVALID_FORECAST');
  }
  return forecast;
}
