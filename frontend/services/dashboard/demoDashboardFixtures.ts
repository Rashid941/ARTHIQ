import {
  DashboardDataProvenance,
  DashboardPeriod,
  DashboardPresentation,
  DashboardScenario,
  MetricValue,
  TrendPoint,
} from "./types";

export const SYNTHETIC_DASHBOARD_PROVENANCE: DashboardDataProvenance = {
  kind: "synthetic",
  label: "SAMPLE DEMO DATA.",
  generatedAt: "2026-11-17T12:00:00.000Z",
};

export const SYNTHETIC_DASHBOARD_BUSINESS = {
  name: "ARTHIQ Demo Clothing Store",
  gstinLabel: "27AABCU9603R1ZM",
  ownerName: "Rajesh",
};

const inr = (amount: number): MetricValue => ({ amount, currency: "INR" });

const periodData: Record<DashboardPeriod, {
  gross: number;
  paid: number;
  outstanding: number;
  gst: number;
  target: number;
  comparisonPercent: number;
  settledInvoiceCount: number;
  invoiceCounts: { paid: number; partiallyPaid: number; unpaid: number; cancelled: number };
  accountCount: number;
  pendingInvoiceCount: number;
  trend: TrendPoint[];
}> = {
  today: {
    gross: 84250,
    paid: 68500,
    outstanding: 15750,
    gst: 12638,
    target: 100000,
    comparisonPercent: 12.4,
    settledInvoiceCount: 42,
    invoiceCounts: { paid: 42, partiallyPaid: 8, unpaid: 4, cancelled: 1 },
    accountCount: 4,
    pendingInvoiceCount: 12,
    trend: [
      { label: "09:00", amount: 9200, invoiceCount: 5 },
      { label: "10:00", amount: 18400, invoiceCount: 9 },
      { label: "11:00", amount: 14200, invoiceCount: 7 },
      { label: "12:00", amount: 27600, invoiceCount: 12 },
      { label: "13:00", amount: 14850, invoiceCount: 6 },
    ],
  },
  "7d": {
    gross: 342800,
    paid: 298400,
    outstanding: 44400,
    gst: 51420,
    target: 500000,
    comparisonPercent: 8.2,
    settledInvoiceCount: 286,
    invoiceCounts: { paid: 286, partiallyPaid: 34, unpaid: 19, cancelled: 5 },
    accountCount: 16,
    pendingInvoiceCount: 53,
    trend: [
      { label: "2026-11-11", amount: 38200, invoiceCount: 18 },
      { label: "2026-11-12", amount: 52100, invoiceCount: 23 },
      { label: "2026-11-13", amount: 43700, invoiceCount: 20 },
      { label: "2026-11-14", amount: 61400, invoiceCount: 29 },
      { label: "2026-11-15", amount: 48600, invoiceCount: 22 },
      { label: "2026-11-16", amount: 55300, invoiceCount: 27 },
      { label: "2026-11-17", amount: 43500, invoiceCount: 19 },
    ],
  },
  mtd: {
    gross: 1285450,
    paid: 1096800,
    outstanding: 188650,
    gst: 192818,
    target: 2000000,
    comparisonPercent: 5.6,
    settledInvoiceCount: 1042,
    invoiceCounts: { paid: 1042, partiallyPaid: 118, unpaid: 67, cancelled: 20 },
    accountCount: 48,
    pendingInvoiceCount: 185,
    trend: [
      { label: "2026-11-01", amount: 164200, invoiceCount: 75 },
      { label: "2026-11-05", amount: 197500, invoiceCount: 88 },
      { label: "2026-11-09", amount: 182300, invoiceCount: 81 },
      { label: "2026-11-13", amount: 258700, invoiceCount: 112 },
      { label: "2026-11-17", amount: 482750, invoiceCount: 208 },
    ],
  },
};

function createInvoice(
  id: string,
  invoiceNumber: string,
  customerLabel: string,
  paymentMethodLabel: string,
  amount: number,
  paymentStatus: "paid" | "partially_paid" | "unpaid",
  detailLabel: string
) {
  return {
    id,
    invoiceNumber,
    customerLabel,
    paymentMethodLabel,
    createdAtLabel: "10:42 AM",
    detailLabel,
    amount,
    balanceDue: paymentStatus === "unpaid" ? amount : paymentStatus === "paid" ? 0 : undefined,
    invoiceStatus: "completed" as const,
    paymentStatus,
  };
}

