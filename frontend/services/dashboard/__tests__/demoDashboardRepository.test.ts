import {
  DASHBOARD_SCENARIOS,
  syntheticDashboardRepository,
} from "../demoDashboardRepository";
import type { DashboardScenario } from "../types";

describe("synthetic dashboard repository", () => {
  it("provides a selectable synthetic result or state for every scenario", async () => {
    for (const { id } of DASHBOARD_SCENARIOS) {
      const state = await syntheticDashboardRepository.load({
        period: "today",
        scenario: id,
      });

      expect(state.provenance.kind).toBe("synthetic");
      expect(state.provenance.label).toContain("SAMPLE DEMO DATA");

      if (id === "loading") {
        expect(state.status).toBe("loading");
      } else if (id === "error") {
        expect(state.status).toBe("error");
      } else if (id === "no-invoices") {
        expect(state.status).toBe("empty");
      } else {
        expect(state.status).toBe("ready");
      }
    }
  });

  it("keeps sales trends and payment method totals consistent for each period", async () => {
    for (const period of ["today", "7d", "mtd"] as const) {
      const state = await syntheticDashboardRepository.load({
        period,
        scenario: "populated",
      });
      if (state.status !== "ready") throw new Error("Expected populated fixture.");
      if (!state.data.collection.methods) throw new Error("Expected fixture payment-method data.");

      const trendTotal = state.data.sales.trend.reduce((total, point) => total + point.amount, 0);
      const methodTotal = state.data.collection.methods.reduce((total, method) => total + method.amount, 0);
      expect(trendTotal).toBeCloseTo(state.data.sales.gross.amount, 2);
      expect(methodTotal).toBeCloseTo(state.data.collection.amount.amount, 2);
    }
  });

  it("keeps zero-sales distinct from no-invoices", async () => {
    const zeroSales = await syntheticDashboardRepository.load({ period: "today", scenario: "zero-sales" });
    const noInvoices = await syntheticDashboardRepository.load({ period: "today", scenario: "no-invoices" });

    expect(zeroSales.status).toBe("ready");
    if (zeroSales.status !== "ready") throw new Error("Expected zero-sales fixture.");
    expect(zeroSales.data.sales.gross.amount).toBe(0);
    expect(zeroSales.data.invoices).toHaveLength(1);
    expect(zeroSales.data.invoices[0].invoiceStatus).toBe("cancelled");

    expect(noInvoices.status).toBe("empty");
    if (noInvoices.status !== "empty") throw new Error("Expected no-invoices fixture.");
    expect(noInvoices.data.invoices).toHaveLength(0);
  });

  it("returns independent fixture objects for repeat selections", async () => {
    const request = { period: "today" as const, scenario: "populated" as DashboardScenario };
    const first = await syntheticDashboardRepository.load(request);
    const second = await syntheticDashboardRepository.load(request);
    if (first.status !== "ready" || second.status !== "ready") {
      throw new Error("Expected populated fixtures.");
    }

    first.data.stock.items[0].quantity = 999;
    expect(second.data.stock.items[0].quantity).toBe(4);
  });
});
