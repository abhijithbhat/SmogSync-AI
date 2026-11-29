import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { validTimeZone } from '../shared/forecastTime.js';
import { z } from 'zod';
import {
  ExplainPlanRequestSchema,
  ExplainPlanResponseSchema,
  ExtractedConstraintPatchSchema,
  ExtractConstraintsRequestSchema,
} from '../shared/schemas/domain.js';
import { loadServerConfig, type ServerConfig } from './config/env.js';
import {
  createRateLimiter,
  logStructured,
  securityHeadersMiddleware,
} from './middleware/security.js';
import { OpenMeteoAdapter, UpstreamApiError } from './adapters/openMeteo.js';
import { HybridSyncMindProvider, type SyncMindProvider } from './adapters/aiProvider.js';

export interface ApiAppDependencies {
  config?: ServerConfig;
  openMeteo?: OpenMeteoAdapter;
  syncMind?: SyncMindProvider;
  disableRateLimiting?: boolean;
}

const GeocodeQuerySchema = z.object({
  q: z.string().trim().min(2).max(80),
});

const coordinate = (min: number, max: number) => z.string().trim()
  .regex(/^-?(?:\d+\.?\d*|\.\d+)$/).transform(Number).pipe(z.number().min(min).max(max));
const ForecastQuerySchema = z.object({
  lat: coordinate(-90, 90),
  lon: coordinate(-180, 180),
  name: z.string().trim().min(1).max(120).default('Selected Location'),
  admin1: z.string().trim().max(120).optional(),
  country: z.string().trim().min(1).max(80).default('India'),
  timezone: z.string().trim().min(1).max(80).refine((zone) => zone === 'auto' || validTimeZone(zone)).default('Asia/Kolkata'),
});

