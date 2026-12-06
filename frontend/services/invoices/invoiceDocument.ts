export type InvoiceDocumentItem = {
  product_name: string;
  sku?: string | null;
  quantity: number;
  unit: string;
  unit_price: number;
  tax_rate: number;
  discount_amount: number;
  taxable_value: number;
  tax_amount: number;
  total_amount: number;
  gst_components?: {
    tax_type: string;
    cgst_rate: number;
    cgst_amount: number;
    sgst_rate: number;
    sgst_amount: number;
    igst_rate: number;
    igst_amount: number;
  } | null;
};

export type InvoiceDocumentData = {
  invoice_number: string;
  invoice_type?: string;
  invoice_issued_at?: string;
  created_at: string;
  business_snapshot?: Record<string, string | null> | null;
  customer_snapshot?: Record<string, string | null> | null;
  customer_name?: string | null;
  items: InvoiceDocumentItem[];
  subtotal: number;
  total_discount: number;
  taxable_value: number;
  tax_amount: number;
  total_amount: number;
  amount_paid: number;
  balance_due: number;
  payment_status: string;
  gst_breakdown_status: string;
  gst_component_totals?: { cgst_amount: number; sgst_amount: number; igst_amount: number } | null;
  is_test_data?: boolean;
};

const escapeHtml = (value: unknown): string => String(value ?? "")
  .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
  .replace(/"/g, "&quot;").replace(/'/g, "&#039;");

export const formatInvoiceMoney = (value: number): string =>
  `₹${new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(Number.isFinite(value) ? value : 0)}`;

export function buildWebInvoicePreviewHtml(invoiceHtml: string): string {
  const previewStyles = `<style>
    body{min-height:100vh;background:#f2f3f8;padding:20px}
    .arthiq-preview-toolbar{max-width:210mm;margin:0 auto 14px;display:flex;align-items:center;justify-content:space-between;gap:12px;color:#182039;font:14px Arial,Helvetica,sans-serif}
    .arthiq-preview-toolbar button{border:0;border-radius:8px;background:#3423d3;color:#fff;padding:11px 16px;font-weight:700;cursor:pointer}
    .arthiq-invoice-sheet{max-width:210mm;margin:0 auto;padding:14mm;background:#fff;box-shadow:0 8px 28px rgba(24,32,57,.12)}
    @media print{body{min-height:0;background:#fff;padding:0}.arthiq-preview-toolbar{display:none}.arthiq-invoice-sheet{max-width:none;margin:0;padding:0;box-shadow:none}}
  </style>`;
  const toolbar = `<div class="arthiq-preview-toolbar"><span>Invoice preview · Print or save a PDF copy</span><button type="button" onclick="window.print()">Print / Save as PDF</button></div><main class="arthiq-invoice-sheet">`;

  return invoiceHtml
    .replace(/<\/head>/i, `${previewStyles}</head>`)
    .replace(/<body([^>]*)>/i, (_match, attributes: string) => `<body${attributes}>${toolbar}`)
    .replace(/<\/body>/i, "</main></body>");
}

export function parseInvoiceTimestamp(value: string): Date {
  const normalized = /(?:Z|[+-]\d{2}:?\d{2})$/i.test(value) ? value : `${value}Z`;
  return new Date(normalized);
}

const smallNumbers = ["Zero", "One", "Two", "Three", "Four", "Five", "Six", "Seven", "Eight", "Nine", "Ten", "Eleven", "Twelve", "Thirteen", "Fourteen", "Fifteen", "Sixteen", "Seventeen", "Eighteen", "Nineteen"];
const tens = ["", "", "Twenty", "Thirty", "Forty", "Fifty", "Sixty", "Seventy", "Eighty", "Ninety"];
function underThousand(value: number): string {
  if (value < 20) return smallNumbers[value];
  if (value < 100) return `${tens[Math.floor(value / 10)]}${value % 10 ? ` ${smallNumbers[value % 10]}` : ""}`;
  return `${smallNumbers[Math.floor(value / 100)]} Hundred${value % 100 ? ` ${underThousand(value % 100)}` : ""}`;
}
export function amountInWords(value: number): string {
  const paiseValue = Math.round((Number.isFinite(value) ? Math.max(0, value) : 0) * 100);
  const rupees = Math.floor(paiseValue / 100);
  const paise = paiseValue % 100;
  if (rupees > 999_999_999) return "Amount in words unavailable";
  const groups: Array<[number, string]> = [[10_000_000, "Crore"], [100_000, "Lakh"], [1_000, "Thousand"], [1, ""]];
  let remaining = rupees;
  const words: string[] = [];
  for (const [size, label] of groups) {
    const count = Math.floor(remaining / size);
    if (count) {
      words.push(`${underThousand(count)}${label ? ` ${label}` : ""}`);
      remaining %= size;
    }
  }
  return `${words.join(" ") || "Zero"} Rupees${paise ? ` and ${underThousand(paise)} Paise` : ""} Only`;
}

export function buildInvoiceHtml(invoice: InvoiceDocumentData, payments: Array<{ amount: number; payment_method: string; created_at: string }> = []): string {
  const business = invoice.business_snapshot ?? {};
  const customer = invoice.customer_snapshot ?? {};
  const issued = invoice.invoice_issued_at ?? invoice.created_at;
  const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(parseInvoiceTimestamp(issued));
  const time = new Intl.DateTimeFormat("en-IN", { timeStyle: "short", timeZone: "Asia/Kolkata" }).format(parseInvoiceTimestamp(issued));
  const image = (uri: unknown) => typeof uri === "string" && /^data:image\/(png|jpeg|webp);base64,[a-z0-9+/=]+$/i.test(uri) ? uri : "";
  const logo = image(business.logo_data_uri);
  const qr = image(business.upi_qr_data_uri);
  const status = invoice.payment_status === "paid" ? "PAID" : invoice.payment_status === "partially_paid" ? "PARTIALLY PAID" : "UNPAID";
  const items = invoice.items.map((item, index) => {
    const gst = item.gst_components;
    const taxLine = invoice.gst_breakdown_status === "complete" && gst
      ? gst.tax_type === "igst" ? `IGST ${gst.igst_rate}% · ${formatInvoiceMoney(gst.igst_amount)}`
        : gst.tax_type === "cgst_sgst" ? `CGST ${gst.cgst_rate}% ${formatInvoiceMoney(gst.cgst_amount)} · SGST ${gst.sgst_rate}% ${formatInvoiceMoney(gst.sgst_amount)}` : "Zero tax"
      : "GST component unavailable";
    return `<tr><td>${index + 1}</td><td><strong>${escapeHtml(item.product_name)}</strong>${item.sku ? `<small>SKU ${escapeHtml(item.sku)}</small>` : ""}<small>Taxable ${formatInvoiceMoney(item.taxable_value)} · GST ${item.tax_rate}% (${formatInvoiceMoney(item.tax_amount)})</small><small>${escapeHtml(taxLine)}</small></td><td>${escapeHtml(item.quantity)} ${escapeHtml(item.unit)}</td><td>${formatInvoiceMoney(item.unit_price)}</td><td>${formatInvoiceMoney(item.discount_amount)}</td><td>${formatInvoiceMoney(item.total_amount)}</td></tr>`;
  }).join("");
  const gstRows = invoice.gst_breakdown_status === "complete" && invoice.gst_component_totals
    ? `<div><span>CGST</span><b>${formatInvoiceMoney(invoice.gst_component_totals.cgst_amount)}</b></div><div><span>SGST</span><b>${formatInvoiceMoney(invoice.gst_component_totals.sgst_amount)}</b></div><div><span>IGST</span><b>${formatInvoiceMoney(invoice.gst_component_totals.igst_amount)}</b></div>`
    : `<div class="note">GST component split is unavailable for this invoice.</div>`;
  const paymentRows = payments.map((payment) => `<li>${formatInvoiceMoney(payment.amount)} · ${escapeHtml(payment.payment_method.replace(/_/g, " "))} · ${escapeHtml(new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(parseInvoiceTimestamp(payment.created_at)))}</li>`).join("");
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>
@page{size:A4;margin:10mm}*{box-sizing:border-box}body{font:11px Arial,Helvetica,sans-serif;color:#182039;margin:0}header{display:flex;justify-content:space-between;align-items:flex-start;border-bottom:1px solid #d7dbea;padding-bottom:12px}.brand{display:flex;gap:12px;align-items:center}.logo{width:54px;height:54px;object-fit:contain}.brand h1{font-size:26px;letter-spacing:1.5px;margin:0 0 5px;color:#2723c9}.muted{color:#65708a;line-height:1.4}.doc{text-align:right}.doc strong{font-size:15px;letter-spacing:.5px}.doc small{display:block;color:#65708a;margin-top:5px}.seller{padding:11px 0;border-bottom:1px solid #d7dbea}.seller strong{font-size:15px}.seller p{margin:4px 0 0;color:#65708a;line-height:1.4}.meta{display:grid;grid-template-columns:1fr 1fr;gap:16px;padding:12px 0;border-bottom:1px solid #d7dbea}.meta span,.customer .label{display:block;color:#65708a;text-transform:uppercase;font-size:10px;letter-spacing:.7px;margin-bottom:4px}.meta b{font-size:13px}.customer{padding:12px 0;border-bottom:1px solid #d7dbea}.customer b{font-size:13px}.customer p{margin:4px 0 0;color:#65708a;line-height:1.4}table{border-collapse:collapse;width:100%;margin-top:12px}thead{display:table-header-group}th{background:#f0f2ff;color:#29305b;text-align:left;font-size:10px;text-transform:uppercase;letter-spacing:.5px;padding:8px 6px}td{border-bottom:1px solid #e3e6ef;padding:7px 6px;vertical-align:top}td:nth-child(3),td:nth-child(4),td:nth-child(5),td:nth-child(6),th:nth-child(n+3){text-align:right}td small{display:block;color:#66708a;margin-top:3px;font-size:9px}.summary{margin:12px 0 0 auto;width:48%;min-width:250px}.summary div{display:flex;justify-content:space-between;padding:4px 0}.summary .total{border-top:1px solid #cbd2e5;margin-top:5px;padding-top:8px;font-size:15px}.summary .balance{background:#eef0ff;border-radius:8px;padding:8px;margin-top:5px}.summary .balance b{color:${invoice.balance_due > 0 ? "#c84343" : "#08744c"}}.status{display:inline-block;border-radius:20px;padding:6px 12px;background:${invoice.payment_status === "paid" ? "#def5ea" : "#fff0db"};color:${invoice.payment_status === "paid" ? "#08744c" : "#965600"};font-weight:bold}.words{margin-top:8px;color:#65708a;font-size:9px}.payments{margin-top:12px;font-size:10px;color:#65708a}.bottom{display:grid;grid-template-columns:1fr 1fr;gap:20px;margin-top:16px;align-items:end;page-break-inside:avoid;break-inside:avoid}.pay{background:#eff1ff;border-radius:10px;padding:11px}.pay h2{color:#2923c9;font-size:16px;margin:0 0 5px}.pay img{display:block;width:110px;height:110px;object-fit:contain;background:white;padding:8px;border-radius:8px;margin:8px auto}.sign{text-align:right;min-height:78px;display:flex;flex-direction:column;justify-content:flex-end}.signature{max-width:130px;max-height:55px;object-fit:contain;margin-left:auto}.line{border-top:1px solid #8992aa;padding-top:7px;margin-top:7px}.footer{text-align:center;border-top:1px solid #d7dbea;margin-top:12px;padding-top:8px;color:#65708a;page-break-inside:avoid;break-inside:avoid}.note{color:#65708a;font-size:10px;padding:6px 0}.synthetic{background:#fff4da;color:#745000;border-radius:5px;padding:6px 9px;margin-top:8px;font-size:9px}
tr{page-break-inside:avoid;break-inside:avoid} .summary{page-break-inside:avoid;break-inside:avoid}
</style></head><body><header><div class="brand">${logo ? `<img class="logo" src="${logo}">` : ""}<div><h1>ARTHIQ</h1><div class="muted">Business, Made Intelligent.</div></div></div><div class="doc"><strong>INVOICE</strong><small>Original for recipient</small><p><span class="status">${status}</span></p></div></header><section class="seller"><strong>${escapeHtml(business.business_name ?? "Business profile snapshot unavailable")}</strong><p>${[business.address, business.phone, business.email, business.gstin ? `GSTIN ${business.gstin}` : null].filter(Boolean).map(escapeHtml).join(" · ") || "Business contact details not present in invoice snapshot"}</p></section><section class="meta"><div><span>Invoice number</span><b>${escapeHtml(invoice.invoice_number)}</b></div><div><span>Invoice date · time</span><b>${escapeHtml(date)} · ${escapeHtml(time)}</b></div></section><section class="customer"><span class="label">Bill to</span><b>${escapeHtml(customer.name ?? invoice.customer_name ?? "Walk-in customer")}</b><p>${[customer.phone, customer.address, customer.gstin ? `GSTIN ${customer.gstin}` : null].filter(Boolean).map(escapeHtml).join(" · ") || "Customer details not recorded"}</p></section><table><thead><tr><th>#</th><th>Item / tax details</th><th>Qty</th><th>Rate</th><th>Discount</th><th>Total</th></tr></thead><tbody>${items}</tbody></table><section class="summary"><div><span>Subtotal</span><b>${formatInvoiceMoney(invoice.subtotal)}</b></div><div><span>Discount</span><b>${formatInvoiceMoney(invoice.total_discount)}</b></div><div><span>Taxable amount</span><b>${formatInvoiceMoney(invoice.taxable_value)}</b></div><div><span>Total GST</span><b>${formatInvoiceMoney(invoice.tax_amount)}</b></div>${gstRows}<div class="total"><strong>Invoice total</strong><strong>${formatInvoiceMoney(invoice.total_amount)}</strong></div><div><span>Received</span><b>${formatInvoiceMoney(invoice.amount_paid)}</b></div><div class="balance"><strong>Balance due</strong><b>${formatInvoiceMoney(invoice.balance_due)}</b></div><p class="words">${escapeHtml(amountInWords(invoice.total_amount))}</p></section>${payments.length ? `<section class="payments"><b>Payment history</b><ul>${paymentRows}</ul></section>` : ""}${invoice.is_test_data ? `<div class="synthetic">Synthetic development invoice · Not a genuine customer transaction</div>` : ""}<section class="bottom">${qr ? `<div class="pay"><h2>SCAN &amp; PAY</h2><div class="muted">${escapeHtml(business.upi_payee_name ?? "")}${business.upi_id ? ` · ${escapeHtml(business.upi_id)}` : ""}</div><img src="${qr}"><div class="muted">Verify the store payee details before payment. Scanning does not confirm payment.</div></div>` : `<div class="pay"><h2>PAYMENT DETAILS</h2><div class="muted">${escapeHtml(business.payment_instructions ?? "No payment instructions configured for this business.")}</div>${business.upi_id ? `<p>${escapeHtml(business.upi_payee_name ?? "")} · ${escapeHtml(business.upi_id)}</p>` : ""}</div>`}<div class="sign">${image(business.signature_data_uri) ? `<img class="signature" src="${image(business.signature_data_uri)}">` : ""}<div class="line">${escapeHtml(business.authorized_signatory_name ?? "Authorized signatory")}</div></div></section><footer class="footer">Thank you for your business.</footer></body></html>`;
}
