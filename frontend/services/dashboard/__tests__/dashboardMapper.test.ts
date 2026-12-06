import { mapDashboardPresentation } from "../dashboardMapper";
import type { UserProfile } from "../../auth";
import type {
  BusinessDetailsResponse,
  LowStockResponse,
  ProductListResponse,
  SaleResponse,
  SalesListResponse,
  SalesSummaryResponse,
} from "../dashboardMapper";

const user: UserProfile = {
  user_id: "user-1",
  owner_name: "Asha",
  email: "asha@example.invalid",
  businesses: [],
};
const business: BusinessDetailsResponse = {
  business_id: "business-1",
  business_name: "Asha Stores",
  business_type: "Retail",
  gstin: null,
  sales_targets: { daily: 5000 },
  role: "owner",
  is_active: true,
};

function mapSummary(overrides: Partial<SalesSummaryResponse> = {}) {
  const summary: SalesSummaryResponse = {
    business_id: "business-1",
    total_invoices: 1,
    cancelled_invoices: 0,
    total_sales: 1000,
    total_gst: 100,
    total_paid: 700,
    total_outstanding: 300,
    paid_invoices: 0,
    partially_paid_invoices: 1,
    unpaid_invoices: 0,
    period_start: "2026-11-18",
    period_end: "2026-11-18",
    daily_sales: [],
    hourly_sales: [{ hour: "10:00", total_sales: 1000, invoice_count: 1 }],
    previous_period_sales: 800,
    sales_change_percent: 25,
    ...overrides,
  };
  const invoices: SalesListResponse = { total: 0, page: 1, page_size: 20, total_pages: 0, sales: [] };
  const products: ProductListResponse = { total: 9, page: 1, page_size: 1, total_pages: 9, products: [] };
  const lowStock: LowStockResponse = { total: 0, page: 1, page_size: 20, total_pages: 0, products: [] };
  return mapDashboardPresentation(user, business, summary, invoices, products, lowStock, "today");
}

describe("dashboard presentation mapper", () => {
  it("maps verified fields while leaving unsupported figures unset", () => {
    const data = mapSummary();
    expect(data.provenance.kind).toBe("api");
    expect(data.business).toMatchObject({ name: "Asha Stores", ownerName: "Asha" });
    expect(data.sales.gross.amount).toBe(1000);
    expect(data.sales.target?.amount).toBe(5000);
    expect(data.collection.amount.amount).toBe(700);
    expect(data.collection.realizationPercent).toBe(70);
    expect(data.collection.methods).toBeUndefined();
    expect(data.outstanding.pendingInvoiceCount).toBe(1);
    expect(data.outstanding.accountCount).toBeUndefined();
    expect(data.tax.central).toBeUndefined();
    expect(data.tax.state).toBeUndefined();
    expect(data.sales.trend[0]).toEqual({ label: "10:00", amount: 1000, invoiceCount: 1 });
  });

  it("keeps realization unavailable when gross sales are zero", () => {
    const data = mapSummary({ total_invoices: 0, total_sales: 0, total_paid: 0, total_gst: 0, total_outstanding: 0, hourly_sales: [] });
    expect(data.collection.realizationPercent).toBeNull();
  });

  it("maps complete line-reconciled GST components only when coverage is complete", () => {
    const complete = mapSummary({
      gst_breakdown_status: "complete",
      gst_breakdown_coverage: {
        completed_invoice_count: 2,
        covered_invoice_count: 2,
        unavailable_invoice_count: 0,
      },
      gst_component_totals: { cgst_amount: 45, sgst_amount: 45, igst_amount: 10 },
    });
    expect(complete.tax.central?.amount).toBe(45);
    expect(complete.tax.state?.amount).toBe(45);
    expect(complete.tax.integrated?.amount).toBe(10);
    expect(complete.tax.breakdownStatus).toBe("complete");

    const partial = mapSummary({
      gst_breakdown_status: "partial",
      gst_breakdown_coverage: {
        completed_invoice_count: 3,
        covered_invoice_count: 2,
        unavailable_invoice_count: 1,
      },
      gst_component_totals: null,
    });
    expect(partial.tax.central).toBeUndefined();
    expect(partial.tax.integrated).toBeUndefined();
    expect(partial.tax.breakdownCoverage?.unavailableInvoiceCount).toBe(1);
  });

  it("maps actual invoice totals, balances, payment method and item details", () => {
    const sale: SaleResponse = {
      id: "sale-1",
      business_id: "business-1",
      invoice_number: "INV-1001",
      customer_name: "Asha Retail",
      items: [{ product_name: "Cotton Shirt", quantity: 2 }],
      total_amount: 2400,
      balance_due: 600,
      payment_method: "upi",
      payment_status: "partially_paid",
      status: "completed",
      created_at: "2026-11-18T10:42:00Z",
      is_test_data: true,
    };
    const data = mapDashboardPresentation(
      user,
      business,
      {
        business_id: "business-1", total_invoices: 1, cancelled_invoices: 0,
        total_sales: 2400, total_gst: 240, total_paid: 1800, total_outstanding: 600,
        synthetic_test_invoice_count: 1, provenance_unverified_invoice_count: 0,
        paid_invoices: 0, partially_paid_invoices: 1, unpaid_invoices: 0,
        period_start: "2026-11-18", period_end: "2026-11-18", daily_sales: [], hourly_sales: [],
        previous_period_sales: null, sales_change_percent: null,
      },
      { total: 41, page: 1, page_size: 20, total_pages: 3, sales: [sale] },
      { total: 0, page: 1, page_size: 1, total_pages: 0, products: [] },
      { total: 0, page: 1, page_size: 20, total_pages: 0, products: [] },
      "today"
    );

    expect(data.invoiceTotalCount).toBe(41);
    expect(data.provenance.syntheticTestInvoiceCount).toBe(1);
    expect(data.invoices[0].isTestData).toBe(true);
    expect(data.invoices[0]).toMatchObject({
      invoiceNumber: "INV-1001",
      amount: 2400,
      balanceDue: 600,
      paymentMethodLabel: "UPI",
      itemCount: 1,
      productNames: ["Cotton Shirt"],
      paymentStatus: "partially_paid",
    });
  });
});
