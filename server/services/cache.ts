interface CacheEntry<T> {
  value: T;
  storedAt: number;
  expiresAt: number;
}

/**
 * Bounded TTL in-memory cache with stale-fallback support and in-flight request deduplication.
 * Note: In serverless deployments, each cold instance maintains its own ephemeral cache.
 */
export class BoundedTtlCache<T> {
  private readonly store = new Map<string, CacheEntry<T>>();
  private readonly inflight = new Map<string, Promise<T>>();
  private readonly maxEntries: number;

  constructor(maxEntries = 100) {
    this.maxEntries = Math.max(1, maxEntries);
  }

  getFresh(key: string, now = Date.now()): { value: T; storedAt: number } | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    if (now > entry.expiresAt) return null;
    // Refresh insertion order for LRU eviction
    this.store.delete(key);
    this.store.set(key, entry);
    return { value: entry.value, storedAt: entry.storedAt };
  }

  getStale(key: string): { value: T; storedAt: number } | null {
    const entry = this.store.get(key);
    if (!entry) return null;
    return { value: entry.value, storedAt: entry.storedAt };
  }

  set(key: string, value: T, ttlMs: number, now = Date.now()): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, {
      value,
      storedAt: now,
      expiresAt: now + ttlMs,
    });
  }

  async dedupe(key: string, work: () => Promise<T>): Promise<T> {
    const existing = this.inflight.get(key);
    if (existing) return existing;

    const promise = work().finally(() => {
      this.inflight.delete(key);
    });
    this.inflight.set(key, promise);
    return promise;
  }

  size(): number {
    return this.store.size;
  }

  clear(): void {
    this.store.clear();
    this.inflight.clear();
  }
}
