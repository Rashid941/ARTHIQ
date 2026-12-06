export type DashboardPeriod = "today" | "7d" | "mtd";

export type DashboardDataProvenance = {
  kind: "synthetic" | "api";
  label: string;
  generatedAt?: string;
  syntheticTestInvoiceCount?: number;
  provenanceUnverifiedInvoiceCount?: number;
};

export type DashboardConnectivityStatus =
  | "loading"
  | "connected"
  | "disconnected"
  | "error"
  | "not-applicable";

export class DashboardRepositoryError extends Error {
  connectivityStatus: "disconnected" | "error";

  constructor(message: string, connectivityStatus: "disconnected" | "error") {
    super(message);
    this.name = "DashboardRepositoryError";
    this.connectivityStatus = connectivityStatus;
  }
}

export type DashboardBusiness = {
  name: string;
  gstinLabel?: string;
  ownerName?: string;
};

export type MetricValue = {
  amount: number;
  currency: "INR";
};

export type TrendPoint = {
  label: string;
  amount: number;
  invoiceCount: number;
};

export type PaymentMethodShare = {
  method: "upi" | "cash" | "card" | "bank_transfer" | "other";
  amount: number;
  sharePercent: number;
};

export type PaymentInvoiceCounts = {
  paid: number;
  partiallyPaid: number;
  unpaid: number;
  cancelled: number;
};

export type DashboardInvoice = {
  id: string;
  invoiceNumber: string;
  customerLabel?: string;
  paymentMethodLabel?: string;
  createdAtLabel: string;
  detailLabel?: string;
  amount: number;
  balanceDue?: number;
  itemCount?: number;
  productNames?: string[];
  invoiceStatus: "completed" | "cancelled";
  paymentStatus: "paid" | "partially_paid" | "unpaid";
  isTestData?: boolean;
};

export type DashboardOutstandingCustomer = {
  customerId?: string | null;
  name: string;
  phone?: string | null;
  balanceDue: number;
  invoiceCount: number;
  isTestData: boolean;
  invoices: Array<{
    saleId: string;
    invoiceNumber: string;
    totalAmount: number;
    amountPaid: number;
    balanceDue: number;
    paymentStatus: "paid" | "partially_paid" | "unpaid";
    isTestData: boolean;
  }>;
};

export type DashboardStockItem = {
  id: string;
  name: string;
  quantity: number;
  minimumStock: number;
  status: "low_stock" | "out_of_stock";
  detailLabel?: string;
};

export type DashboardActionId =
  | "quick-sale"
  | "add-stock-in"
  | "process-return"
  | "price-check";

export type DashboardAction = {
  id: DashboardActionId;
  availability: "available" | "unavailable";
};

export type DashboardPresentation = {
  provenance: DashboardDataProvenance;
  business: DashboardBusiness;
  period: DashboardPeriod;
  sales: {
    gross: MetricValue;
    comparisonPercent: number | null;
    target?: MetricValue;
    settledInvoiceCount: number;
    invoiceCounts: PaymentInvoiceCounts;
    activeProductCount: number;
    trend: TrendPoint[];
  };
  collection: {
    amount: MetricValue;
    realizationPercent: number | null;
    methods?: PaymentMethodShare[];
    paymentMethodBreakdownStatus?: "complete" | "unavailable";
  };
  outstanding: {
    amount: MetricValue;
    accountCount?: number;
    pendingInvoiceCount: number;
    customers?: DashboardOutstandingCustomer[];
  };
  tax: {
    total: MetricValue;
    central?: MetricValue;
    state?: MetricValue;
    integrated?: MetricValue;
    breakdownStatus?: "complete" | "partial" | "unavailable" | "no_sales";
    breakdownCoverage?: {
      completedInvoiceCount: number;
      coveredInvoiceCount: number;
      unavailableInvoiceCount: number;
    };
  };
  stock: {
    qualifyingCount: number;
    items: DashboardStockItem[];
  };
  invoices: DashboardInvoice[];
  invoiceTotalCount: number;
  operations: {
    terminalStatus: "ready" | "unavailable";
    actions: DashboardAction[];
  };
};

export type DashboardScenario =
  | "populated"
  | "zero-sales"
  | "no-invoices"
  | "high-outstanding"
  | "low-stock"
  | "long-names"
  | "large-amounts"
  | "mixed-payment-statuses"
  | "loading"
  | "error";

export type DashboardLoadState =
  | { status: "loading"; provenance: DashboardDataProvenance; business: DashboardBusiness; connectivityStatus?: DashboardConnectivityStatus }
  | { status: "error"; provenance: DashboardDataProvenance; business: DashboardBusiness; message: string; connectivityStatus?: DashboardConnectivityStatus }
  | { status: "ready"; provenance: DashboardDataProvenance; data: DashboardPresentation; connectivityStatus?: DashboardConnectivityStatus; refreshing?: boolean }
  | { status: "empty"; provenance: DashboardDataProvenance; data: DashboardPresentation; connectivityStatus?: DashboardConnectivityStatus; refreshing?: boolean };

export type DashboardLoadRequest = {
  period: DashboardPeriod;
  scenario: DashboardScenario;
  user?: import("../auth").UserProfile | null;
};

export interface DashboardRepository {
  readonly provenance: DashboardDataProvenance;
  readonly previewBusiness: DashboardBusiness;
  load(request: DashboardLoadRequest): Promise<DashboardLoadState>;
}
