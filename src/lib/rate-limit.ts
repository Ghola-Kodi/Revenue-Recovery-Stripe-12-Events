/**
 * Tiny in-memory sliding-window limiter for the email sampler.
 *
 * This is intentionally best-effort: on serverless platforms each instance has
 * its own memory, so it slows a single spammer but is not a global quota. If
 * the demo is ever exposed to real traffic, move this to a shared store
 * (Upstash/Redis) or the platform's edge rate limiting.
 */

type Bucket = {
  count: number;
  resetAt: number;
};

const globalStore = globalThis as unknown as {
  __revengRateLimitBuckets?: Map<string, Bucket>;
};

const buckets = (globalStore.__revengRateLimitBuckets ??= new Map<string, Bucket>());
const MAX_BUCKETS = 5_000;

export type RateLimitResult = {
  allowed: boolean;
  remaining: number;
  resetAt: number;
};

export function checkRateLimit(key: string, limit: number, windowMs: number): RateLimitResult {
  const now = Date.now();

  // Bound memory if a lot of unique keys (for example random emails) arrive.
  if (buckets.size > MAX_BUCKETS) {
    for (const [bucketKey, bucket] of buckets) {
      if (bucket.resetAt <= now) buckets.delete(bucketKey);
    }
    if (buckets.size > MAX_BUCKETS) buckets.clear();
  }

  const current = buckets.get(key);
  if (!current || current.resetAt <= now) {
    const resetAt = now + windowMs;
    buckets.set(key, { count: 1, resetAt });
    return { allowed: true, remaining: Math.max(0, limit - 1), resetAt };
  }

  if (current.count >= limit) {
    return { allowed: false, remaining: 0, resetAt: current.resetAt };
  }

  current.count += 1;
  return { allowed: true, remaining: Math.max(0, limit - current.count), resetAt: current.resetAt };
}
