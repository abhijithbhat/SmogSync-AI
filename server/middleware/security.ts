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

function isSameOriginRequest(origin: string, req: Request): boolean {
  const host = req.headers.host;
  if (!host) return false;
  // req.protocol uses the direct connection unless the operator explicitly trusts a proxy.
  return origin === `${req.protocol}://${host}`;
}

export const CONTENT_SECURITY_POLICY = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; font-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'";

export const EDGE_WORKER_POLICY = "default-src 'none'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self' https://huggingface.co https://us.aws.cdn.hf.co; worker-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";

export function securityHeadersMiddleware(allowedOrigins: readonly string[] = [], production = false) {
  const allowlist = new Set(allowedOrigins.filter((origin) => origin !== '*' && !origin.includes('*')));

  return (req: Request, res: Response, next: NextFunction): void => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    if (production) res.setHeader('Content-Security-Policy', req.path === '/edge/worker.js' ? EDGE_WORKER_POLICY : CONTENT_SECURITY_POLICY);
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(self)');
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin');

    const requestOrigin = typeof req.headers.origin === 'string' ? req.headers.origin.trim() : '';

    if (allowlist.size > 0 || requestOrigin.length > 0) {
      res.setHeader('Vary', 'Origin');
    }

    if (requestOrigin.length > 0) {
      const isExplicitlyAllowed = allowlist.has(requestOrigin);
      const isSameOrigin = isSameOriginRequest(requestOrigin, req);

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
  maxTotalRequests: number;
  maxConcurrent: number;
}

/**
 * Sliding-window in-memory rate limiter bounded by key count to avoid memory growth.
 * Limitation: In multi-instance serverless hosting, limits are enforced per runtime instance.
 */
export function createRateLimiter(options: RateLimitOptions) {
  const buckets = new Map<string, number[]>();
  const maxTrackedClients = 2000;
  let total: number[] = [];
  let concurrent = 0;

  return (req: Request, res: Response, next: NextFunction): void => {
    const now = Date.now();
    const rawIp = req.ip ?? req.socket.remoteAddress ?? 'unknown';
    total = total.filter((timestamp) => now - timestamp < options.windowMs);
    if (!buckets.has(rawIp) && buckets.size >= maxTrackedClients) {
      const firstKey = buckets.keys().next().value;
      if (firstKey !== undefined) buckets.delete(firstKey);
    }

    const timestamps = (buckets.get(rawIp) ?? []).filter(
      (ts) => now - ts < options.windowMs,
    );

    if (timestamps.length >= options.maxRequests || total.length >= options.maxTotalRequests || concurrent >= options.maxConcurrent) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((options.windowMs - (now - (timestamps[0] ?? total[0] ?? now - options.windowMs))) / 1000),
      );
      res.setHeader('Retry-After', String(retryAfterSec));
      logStructured('warn', 'rate_limit_exceeded', {
        bucket: options.bucketName,
        retryAfterSec,
      });
      res.status(429).json({
        error: 'Too many requests. Please wait briefly and try again.',
        code: 'RATE_LIMITED',
        retryAfterSec,
      });
      return;
    }

    total.push(now);
    concurrent++;
    res.once('close', () => { concurrent--; });
    timestamps.push(now);
    buckets.set(rawIp, timestamps);
    next();
  };
}
