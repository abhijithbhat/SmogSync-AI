export const DEFAULT_GEMINI_MODEL = 'gemini-4-hydrogen';

export interface ServerConfig {
  port: number;
  nodeEnv: string;
  geminiApiKey: string | null;
  geminiModel: string;
  /**
   * Explicit cross-origin allowlist parsed from ALLOWED_ORIGIN (comma-separated).
   * Empty by default so only same-origin frontend-to-backend requests are allowed without CORS.
   * Unrestricted wildcard '*' is never permitted.
   */
  allowedOrigins: readonly string[];
  wildcardOriginRejected: boolean;
  appUrl: string | null;
  upstreamTimeoutMs: number;
  aiTimeoutMs: number;
  airQualityCacheTtlMs: number;
  geocodeCacheTtlMs: number;
}

const PROHIBITED_MODELS = new Set([
  'gemini-1.5-flash',
  'gemini-1.5-pro',
  'gemini-pro',
  'gemini-2.0-flash',
  'gemini-2.0-pro',
  'gemini-2.0-flash-thinking',
]);

export function parseAllowedOrigins(rawValue?: string): {
  origins: string[];
  wildcardRejected: boolean;
} {
  if (!rawValue || rawValue.trim().length === 0) {
    return { origins: [], wildcardRejected: false };
  }

  const seen = new Set<string>();
  let wildcardRejected = false;

  for (const part of rawValue.split(',')) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    if (trimmed === '*' || trimmed.includes('*')) {
      wildcardRejected = true;
      continue;
    }

    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
        seen.add(parsed.origin);
      }
    } catch {
      // Ignore malformed origin strings without crashing startup
    }
  }

  return { origins: Array.from(seen), wildcardRejected };
}

function parseOptionalUrl(rawValue?: string): string | null {
  const trimmed = rawValue?.trim() ?? '';
  if (!trimmed || trimmed === 'MY_APP_URL' || trimmed === 'YOUR_APP_URL') {
    return null;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function loadServerConfig(env: NodeJS.ProcessEnv = process.env): ServerConfig {
  const rawKey = env.GEMINI_API_KEY?.trim() ?? '';
  const isPlaceholder =
    rawKey.length === 0 ||
    rawKey === 'MY_GEMINI_API_KEY' ||
    rawKey === 'YOUR_GEMINI_API_KEY';

  const requestedModel = env.GEMINI_MODEL?.trim() || DEFAULT_GEMINI_MODEL;
  const safeModel = PROHIBITED_MODELS.has(requestedModel)
    ? DEFAULT_GEMINI_MODEL
    : requestedModel;

  const portNum = Number.parseInt(env.PORT ?? '3000', 10);
  const { origins: allowedOrigins, wildcardRejected: wildcardOriginRejected } =
    parseAllowedOrigins(env.ALLOWED_ORIGIN);

  return {
    port: Number.isFinite(portNum) && portNum > 0 && portNum < 65536 ? portNum : 3000,
    nodeEnv: env.NODE_ENV?.trim() || 'development',
    geminiApiKey: isPlaceholder ? null : rawKey,
    geminiModel: safeModel,
    allowedOrigins,
    wildcardOriginRejected,
    appUrl: parseOptionalUrl(env.APP_URL),
    upstreamTimeoutMs: 8_000,
    aiTimeoutMs: 8_000,
    airQualityCacheTtlMs: 15 * 60 * 1000, // 15 minutes fresh TTL
    geocodeCacheTtlMs: 60 * 60 * 1000, // 1 hour fresh TTL
  };
}
