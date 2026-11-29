import { z } from 'zod';
import type {
  AirQualitySnapshot,
  GeoLocation,
  HourlyForecastPoint,
} from '../../shared/schemas/domain';
import { BoundedTtlCache } from '../services/cache';
import { logStructured } from '../middleware/security';

const GEOCODING_BASE = 'https://geocoding-api.open-meteo.com/v1/search';
const AIR_QUALITY_BASE = 'https://air-quality-api.open-meteo.com/v1/air-quality';

const OpenMeteoGeocodeResponseSchema = z.object({
  results: z
    .array(
      z.object({
        id: z.number(),
        name: z.string(),
        admin1: z.string().optional(),
        country: z.string().optional(),
        country_code: z.string().optional(),
        latitude: z.number().min(-90).max(90),
        longitude: z.number().min(-180).max(180),
        timezone: z.string().optional(),
      }),
    )
    .optional(),
});

const OpenMeteoAirQualityResponseSchema = z.object({
  latitude: z.number(),
  longitude: z.number(),
  timezone: z.string().optional(),
  hourly: z.object({
    time: z.array(z.string()).min(1),
    pm2_5: z.array(z.number().nullable()).min(1),
    pm10: z.array(z.number().nullable()).min(1),
    us_aqi: z.array(z.number().nullable()).optional(),
  }),
});

export interface OpenMeteoServiceOptions {
  fetchImpl?: typeof fetch;
  timeoutMs?: number;
  airQualityTtlMs?: number;
  geocodeTtlMs?: number;
}

export class UpstreamApiError extends Error {
  readonly code: 'TIMEOUT' | 'UPSTREAM_HTTP' | 'UPSTREAM_RATE_LIMIT' | 'MALFORMED_RESPONSE' | 'NETWORK_ERROR';
  readonly statusCode: number;

  constructor(
    code: UpstreamApiError['code'],
    message: string,
    statusCode = 502,
  ) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
  }
}

export class OpenMeteoAdapter {
  private readonly fetchImpl: typeof fetch;
  private readonly timeoutMs: number;
  private readonly airQualityTtlMs: number;
  private readonly geocodeTtlMs: number;
  private readonly geocodeCache = new BoundedTtlCache<GeoLocation[]>(60);
  private readonly airQualityCache = new BoundedTtlCache<AirQualitySnapshot>(60);

  constructor(options: OpenMeteoServiceOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? fetch;
    this.timeoutMs = options.timeoutMs ?? 8_000;
    this.airQualityTtlMs = options.airQualityTtlMs ?? 15 * 60 * 1000;
    this.geocodeTtlMs = options.geocodeTtlMs ?? 60 * 60 * 1000;
  }