function createBaseFixture(period: DashboardPeriod): DashboardPresentation {
  const values = periodData[period];
  const upiAmount = Math.round(values.paid * 0.674);
  const cashAmount = Math.round(values.paid * 0.216);
  return {
    provenance: SYNTHETIC_DASHBOARD_PROVENANCE,
    business: { ...SYNTHETIC_DASHBOARD_BUSINESS },
    period,
    sales: {
      gross: inr(values.gross),
      comparisonPercent: values.comparisonPercent,
      target: inr(values.target),
      settledInvoiceCount: values.settledInvoiceCount,
      invoiceCounts: { ...values.invoiceCounts },
      activeProductCount: 1280,
      trend: values.trend,
    },
    collection: {
      amount: inr(values.paid),
      realizationPercent: Number(((values.paid / values.gross) * 100).toFixed(1)),
      methods: [
        { method: "upi", amount: upiAmount, sharePercent: 67.4 },
        { method: "cash", amount: cashAmount, sharePercent: 21.6 },
        { method: "card", amount: values.paid - upiAmount - cashAmount, sharePercent: 11 },
      ],
    },
    outstanding: {
      amount: inr(values.outstanding),
      accountCount: values.accountCount,
      pendingInvoiceCount: values.pendingInvoiceCount,
    },
    tax: {
      total: inr(values.gst),
      central: inr(values.gst / 2),
      state: inr(values.gst / 2),
    },
    stock: {
      qualifyingCount: 3,
      items: [
        { id: "demo-stock-1", name: "Tata Salt 1kg", quantity: 4, minimumStock: 25, status: "low_stock", detailLabel: "Illustrative demo product" },
        { id: "demo-stock-2", name: "Fortune Kachi Ghani Mustard Oil 1L", quantity: 2, minimumStock: 18, status: "low_stock", detailLabel: "Illustrative demo product" },
        { id: "demo-stock-3", name: "Amul Pasteurized Butter 500g", quantity: 3, minimumStock: 15, status: "low_stock", detailLabel: "Illustrative demo product" },
      ],
    },
    invoices: [
      createInvoice("demo-invoice-1", "INV-2024-0892", "Counter 1", "UPI", 2450, "paid", "Completed · 4 mins ago"),
      createInvoice("demo-invoice-2", "INV-2024-0891", "Counter 2", "Cash", 890, "paid", "Completed · 18 mins ago"),
      createInvoice("demo-invoice-3", "INV-2024-0890", "Sharma Bros", "Khata", 5120, "unpaid", "Due in 7 days"),
    ],
    invoiceTotalCount: 3,
    operations: {
      terminalStatus: "unavailable",
      actions: [
        { id: "quick-sale", availability: "unavailable" },
        { id: "add-stock-in", availability: "unavailable" },
        { id: "process-return", availability: "unavailable" },
        { id: "price-check", availability: "unavailable" },
      ],
    },
  };
}

function clonePresentation(data: DashboardPresentation): DashboardPresentation {
  return {
    ...data,
    provenance: { ...data.provenance },
    business: { ...data.business },
    sales: {
      ...data.sales,
      gross: { ...data.sales.gross },
      comparisonPercent: data.sales.comparisonPercent,
      target: data.sales.target ? { ...data.sales.target } : undefined,
      invoiceCounts: { ...data.sales.invoiceCounts },
      trend: data.sales.trend.map((point) => ({ ...point })),
    },
    collection: {
      ...data.collection,
      amount: { ...data.collection.amount },
      methods: data.collection.methods?.map((method) => ({ ...method })),
    },
    outstanding: { ...data.outstanding, amount: { ...data.outstanding.amount } },
    tax: {
      ...data.tax,
      total: { ...data.tax.total },
      central: data.tax.central ? { ...data.tax.central } : undefined,
      state: data.tax.state ? { ...data.tax.state } : undefined,
    },
    stock: {
      ...data.stock,
      items: data.stock.items.map((item) => ({ ...item })),
    },
    invoices: data.invoices.map((invoice) => ({ ...invoice })),
    operations: {
      ...data.operations,
      actions: data.operations.actions.map((action) => ({ ...action })),
    },
  };
}

