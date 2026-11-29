import {
  AirQualitySnapshotSchema,
  ExplainPlanResponseSchema,
  ExtractedConstraintPatchSchema,
  GeoLocationSchema,
  type AirQualitySnapshot,
  type ExplainPlanRequest,
  type ExplainPlanResponse,
  type ExtractedConstraintPatch,
  type GeoLocation,
} from '../../../shared/schemas/domain';
import { z } from 'zod';

const GeocodeResponseSchema = z.object({
  locations: z.array(GeoLocationSchema),
  cached: z.boolean(),
});

const ExtractApiResponseSchema = z.object({
  mode: z.enum(['gemini', 'deterministic_fallback']),
  modelUsed: z.string().nullable(),
  extracted: ExtractedConstraintPatchSchema,
  fallbackReason: z.string().nullable(),
});

export interface ExtractApiResponse {
  mode: 'gemini' | 'deterministic_fallback';
  modelUsed: string | null;
  extracted: ExtractedConstraintPatch;
  fallbackReason: string | null;
}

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
    const res = await fetch(url, { ...init, signal: controller.signal });
    const body = await res.json().catch(() => null);
    if (!res.ok) {
      const errMsg =
        body && typeof body === 'object' && 'error' in body && typeof body.error === 'string'
          ? body.error
          : `Request failed with status ${res.status}`;
      const errCode =
        body && typeof body === 'object' && 'code' in body && typeof body.code === 'string'
          ? body.code
          : 'HTTP_ERROR';
      throw new ApiClientError(errMsg, res.status, errCode);
    }
    return body;
  } catch (err) {
    if (err instanceof ApiClientError) throw err;
    if (err instanceof Error && err.name === 'AbortError') {
      throw new ApiClientError('Request cancelled or timed out.', 408, 'TIMEOUT_OR_ABORT');
    }
    throw new ApiClientError(
      'Unable to reach SmogSync API. You may be offline — local planning and demo fixtures remain available.',
      0,
      'OFFLINE_OR_NETWORK',
    );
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
): Promise<AirQualitySnapshot> {
  const params = new URLSearchParams({
    lat: String(location.latitude),
    lon: String(location.longitude),
    name: location.name,
    country: location.country,
    timezone: location.timezone || 'Asia/Kolkata',
  });
  if (location.admin1) params.set('admin1', location.admin1);

  const raw = await fetchJsonWithTimeout(`/api/air-quality/forecast?${params.toString()}`, {
    method: 'GET',
    signal,
  });
  const parsed = AirQualitySnapshotSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ApiClientError('Unexpected air quality forecast payload.', 502, 'INVALID_SCHEMA');
  }
  return parsed.data;
}

export async function extractConstraintsApi(
  text: string,
  currentCity?: string,
): Promise<ExtractApiResponse> {
  const raw = await fetchJsonWithTimeout(
    '/api/syncmind/extract',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, currentCity }),
    },
    15_000,
  );
  const parsed = ExtractApiResponseSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ApiClientError('Unexpected SyncMind extraction payload.', 502, 'INVALID_SCHEMA');
  }
  return parsed.data;
}

export async function explainPlanApi(request: ExplainPlanRequest): Promise<ExplainPlanResponse> {
  const raw = await fetchJsonWithTimeout(
    '/api/syncmind/explain',
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(request),
    },
    15_000,
  );
  const parsed = ExplainPlanResponseSchema.safeParse(raw);
  if (!parsed.success) {
    throw new ApiClientError('Unexpected SyncMind explanation payload.', 502, 'INVALID_SCHEMA');
  }
  return parsed.data;
}
