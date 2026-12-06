import type { MetricValue } from "./types";

export function formatDashboardAmount(value: MetricValue): string {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: value.currency,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value.amount) ? value.amount : 0);
}
