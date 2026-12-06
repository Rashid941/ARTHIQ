import type { UserProfile } from "../auth";
import {
  DashboardPeriod,
  DashboardPresentation,
  MetricValue,
  TrendPoint,
} from "./types";

export type BusinessDetailsResponse = {
  business_id: string;
  business_name: string;
  business_type: string;
  gstin: string | null;
  sales_targets?: { daily?: number | null; weekly?: number | null; monthly?: number | null };
  role: string;
  is_active?: boolean;
};

export type SalesSummaryResponse = {
  business_id: string;
  total_invoices: number;
  cancelled_invoices: number;
  total_sales: number;
  total_gst: number;
  synthetic_test_invoice_count?: number;
  provenance_unverified_invoice_count?: number;
  gst_breakdown_status?: "complete" | "partial" | "unavailable" | "no_sales";
  gst_breakdown_coverage?: {
    completed_invoice_count: number;
    covered_invoice_count: number;
    unavailable_invoice_count: number;
  };
  gst_component_totals?: {
    cgst_amount: number;
    sgst_amount: number;
    igst_amount: number;
  } | null;
  total_paid: number;
  total_outstanding: number;
  paid_invoices: number;
  partially_paid_invoices: number;
  unpaid_invoices: number;
  period_start: string | null;
  period_end: string | null;
  daily_sales: Array<{ date: string; total_sales: number; invoice_count: number }>;
  hourly_sales: Array<{ hour: string; total_sales: number; invoice_count: number }>;
  previous_period_sales: number | null;
  sales_change_percent: number | null;
  payment_method_breakdown_status?: "complete" | "unavailable";
  payment_method_breakdown?: Array<{
    method: "upi" | "cash" | "card" | "bank_transfer" | "other";
    amount: number;
    share_percent: number;
  }>;
};

export type SaleResponse = {
  id: string;
  business_id: string;
  invoice_number: string;
  customer_name: string | null;
  items: Array<{ product_name: string; quantity: number }>;
  total_amount: number;
  balance_due: number;
  payment_method: "cash" | "upi" | "card" | "bank_transfer" | "credit";
  payment_status: "paid" | "partially_paid" | "unpaid";
  status: "completed" | "cancelled";
  created_at: string;
  is_test_data?: boolean | null;
  test_run_id?: string | null;
};

export type OutstandingLedgerResponse = {
  business_id: string;
  outstanding_amount: number;
  customer_count: number;
  invoice_count: number;
  pending_invoice_count: number;
  customers: Array<{
    customer_id: string | null;
    name: string;
    phone: string | null;
    is_test_data: boolean;
    balance_due: number;
    invoice_count: number;
    invoices: Array<{
      sale_id: string;
      invoice_number: string;
      total_amount: number;
      amount_paid: number;
      balance_due: number;
      payment_status: "paid" | "partially_paid" | "unpaid";
      is_test_data: boolean;
    }>;
  }>;
};

export type SalesListResponse = {
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  sales: SaleResponse[];
};

export type ProductListResponse = {
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  products: unknown[];
};

export type LowStockResponse = {
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
  products: Array<{
    id: string;
    product_id: string;
    product_name: string;
    quantity: number;
    minimum_stock: number;
    stock_status: "low_stock" | "out_of_stock";
  }>;
};

const API_PROVENANCE = {
  kind: "api" as const,
  label: "Authenticated API response; record provenance is reported separately",
};

const inr = (amount: number): MetricValue => ({ amount, currency: "INR" });

function formatInvoiceTime(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Asia/Kolkata",
  }).format(date);
}

function mapTrend(summary: SalesSummaryResponse, period: DashboardPeriod): TrendPoint[] {
  if (period === "today" && summary.hourly_sales.length > 0) {
    return summary.hourly_sales.map((point) => ({
      label: point.hour,
      amount: point.total_sales,
      invoiceCount: point.invoice_count,
    }));
  }
  return summary.daily_sales.map((point) => ({
    label: point.date,
    amount: point.total_sales,
    invoiceCount: point.invoice_count,
  }));
}

function mapInvoice(sale: SaleResponse) {
  const methodLabels: Record<SaleResponse["payment_method"], string> = {
    cash: "Cash",
    upi: "UPI",
    bank_transfer: "Bank transfer",
    card: "Card",
    credit: "Credit",
  };
  const createdAtLabel = formatInvoiceTime(sale.created_at);
  return {
    id: sale.id,
    invoiceNumber: sale.invoice_number,
    customerLabel: sale.customer_name ?? undefined,
    paymentMethodLabel: methodLabels[sale.payment_method],
    createdAtLabel,
    detailLabel: `${createdAtLabel} · ${sale.items.length} ${sale.items.length === 1 ? "item" : "items"}`,
    amount: sale.total_amount,
    balanceDue: sale.balance_due,
    itemCount: sale.items.length,
    productNames: sale.items.map((item) => item.product_name).filter(Boolean),
    invoiceStatus: sale.status,
    paymentStatus: sale.payment_status,
    isTestData: sale.is_test_data === true,
  };
}