export function createApiApp(deps: ApiAppDependencies = {}): Express {
  const config = deps.config ?? loadServerConfig();
  const openMeteo =
    deps.openMeteo ??
    new OpenMeteoAdapter({
      timeoutMs: config.upstreamTimeoutMs,
      airQualityTtlMs: config.airQualityCacheTtlMs,
      geocodeTtlMs: config.geocodeCacheTtlMs,
    });
  const syncMind =
    deps.syncMind ??
    new HybridSyncMindProvider({
      geminiClient: null,
      model: config.geminiModel,
      timeoutMs: config.aiTimeoutMs,
    });

  const app = express();
  app.disable('x-powered-by');
  if (config.rejectedAiConfiguration) logStructured('warn', 'external_ai_configuration_ignored', { code: 'APPROVAL_REQUIRED' });
  if (config.wildcardOriginRejected) {
    logStructured('warn', 'cors_wildcard_rejected', {
      message: 'Wildcard origin in ALLOWED_ORIGIN was ignored; specify explicit origins only.',
    });
  }
  app.use(securityHeadersMiddleware(config.allowedOrigins, config.nodeEnv === 'production'));
  const json = express.json({ limit: '64kb' });
  const requireJson = (req: Request, res: Response, next: NextFunction): void => {
    if (!req.is('application/json')) {
      res.status(415).json({ error: 'Send an application/json request.', code: 'JSON_REQUIRED' });
      return;
    }
    next();
  };

  // Lightweight privacy-preserving request timing middleware
  app.use('/api', (req, res, next) => {
    res.setHeader('Cache-Control', 'no-store');
    const started = Date.now();
    res.on('finish', () => {
      logStructured('info', 'api_request', {
        method: req.method,
        route: typeof req.route?.path === 'string' ? req.route.path : 'unmatched',
        status: res.statusCode,
        durationMs: Date.now() - started,
      });
    });
    next();
  });

  const airQualityLimiter = deps.disableRateLimiting
    ? (_req: Request, _res: Response, next: NextFunction) => next()
    : createRateLimiter({ windowMs: 60_000, maxRequests: 45, maxTotalRequests: 180, maxConcurrent: 16, bucketName: 'air_quality' });

  const syncMindLimiter = deps.disableRateLimiting
    ? (_req: Request, _res: Response, next: NextFunction) => next()
    : createRateLimiter({ windowMs: 60_000, maxRequests: 12, maxTotalRequests: 60, maxConcurrent: 4, bucketName: 'syncmind' });

  app.get('/api/health', (_req, res) => {
    res.status(200).json({
      status: 'ok',
      service: 'smogsync-ai',
      version: '1.0.0',
      timestamp: new Date().toISOString(),
      aiConfigured: false,
      aiMode: 'deterministic_fallback',
      externalAiProcessing: config.externalAiProcessing,
      corsMode: config.allowedOrigins.length > 0 ? 'explicit_allowlist' : 'same_origin_default',
      uptimeSec: Math.round(process.uptime()),
    });
  });

  app.get('/api/ready', (_req, res) => {
    res.status(200).json({ status: 'ready', processing: 'deterministic_fallback', upstreamForecast: 'checked_on_request' });
  });

  app.get('/api/air-quality/geocode', airQualityLimiter, async (req, res, next) => {
    try {
      const parsed = GeocodeQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Please enter at least 2 characters for city search.',
          code: 'INVALID_QUERY',
        });
        return;
      }

      const result = await openMeteo.searchCities(parsed.data.q);
      res.status(200).json(result);
    } catch (err) {
      next(err);
    }
  });

  app.get('/api/air-quality/forecast', airQualityLimiter, async (req, res, next) => {
    try {
      const parsed = ForecastQuerySchema.safeParse(req.query);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Invalid latitude, longitude, or timezone parameters.',
          code: 'INVALID_COORDINATES',
        });
        return;
      }

      const snapshot = await openMeteo.fetchAirQuality({
        id: `loc-${parsed.data.lat.toFixed(3)}-${parsed.data.lon.toFixed(3)}`,
        name: parsed.data.name,
        admin1: parsed.data.admin1,
        country: parsed.data.country,
        latitude: parsed.data.lat,
        longitude: parsed.data.lon,
        timezone: parsed.data.timezone === 'auto' ? 'UTC' : parsed.data.timezone,
      }, parsed.data.timezone === 'auto');

      res.status(200).json(snapshot);
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/syncmind/extract', syncMindLimiter, requireJson, json, async (req, res, next) => {
    try {
      const parsed = ExtractConstraintsRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Household note must be between 5 and 1200 characters.',
          code: 'INVALID_PAYLOAD',
        });
        return;
      }

      const result = await syncMind.extractConstraints(parsed.data.text);
      res.status(200).json({ ...result, extracted: ExtractedConstraintPatchSchema.parse(result.extracted) });
    } catch (err) {
      next(err);
    }
  });

  app.post('/api/syncmind/explain', syncMindLimiter, requireJson, json, async (req, res, next) => {
    try {
      const parsed = ExplainPlanRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        res.status(400).json({
          error: 'Invalid plan explanation payload.',
          code: 'INVALID_PAYLOAD',
        });
        return;
      }

      const result = await syncMind.explainPlan(parsed.data);
      res.status(200).json(ExplainPlanResponseSchema.parse(result));
    } catch (err) {
      next(err);
    }
  });

  // Unknown API routes return JSON 404 rather than HTML
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API route not found.', code: 'NOT_FOUND' });
  });

  // Sanitized error handler (never leaks stack traces or credentials)
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof UpstreamApiError) {
      logStructured('warn', 'upstream_error', {
        route: typeof req.route?.path === 'string' ? req.route.path : 'unmatched',
        code: err.code,
        status: err.statusCode,
      });
      res.status(err.statusCode).json({
        error: err.message,
        code: err.code,
      });
      return;
    }

    if (err && typeof err === 'object' && 'type' in err && err.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Request body contains invalid JSON.', code: 'INVALID_JSON' });
      return;
    }

    if (err && typeof err === 'object' && 'type' in err && (err as { type?: string }).type === 'entity.too.large') {
      res.status(413).json({
        error: 'Request payload exceeds the 64 KB safety limit.',
        code: 'PAYLOAD_TOO_LARGE',
      });
      return;
    }

    logStructured('error', 'unhandled_api_error', {
      route: typeof req.route?.path === 'string' ? req.route.path : 'unmatched',
      code: 'INTERNAL_ERROR',
    });
    res.status(500).json({
      error: 'An unexpected server error occurred. Core local planning remains available.',
      code: 'INTERNAL_ERROR',
    });
  });

  return app;
}