export function createDemoDashboardFixture(
  scenario: DashboardScenario,
  period: DashboardPeriod
): DashboardPresentation {
  const data = createBaseFixture(period);

  switch (scenario) {
    case "zero-sales":
      data.sales.gross = inr(0);
      data.sales.target = inr(period === "today" ? 100000 : period === "7d" ? 500000 : 2000000);
      data.sales.comparisonPercent = null;
      data.sales.settledInvoiceCount = 0;
      data.sales.invoiceCounts = { paid: 0, partiallyPaid: 0, unpaid: 0, cancelled: 1 };
      data.sales.trend = data.sales.trend.map((point) => ({ ...point, amount: 0, invoiceCount: 0 }));
      data.collection.amount = inr(0);
      data.collection.realizationPercent = 0;
      data.collection.methods = [];
      data.outstanding.amount = inr(0);
      data.outstanding.pendingInvoiceCount = 0;
      data.tax = { total: inr(0), central: inr(0), state: inr(0) };
      data.invoices = [{
        id: "demo-cancelled-invoice",
        invoiceNumber: "INV-DEMO-CANCELLED",
        customerLabel: "Illustrative cancelled invoice",
        createdAtLabel: "09:15 AM",
        amount: 1250,
        invoiceStatus: "cancelled",
        paymentStatus: "unpaid",
      }];
      return data;

    case "no-invoices":
      data.sales.gross = inr(0);
      data.sales.comparisonPercent = null;
      data.sales.settledInvoiceCount = 0;
      data.sales.invoiceCounts = { paid: 0, partiallyPaid: 0, unpaid: 0, cancelled: 0 };
      data.sales.trend = data.sales.trend.map((point) => ({ ...point, amount: 0, invoiceCount: 0 }));
      data.collection.amount = inr(0);
      data.collection.realizationPercent = 0;
      data.collection.methods = [];
      data.outstanding.amount = inr(0);
      data.outstanding.pendingInvoiceCount = 0;
      data.tax = { total: inr(0), central: inr(0), state: inr(0) };
      data.invoices = [];
      return data;

    case "high-outstanding":
      {
      const grossAmount = data.sales.gross.amount;
      const collectedAmount = Math.round(grossAmount * 0.457);
      const upiAmount = Math.round(collectedAmount * 0.598);
      const cashAmount = Math.round(collectedAmount * 0.274);
      data.collection.amount = inr(collectedAmount);
      data.collection.realizationPercent = 45.7;
      data.collection.methods = [
        { method: "upi", amount: upiAmount, sharePercent: 59.8 },
        { method: "cash", amount: cashAmount, sharePercent: 27.4 },
        { method: "card", amount: collectedAmount - upiAmount - cashAmount, sharePercent: 12.8 },
      ];
      data.outstanding = {
        amount: inr(grossAmount - collectedAmount),
        accountCount: 9,
        pendingInvoiceCount: periodData[period].invoiceCounts.partiallyPaid + periodData[period].invoiceCounts.unpaid,
      };
      }
      return data;

    case "low-stock":
      data.stock = {
        qualifyingCount: 5,
        items: [
          ...data.stock.items,
          { id: "demo-stock-4", name: "Illustrative Cotton Shirt", quantity: 0, minimumStock: 8, status: "out_of_stock", detailLabel: "Synthetic fixture item" },
          { id: "demo-stock-5", name: "Illustrative Denim Jeans", quantity: 1, minimumStock: 6, status: "low_stock", detailLabel: "Synthetic fixture item" },
        ],
      };
      return data;

    case "long-names":
      data.business.name = "ARTHIQ Demo Clothing Store — Long Business Name for Layout Validation";
      data.stock.items[0].name = "Illustrative Extra Long Product Name for Testing Truncation and Wrapping on Small Screens";
      data.invoices[0].customerLabel = "Illustrative Customer Name That Is Deliberately Much Longer Than Usual";
      return data;

    case "large-amounts":
      {
      const previousGross = data.sales.gross.amount;
      const largeGross = 987654321.75;
      let allocatedTrend = 0;
      data.sales.trend = data.sales.trend.map((point, index, points) => {
        const amount = index === points.length - 1
          ? largeGross - allocatedTrend
          : Math.round((point.amount / previousGross) * largeGross * 100) / 100;
        allocatedTrend += amount;
        return { ...point, amount };
      });
      data.sales.gross = inr(largeGross);
      data.sales.target = inr(1000000000);
      data.sales.comparisonPercent = 128.6;
      data.sales.settledInvoiceCount = 98765;
      data.sales.activeProductCount = 128000;
      data.collection.amount = inr(712345678.5);
      data.collection.realizationPercent = 72.1;
      data.collection.methods = [
        { method: "upi", amount: 400000000, sharePercent: 56.2 },
        { method: "cash", amount: 200000000, sharePercent: 28.1 },
        { method: "card", amount: 112345678.5, sharePercent: 15.7 },
      ];
      data.outstanding = { amount: inr(275308643.25), accountCount: 1204, pendingInvoiceCount: 2875 };
      data.tax.total = inr(123456789.12);
      data.tax.central = inr(61728394.56);
      data.tax.state = inr(61728394.56);
      }
      return data;

    case "mixed-payment-statuses":
      data.sales.invoiceCounts = { paid: 2, partiallyPaid: 1, unpaid: 1, cancelled: 1 };
      data.sales.settledInvoiceCount = 2;
      data.invoices = [
        createInvoice("demo-mixed-1", "INV-DEMO-PAID", "Counter 1", "UPI", 2400, "paid", "Illustrative paid invoice"),
        createInvoice("demo-mixed-2", "INV-DEMO-PARTIAL", "Counter 2", "Cash + UPI", 3200, "partially_paid", "Illustrative partial payment"),
        createInvoice("demo-mixed-3", "INV-DEMO-UNPAID", "Demo Customer", "Khata", 5100, "unpaid", "Illustrative unpaid invoice"),
        {
          id: "demo-mixed-4",
          invoiceNumber: "INV-DEMO-CANCELLED",
          customerLabel: "Demo Customer",
          createdAtLabel: "08:25 AM",
          amount: 1800,
          invoiceStatus: "cancelled",
          paymentStatus: "unpaid",
        },
      ];
      return data;

    case "populated":
    case "loading":
    case "error":
      return data;
  }
}

export function cloneDemoDashboardFixture(
  scenario: DashboardScenario,
  period: DashboardPeriod
): DashboardPresentation {
  return clonePresentation(createDemoDashboardFixture(scenario, period));
}
