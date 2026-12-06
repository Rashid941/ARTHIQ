import { apiRequest, ApiConnectionError } from "../api";
import { getCurrentUser } from "../auth";
import { getStoredAccessToken } from "../session";
import { readFreshDashboardCache, writeDashboardCache } from "./dashboardCache";
import {
  BusinessDetailsResponse,
  LowStockResponse,
  mapDashboardPresentation,
  ProductListResponse,
  SalesListResponse,
  SalesSummaryResponse,
  OutstandingLedgerResponse,
} from "./dashboardMapper";
import {
  DashboardLoadRequest,
  DashboardLoadState,
  DashboardPeriod,
  DashboardRepository,
  DashboardRepositoryError,
} from "./types";

const API_PROVENANCE = {
  kind: "api" as const,
  label: "Authenticated API response; transaction provenance is reported separately",
};

const EMPTY_PREVIEW_BUSINESS = { name: "Business", ownerName: "" };

function businessToday(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const part = (type: string) => parts.find((item) => item.type === type)?.value ?? "";
  return `${part("year")}-${part("month")}-${part("day")}`;
}

function shiftDate(date: string, days: number): string {
  const shifted = new Date(`${date}T00:00:00.000Z`);
  shifted.setUTCDate(shifted.getUTCDate() + days);
  return shifted.toISOString().slice(0, 10);
}

function periodDates(period: DashboardPeriod): { start: string; end: string } {
  const end = businessToday();
  if (period === "today") return { start: end, end };
  if (period === "7d") return { start: shiftDate(end, -6), end };
  return { start: `${end.slice(0, 7)}-01`, end };
}

async function loadDashboard(request: DashboardLoadRequest): Promise<DashboardLoadState> {
  try {
    const token = await getStoredAccessToken();
    if (!token) throw new Error("Authentication session not found. Please sign in again.");

    const user = request.user ?? await getCurrentUser(token);
    const linkedBusiness = user.businesses[0];
    if (!linkedBusiness?.business_id) {
      throw new Error("No business profile is linked to this account.");
    }

    const businessId = encodeURIComponent(linkedBusiness.business_id);
    const cached = readFreshDashboardCache(businessId, request.period);
    if (cached) return cached;
    const business: BusinessDetailsResponse = {
      business_id: linkedBusiness.business_id,
      business_name: linkedBusiness.business_name,
      business_type: linkedBusiness.business_type,
      gstin: linkedBusiness.gstin ?? null,
      sales_targets: linkedBusiness.sales_targets ?? {},
      role: linkedBusiness.role,
      is_active: true,
    };
    if (business.business_id !== linkedBusiness.business_id) {
      throw new Error("The linked business profile is unavailable or inactive.");
    }

    const dates = periodDates(request.period);
    const dateParams = `start_date=${encodeURIComponent(dates.start)}&end_date=${encodeURIComponent(dates.end)}`;
    const dataMode = __DEV__ ? "development" : "business";
    const [summary, invoiceResponse, productResponse, lowStockResponse, outstandingResponse] = await Promise.all([
      apiRequest<SalesSummaryResponse>(
        `/api/sales/businesses/${businessId}/summary?${dateParams}&data_mode=${dataMode}`,
        { method: "GET" },
        token
      ),
      apiRequest<SalesListResponse>(
        `/api/sales/businesses/${businessId}?page=1&page_size=20&${dateParams}&data_mode=${dataMode}`,
        { method: "GET" },
        token
      ),
      apiRequest<ProductListResponse>(
        `/api/products/businesses/${businessId}?page=1&page_size=1`,
        { method: "GET" },
        token
      ),
      apiRequest<LowStockResponse>(
        `/api/inventory/businesses/${businessId}/low-stock?page=1&page_size=20`,
        { method: "GET" },
        token
      ),
      apiRequest<OutstandingLedgerResponse>(
        `/api/sales/businesses/${businessId}/outstanding?${dateParams}&data_mode=${dataMode}`,
        { method: "GET" },
        token
      ),
    ]);

    const data = mapDashboardPresentation(
      user,
      business,
      summary,
      invoiceResponse,
      productResponse,
      lowStockResponse,
      request.period,
      outstandingResponse
    );
    const noInvoices = summary.total_invoices === 0
      && summary.cancelled_invoices === 0
      && invoiceResponse.total === 0;

    const result: DashboardLoadState = {
      status: noInvoices ? "empty" : "ready",
      provenance: API_PROVENANCE,
      data,
      connectivityStatus: "connected",
    };
    writeDashboardCache(businessId, request.period, result);
    return result;
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to load dashboard data.";
    throw new DashboardRepositoryError(
      message,
      error instanceof ApiConnectionError ? "disconnected" : "error"
    );
  }
}

export const dashboardApiRepository: DashboardRepository = {
  provenance: API_PROVENANCE,
  previewBusiness: EMPTY_PREVIEW_BUSINESS,
  load: loadDashboard,
};