  private async fetchJsonWithTimeout(url: URL): Promise<unknown> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const response = await this.fetchImpl(url.toString(), {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'SmogSyncAI/1.0 (Urban Air Quality Assistant)',
        },
        signal: controller.signal,
      });

      if (response.status === 429) {
        throw new UpstreamApiError(
          'UPSTREAM_RATE_LIMIT',
          'Open-Meteo rate limit reached. Please retry shortly or use demo mode.',
          429,
        );
      }

      if (!response.ok) {
        throw new UpstreamApiError(
          'UPSTREAM_HTTP',
          `Environmental data provider returned HTTP ${response.status}.`,
          502,
        );
      }

      try {
        return await response.json();
      } catch {
        throw new UpstreamApiError(
          'MALFORMED_RESPONSE',
          'Environmental data provider returned non-JSON content.',
          502,
        );
      }
    } catch (err) {
      if (err instanceof UpstreamApiError) throw err;
      if (err instanceof Error && err.name === 'AbortError') {
        throw new UpstreamApiError(
          'TIMEOUT',
          'Environmental data request timed out.',
          504,
        );
      }
      throw new UpstreamApiError(
        'NETWORK_ERROR',
        'Could not reach Open-Meteo environmental service.',
        503,
      );
    } finally {
      clearTimeout(timer);
    }
  }

  async searchCities(query: string): Promise<{ locations: GeoLocation[]; cached: boolean }> {
    const normalized = query.trim().toLowerCase();
    const fresh = this.geocodeCache.getFresh(normalized);
    if (fresh) {
      return { locations: fresh.value, cached: true };
    }

    try {
      const locations = await this.geocodeCache.dedupe(normalized, async () => {
        // Hardcoded allowlisted Open-Meteo geocoding URL — no arbitrary outbound URLs
        const url = new URL(GEOCODING_BASE);
        url.searchParams.set('name', query.trim());
        url.searchParams.set('count', '8');
        url.searchParams.set('language', 'en');
        url.searchParams.set('format', 'json');

        const raw = await this.fetchJsonWithTimeout(url);
        const parsed = OpenMeteoGeocodeResponseSchema.safeParse(raw);
        if (!parsed.success) {
          throw new UpstreamApiError(
            'MALFORMED_RESPONSE',
            'Geocoding service returned an unexpected schema.',
            502,
          );
        }

        const results = parsed.data.results ?? [];
        // Prioritize Indian cities first while preserving global matches
        const mapped: GeoLocation[] = results
          .sort((a, b) => Number(b.country_code === 'IN') - Number(a.country_code === 'IN'))
          .slice(0, 8)
          .map((item) => ({
            id: `om-${item.id}`,
            name: item.name,
            admin1: item.admin1,
            country: item.country ?? 'Unknown',
            latitude: item.latitude,
            longitude: item.longitude,
            timezone: item.timezone ?? 'Asia/Kolkata',
          }));

        this.geocodeCache.set(normalized, mapped, this.geocodeTtlMs);
        return mapped;
      });
      return { locations, cached: false };
    } catch (err) {
      const stale = this.geocodeCache.getStale(normalized);
      if (stale) {
        logStructured('warn', 'geocode_stale_fallback', { code: err instanceof UpstreamApiError ? err.code : 'UNKNOWN' });
        return { locations: stale.value, cached: true };
      }
      throw err;
    }
  }

  async fetchAirQuality(location: GeoLocation): Promise<AirQualitySnapshot> {
    const cacheKey = `${location.latitude.toFixed(2)},${location.longitude.toFixed(2)},${location.timezone}`;
    const fresh = this.airQualityCache.getFresh(cacheKey);
    if (fresh) {
      return {
        ...fresh.value,
        dataState: 'cached',
        isStale: false,
        notice: 'Served from bounded server cache (retrieved within the last 15 minutes). Forecast values are modelled by Open-Meteo / CAMS, not direct local sensors.',
      };
    }

    try {
      const liveSnapshot = await this.airQualityCache.dedupe(cacheKey, async () => {
        // Hardcoded allowlisted Open-Meteo Air Quality URL
        const url = new URL(AIR_QUALITY_BASE);
        url.searchParams.set('latitude', String(location.latitude));
        url.searchParams.set('longitude', String(location.longitude));
        url.searchParams.set('hourly', 'pm2_5,pm10,us_aqi');
        url.searchParams.set('timezone', location.timezone || 'auto');
        url.searchParams.set('forecast_days', '2');

        const raw = await this.fetchJsonWithTimeout(url);
        const parsed = OpenMeteoAirQualityResponseSchema.safeParse(raw);
        if (!parsed.success) {
          throw new UpstreamApiError(
            'MALFORMED_RESPONSE',
            'Air quality provider returned an invalid payload structure.',
            502,
          );
        }

        const { time, pm2_5, pm10, us_aqi } = parsed.data.hourly;
        const count = Math.min(time.length, pm2_5.length, pm10.length, 48);
        const hourly: HourlyForecastPoint[] = [];

        const firstDatePrefix = time[0]?.slice(0, 10) ?? '';
        for (let i = 0; i < count; i++) {
          const ts = time[i];
          const hourMatch = ts.match(/T(\d{2}):/);
          const hourOfDay = hourMatch ? Number.parseInt(hourMatch[1], 10) : i % 24;
          const datePrefix = ts.slice(0, 10);
          const dayOffset = datePrefix === firstDatePrefix ? 0 : 1;

          // Explicitly preserve null for missing values — never coerce null to 0
          const pm25Val = pm2_5[i] !== null && Number.isFinite(pm2_5[i]) ? Math.round((pm2_5[i] as number) * 10) / 10 : null;
          const pm10Val = pm10[i] !== null && Number.isFinite(pm10[i]) ? Math.round((pm10[i] as number) * 10) / 10 : null;
          const usAqiRaw = us_aqi?.[i];
          const usAqiVal =
            usAqiRaw !== undefined && usAqiRaw !== null && Number.isFinite(usAqiRaw)
              ? Math.round(usAqiRaw)
              : null;

          hourly.push({
            timestamp: ts,
            hourOfDay: Math.max(0, Math.min(23, hourOfDay)),
            dayOffset,
            pm25: pm25Val,
            pm10: pm10Val,
            usAqi: usAqiVal,
          });
        }

        const nowIso = new Date().toISOString();
        const resolvedTimezone = parsed.data.timezone ?? location.timezone;

        const snapshot: AirQualitySnapshot = {
          location: {
            ...location,
            timezone: resolvedTimezone,
          },
          dataState: 'live',
          source: 'Open-Meteo Air Quality API (CAMS Global / Regional Model)',
          attribution:
            'Air quality forecast data provided by Open-Meteo.com using Copernicus Atmosphere Monitoring Service (CAMS) modelled data.',
          forecastTimestamp: hourly[0]?.timestamp ?? nowIso,
          retrievedAt: nowIso,
          isStale: false,
          notice:
            'Modelled atmospheric forecast (not direct local street-level sensor readings). AQI values follow the US AQI scale (not Indian CPCB AQI).',
          hourly,
        };

        this.airQualityCache.set(cacheKey, snapshot, this.airQualityTtlMs);
        return snapshot;
      });

      return liveSnapshot;
    } catch (err) {
      const stale = this.airQualityCache.getStale(cacheKey);
      if (stale) {
        logStructured('warn', 'air_quality_stale_fallback', {
          code: err instanceof UpstreamApiError ? err.code : 'UNKNOWN',
        });
        return {
          ...stale.value,
          dataState: 'cached',
          isStale: true,
          notice: `Live Open-Meteo fetch unavailable (${err instanceof Error ? err.message : 'upstream error'}). Displaying stale cached forecast retrieved at ${stale.value.retrievedAt} — NOT live data.`,
        };
      }
      throw err;
    }
  }
}
