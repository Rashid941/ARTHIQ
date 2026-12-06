import type { DashboardLoadState, DashboardPeriod } from "./types";

const CACHE_TTL_MS = 10_000;
const cache = new Map<string, { value: DashboardLoadState; savedAt: number }>();

function cacheKey(businessId: string, period: DashboardPeriod): string {
  return `${businessId}:${period}`;
}

export function readFreshDashboardCache(
  businessId: string,
  period: DashboardPeriod,
): DashboardLoadState | null {
  const key = cacheKey(businessId, period);
  const entry = cache.get(key);
  if (!entry) return null;
  if (Date.now() - entry.savedAt > CACHE_TTL_MS) {
    cache.delete(key);
    return null;
  }
  return entry.value;
}

export function writeDashboardCache(
  businessId: string,
  period: DashboardPeriod,
  value: DashboardLoadState,
): void {
  cache.set(cacheKey(businessId, period), { value, savedAt: Date.now() });
}

export function invalidateDashboardCache(): void {
  cache.clear();
}
