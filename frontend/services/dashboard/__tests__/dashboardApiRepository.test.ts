jest.mock("../../api", () => ({
  apiRequest: jest.fn(),
  ApiConnectionError: class ApiConnectionError extends Error {},
  ApiError: class ApiError extends Error {
    status: number;
    constructor(message: string, status: number) {
      super(message);
      this.status = status;
    }
  },
}));
jest.mock("../../auth", () => ({ getCurrentUser: jest.fn() }));
jest.mock("../../session", () => ({ getStoredAccessToken: jest.fn() }));

import { apiRequest, ApiConnectionError, ApiError } from "../../api";
import { getCurrentUser } from "../../auth";
import { getStoredAccessToken } from "../../session";
import { dashboardApiRepository } from "../dashboardApiRepository";
import { invalidateDashboardCache } from "../dashboardCache";
import { DashboardRepositoryError } from "../types";

const apiRequestMock = jest.mocked(apiRequest);
const getCurrentUserMock = jest.mocked(getCurrentUser);
const getStoredAccessTokenMock = jest.mocked(getStoredAccessToken);

describe("dashboard API repository", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    invalidateDashboardCache();
    getStoredAccessTokenMock.mockResolvedValue("access-token");
    getCurrentUserMock.mockResolvedValue({
      user_id: "user-1",
      owner_name: "Asha",
      email: "asha@example.invalid",
      businesses: [{ business_id: "business-1", business_name: "Asha Stores", business_type: "Retail", role: "owner" }],
    });
    apiRequestMock.mockImplementation(async (path: string) => {
      if (path === "/api/businesses/business-1") {
        return {
          business_id: "business-1", business_name: "Asha Stores", business_type: "Retail",
          gstin: null, sales_targets: { daily: 5000 }, role: "owner", is_active: true,
        } as never;
      }
      if (path.includes("/summary?")) {
        return {
          business_id: "business-1", total_invoices: 1, cancelled_invoices: 0,
          total_sales: 1000, total_gst: 100, total_paid: 700, total_outstanding: 300,
          paid_invoices: 0, partially_paid_invoices: 1, unpaid_invoices: 0,
          period_start: "2026-11-18", period_end: "2026-11-18",
          daily_sales: [], hourly_sales: [{ hour: "10:00", total_sales: 1000, invoice_count: 1 }],
          previous_period_sales: 800, sales_change_percent: 25,
        } as never;
      }
      if (path.includes("/outstanding?")) {
        return { business_id: "business-1", outstanding_amount: 0, customer_count: 0, invoice_count: 0, pending_invoice_count: 0, customers: [] } as never;
      }
      if (path.includes("/sales/businesses/")) {
        return { total: 1, page: 1, page_size: 20, total_pages: 1, sales: [] } as never;
      }
      if (path.includes("/products/businesses/")) {
        return { total: 9, page: 1, page_size: 1, total_pages: 9, products: [] } as never;
      }
      if (path.includes("/low-stock")) {
        return { total: 0, page: 1, page_size: 20, total_pages: 0, products: [] } as never;
      }
      throw new Error(`Unexpected dashboard endpoint: ${path}`);
    });
  });

  it("loads the authenticated user's first linked business through existing endpoints", async () => {
    const state = await dashboardApiRepository.load({ period: "today", scenario: "populated" });

    expect(state.status).toBe("ready");
    expect(state.connectivityStatus).toBe("connected");
    if (state.status !== "ready") throw new Error("Expected API dashboard data.");
    expect(state.data.business.name).toBe("Asha Stores");
    expect(state.data.sales.gross.amount).toBe(1000);
    expect(state.data.collection.amount.amount).toBe(700);
    expect(state.data.collection.methods).toBeUndefined();
    expect(apiRequestMock).not.toHaveBeenCalledWith("/api/businesses/business-1", { method: "GET" }, "access-token");
    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.stringMatching(/^\/api\/sales\/businesses\/business-1\/summary\?/),
      { method: "GET" },
      "access-token"
    );
    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.stringMatching(/^\/api\/sales\/businesses\/business-1\?page=1&page_size=20&start_date=.*&end_date=.*&data_mode=(development|business)$/),
      { method: "GET" },
      "access-token"
    );
    expect(apiRequestMock).toHaveBeenCalledWith(
      "/api/products/businesses/business-1?page=1&page_size=1",
      { method: "GET" },
      "access-token"
    );
    expect(apiRequestMock).toHaveBeenCalledWith(
      "/api/inventory/businesses/business-1/low-stock?page=1&page_size=20",
      { method: "GET" },
      "access-token"
    );
    expect(apiRequestMock).toHaveBeenCalledWith(
      expect.stringMatching(/^\/api\/sales\/businesses\/business-1\/outstanding\?start_date=.*&end_date=.*&data_mode=(development|business)$/),
      { method: "GET" },
      "access-token"
    );
  });

  it("classifies transport failures as disconnected", async () => {
    getCurrentUserMock.mockRejectedValue(new ApiConnectionError("Network unavailable"));

    await expect(dashboardApiRepository.load({ period: "today", scenario: "populated" }))
      .rejects.toMatchObject({ connectivityStatus: "disconnected" });
  });

  it("classifies HTTP failures as API errors", async () => {
    apiRequestMock.mockRejectedValueOnce(new ApiError("Forbidden", 403));

    await expect(dashboardApiRepository.load({ period: "today", scenario: "populated" }))
      .rejects.toEqual(expect.objectContaining<Partial<DashboardRepositoryError>>({
        connectivityStatus: "error",
        message: "Forbidden",
      }));
  });
});
