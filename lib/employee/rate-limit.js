'use strict';

/**
 * Small in-memory limiter for authentication endpoints. The API runs as a
 * single Render web instance, so an in-process window is sufficient and keeps
 * the service dependency-free.
 */
function createLimiter({ windowMs, max, maxKeys = 5000 }) {
  const buckets = new Map();

  function prune(now) {
    if (buckets.size <= maxKeys) return;
    for (const [key, hits] of buckets) {
      if (!hits.some((ts) => now - ts < windowMs)) buckets.delete(key);
    }
  }

  function recent(key, now) {
    const hits = (buckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (hits.length) buckets.set(key, hits);
    else buckets.delete(key);
    return hits;
  }

  return {
    /** Returns 0 if allowed, otherwise the number of seconds to wait. */
    retryAfter(key) {
      const now = Date.now();
      const hits = recent(key, now);
      if (hits.length < max) return 0;
      return Math.max(1, Math.ceil((hits[0] + windowMs - now) / 1000));
    },
    /** Records an attempt and returns the number of attempts left. */
    hit(key) {
      const now = Date.now();
      const hits = recent(key, now);
      hits.push(now);
      buckets.set(key, hits);
      prune(now);
      return Math.max(0, max - hits.length);
    },
    clear(key) {
      buckets.delete(key);
    },
    reset() {
      buckets.clear();
    }
  };
}

module.exports = { createLimiter };
