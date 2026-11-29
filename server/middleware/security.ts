import type { NextFunction, Request, Response } from 'express';

/**
 * Privacy-preserving structured log helper.
 * Never logs request bodies, API keys, authorization headers, or user text.
 */
export function logStructured(
  level: 'info' | 'warn' | 'error',
  event: string,
  meta: Record<string, string | number | boolean | null | undefined> = {},
): void {
  const payload = {
    ts: new Date().toISOString(),
    level,
    event,
    ...meta,
  };
  const line = JSON.stringify(payload);
  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.info(line);
  }
}

function isSameOriginRequest(requestOrigin: string, hostHeader: string | undefined): boolean {
  if (!hostHeader) return false;
  try {
    const parsed = new URL(requestOrigin);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return false;
    return parsed.host.toLowerCase() === hostHeader.toLowerCase();
  } catch {
    return false;
  }
}

export function securityHeadersMiddleware(allowedOrigins: readonly string[] = []) {
  const allowlist = new Set(allowedOrigins.filter((origin) => origin !== '*' && !origin.includes('*')));

  return (req: Request, res: Response, next: NextFunction): void => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');

    const requestOrigin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';

    if (allowlist.size > 0 || requestOrigin.length > 0) {
      res.setHeader('Vary', 'Origin');
    }

    if (requestOrigin.length > 0) {
      const isExplicitlyAllowed = allowlist.has(requestOrigin);
      const isSameOrigin = isSameOriginRequest(requestOrigin, req.headers.host);

      if (isExplicitlyAllowed) {
        // Explicit cross-origin allowlist match (never wildcard '*')
        res.setHeader('Access-Control-Allow-Origin', requestOrigin);
        res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
        res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
        res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');

        if (req.method === 'OPTIONS') {
          res.status(204).end();
          return;
        }
      } else if (isSameOrigin) {
        // Same-origin requests succeed cleanly without opening cross-origin CORS headers
        if (req.method === 'OPTIONS') {
          res.status(204).end();
          return;
        }
      } else if (req.method === 'OPTIONS') {
        // Explicitly deny unauthorized cross-origin preflight requests
        res.status(403).json({
          error: 'Cross-origin request denied. Configure ALLOWED_ORIGIN explicitly if cross-origin access is required.',
          code: 'CORS_ORIGIN_DENIED',
        });
        return;
      }
    } else if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }

    next();
  };
}

export interface RateLimitOptions {
  windowMs: number;
  maxRequests: number;
  bucketName: string;
}

/**
 * Sliding-window in-memory rate limiter bounded by key count to avoid memory growth.
 * Limitation: In multi-instance serverless hosting, limits are enforced per runtime instance.
 */
export function createRateLimiter(options: RateLimitOptions) {
  const buckets = new Map<string, number[]>();
  const maxTrackedClients = 2000;

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const rawIp =
      (typeof req.headers['x-forwarded-for'] === 'string'
        ? req.headers['x-forwarded-for'].split(',')[0]?.trim()
        : undefined) ??
      req.socket.remoteAddress ??
      'unknown';

    if (!buckets.has(rawIp) && buckets.size >= maxTrackedClients) {
      const firstKey = buckets.keys().next().value;
      if (firstKey !== undefined) buckets.delete(firstKey);
    }

    const timestamps = (buckets.get(rawIp) ?? []).filter(
      (ts) => now - ts < options.windowMs,
    );

    if (timestamps.length >= options.maxRequests) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((options.windowMs - (now - timestamps[0])) / 1000),
      );
      res.setHeader('Retry-After', String(retryAfterSec));
      logStructured('warn', 'rate_limit_exceeded', {
        bucket: options.bucketName,
        path: req.path,
        retryAfterSec,
      });
      res.status(429).json({
        error: 'Too many requests. Please wait briefly and try again.',
        code: 'RATE_LIMITED',
        retryAfterSec,
      });
      return;
    }

    timestamps.push(now);
    buckets.set(rawIp, timestamps);
    next();
  };
}
