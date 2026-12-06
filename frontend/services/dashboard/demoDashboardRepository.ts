import {
  DashboardLoadRequest,
  DashboardLoadState,
  DashboardRepository,
  DashboardScenario,
} from "./types";
import {
  cloneDemoDashboardFixture,
  SYNTHETIC_DASHBOARD_BUSINESS,
  SYNTHETIC_DASHBOARD_PROVENANCE,
} from "./demoDashboardFixtures";

export const DASHBOARD_SCENARIOS: ReadonlyArray<{
  id: DashboardScenario;
  label: string;
}> = [
  { id: "populated", label: "Populated dashboard" },
  { id: "zero-sales", label: "Zero sales" },
  { id: "no-invoices", label: "No invoices" },
  { id: "high-outstanding", label: "High outstanding" },
  { id: "low-stock", label: "Low stock" },
  { id: "long-names", label: "Long names" },
  { id: "large-amounts", label: "Large amounts" },
  { id: "mixed-payment-statuses", label: "Mixed payment statuses" },
  { id: "loading", label: "Loading state" },
  { id: "error", label: "Error state" },
];

export function isDashboardScenario(value: unknown): value is DashboardScenario {
  return typeof value === "string" && DASHBOARD_SCENARIOS.some((item) => item.id === value);
}

export function resolveDashboardScenario(value: unknown): DashboardScenario {
  return isDashboardScenario(value) ? value : "populated";
}

export const syntheticDashboardRepository: DashboardRepository = {
  provenance: SYNTHETIC_DASHBOARD_PROVENANCE,
  previewBusiness: SYNTHETIC_DASHBOARD_BUSINESS,

  async load({ period, scenario }: DashboardLoadRequest): Promise<DashboardLoadState> {
    if (scenario === "loading") {
      return {
        status: "loading",
        provenance: SYNTHETIC_DASHBOARD_PROVENANCE,
        business: SYNTHETIC_DASHBOARD_BUSINESS,
      };
    }

    if (scenario === "error") {
      return {
        status: "error",
        provenance: SYNTHETIC_DASHBOARD_PROVENANCE,
        business: SYNTHETIC_DASHBOARD_BUSINESS,
        message: "Synthetic demo error scenario. No backend request was made.",
      };
    }

    const data = cloneDemoDashboardFixture(scenario, period);
    return {
      status: scenario === "no-invoices" ? "empty" : "ready",
      provenance: data.provenance,
      data,
    };
  },
};
