const buckets = new Map<string, number[]>();
const MAX_KEYS = 10_000;
const KEEP_MS = 60 * 60_000;

function recent(key: string, windowMs: number, now: number): number[] {
  return (buckets.get(key) ?? []).filter((t) => now - t < windowMs);
}

/** Forget keys with no hits in the last hour, so the map can't grow forever. */
function prune(now: number) {
  if (buckets.size < MAX_KEYS) return;
  for (const [key, hits] of buckets) if (!hits.length || now - hits[hits.length - 1] > KEEP_MS) buckets.delete(key);
}

/** True while `key` has fewer than `max` hits in the window. Doesn't count as a hit. */
export function underLimit(key: string, max: number, windowMs: number): boolean {
  return recent(key, windowMs, Date.now()).length < max;
}

/** Count one hit for `key`. */
export function record(key: string) {
  const now = Date.now();
  prune(now);
  buckets.set(key, [...recent(key, KEEP_MS, now), now]);
}

/** Simple sliding-window limiter (per server instance): counts the hit and says whether it's allowed. */
export function allow(key: string, max: number, windowMs: number): boolean {
  if (!underLimit(key, max, windowMs)) return false;
  record(key);
  return true;
}