export function mapDashboardPresentation(
  user: UserProfile,
  business: BusinessDetailsResponse,
  summary: SalesSummaryResponse,
  invoiceResponse: SalesListResponse,
  productResponse: ProductListResponse,
  lowStockResponse: LowStockResponse,
  period: DashboardPeriod,
  outstandingResponse?: OutstandingLedgerResponse
): DashboardPresentation {
  const targetKey = period === "today" ? "daily" : period === "7d" ? "weekly" : "monthly";
  const targetValue = business.sales_targets?.[targetKey];
  const realizationPercent = summary.total_sales > 0
    ? (summary.total_paid / summary.total_sales) * 100
    : null;
  const reportedGstBreakdownStatus = summary.gst_breakdown_status ?? "unavailable";
  const gstBreakdownStatus = reportedGstBreakdownStatus === "complete" && !summary.gst_component_totals
    ? "unavailable"
    : reportedGstBreakdownStatus;
  const gstComponents = gstBreakdownStatus === "complete" || gstBreakdownStatus === "no_sales"
    ? summary.gst_component_totals
    : null;

  return {
    provenance: {
      ...API_PROVENANCE,
      syntheticTestInvoiceCount: summary.synthetic_test_invoice_count ?? 0,
      provenanceUnverifiedInvoiceCount: summary.provenance_unverified_invoice_count ?? summary.total_invoices,
    },
    business: {
      name: business.business_name,
      gstinLabel: business.gstin ?? undefined,
      ownerName: user.owner_name,
    },
    period,
    sales: {
      gross: inr(summary.total_sales),
      comparisonPercent: summary.sales_change_percent,
      ...(typeof targetValue === "number" && Number.isFinite(targetValue)
        ? { target: inr(targetValue) }
        : {}),
      settledInvoiceCount: summary.paid_invoices,
      invoiceCounts: {
        paid: summary.paid_invoices,
        partiallyPaid: summary.partially_paid_invoices,
        unpaid: summary.unpaid_invoices,
        cancelled: summary.cancelled_invoices,
      },
      activeProductCount: productResponse.total,
      trend: mapTrend(summary, period),
    },
    collection: {
      amount: inr(summary.total_paid),
      realizationPercent,
      paymentMethodBreakdownStatus: summary.payment_method_breakdown_status ?? "unavailable",
      ...(summary.payment_method_breakdown_status === "complete"
        ? { methods: (summary.payment_method_breakdown ?? []).map((method) => ({
            method: method.method,
            amount: method.amount,
            sharePercent: method.share_percent,
          })) }
        : {}),
    },
    outstanding: {
      amount: inr(summary.total_outstanding),
      pendingInvoiceCount: summary.partially_paid_invoices + summary.unpaid_invoices,
      ...(outstandingResponse ? {
        accountCount: outstandingResponse.customer_count,
        customers: outstandingResponse.customers.map((customer) => ({
          customerId: customer.customer_id,
          name: customer.name,
          phone: customer.phone,
          balanceDue: customer.balance_due,
          invoiceCount: customer.invoice_count,
          isTestData: customer.is_test_data,
          invoices: customer.invoices.map((invoice) => ({
            saleId: invoice.sale_id,
            invoiceNumber: invoice.invoice_number,
            totalAmount: invoice.total_amount,
            amountPaid: invoice.amount_paid,
            balanceDue: invoice.balance_due,
            paymentStatus: invoice.payment_status,
            isTestData: invoice.is_test_data,
          })),
        })),
      } : {}),
    },
    tax: {
      total: inr(summary.total_gst),
      breakdownStatus: gstBreakdownStatus,
      ...(summary.gst_breakdown_coverage
        ? {
            breakdownCoverage: {
              completedInvoiceCount: summary.gst_breakdown_coverage.completed_invoice_count,
              coveredInvoiceCount: summary.gst_breakdown_coverage.covered_invoice_count,
              unavailableInvoiceCount: summary.gst_breakdown_coverage.unavailable_invoice_count,
            },
          }
        : {}),
      ...(gstComponents
        ? {
            central: inr(gstComponents.cgst_amount),
            state: inr(gstComponents.sgst_amount),
            integrated: inr(gstComponents.igst_amount),
          }
        : {}),
    },
    stock: {
      qualifyingCount: lowStockResponse.total,
      items: lowStockResponse.products.map((product) => ({
        id: product.id,
        name: product.product_name,
        quantity: product.quantity,
        minimumStock: product.minimum_stock,
        status: product.stock_status,
      })),
    },
    invoices: invoiceResponse.sales.map(mapInvoice),
    invoiceTotalCount: invoiceResponse.total,
    operations: {
      terminalStatus: "unavailable",
      actions: [
        { id: "quick-sale", availability: "unavailable" },
        { id: "add-stock-in", availability: "available" },
        { id: "process-return", availability: "unavailable" },
        { id: "price-check", availability: "unavailable" },
      ],
    },
  };
}
