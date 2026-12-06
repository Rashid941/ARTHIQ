import { amountInWords, buildInvoiceHtml, buildWebInvoicePreviewHtml, parseInvoiceTimestamp, type InvoiceDocumentData } from "../invoiceDocument";

const invoice: InvoiceDocumentData = {
  invoice_number: "KCL-000001",
  created_at: "2026-11-19T10:00:00Z",
  business_snapshot: { business_name: "Kajri & Sons", address: "Mumbai", upi_id: "store@upi" },
  customer_snapshot: { name: "Rashid <Ryan>", phone: "+919876543210" },
  items: [{ product_name: "Cotton Shirt", quantity: 2, unit: "pcs", unit_price: 500, tax_rate: 18, discount_amount: 0, taxable_value: 847.46, tax_amount: 152.54, total_amount: 1000, gst_components: { tax_type: "cgst_sgst", cgst_rate: 9, cgst_amount: 76.27, sgst_rate: 9, sgst_amount: 76.27, igst_rate: 0, igst_amount: 0 } }],
  subtotal: 1000, total_discount: 0, taxable_value: 847.46, tax_amount: 152.54, total_amount: 1000, amount_paid: 500, balance_due: 500,
  payment_status: "partially_paid", gst_breakdown_status: "complete", gst_component_totals: { cgst_amount: 76.27, sgst_amount: 76.27, igst_amount: 0 },
};

describe("invoice document rendering", () => {
  it("renders saved business/customer/payment/tax snapshots without mutating them", () => {
    const html = buildInvoiceHtml(invoice, [{ amount: 500, payment_method: "upi", created_at: "2026-11-19T10:10:00Z" }]);
    expect(html).toContain("Kajri &amp; Sons");
    expect(html).toContain("Rashid &lt;Ryan&gt;");
    expect(html).toContain("KCL-000001");
    expect(html).toContain("PARTIALLY PAID");
    expect(html).toContain("CGST 9%");
    expect(html).toContain("store@upi");
    expect(html).toContain("Payment history");
    expect(html).not.toContain("data:image");
  });

  it("keeps unsupported tax components unavailable rather than inventing zero splits", () => {
    const html = buildInvoiceHtml({ ...invoice, gst_breakdown_status: "unavailable", gst_component_totals: null });
    expect(html).toContain("GST component split is unavailable");
    expect(html).not.toContain("CGST</span>");
  });

  it("converts INR totals into Indian number words", () => {
    expect(amountInWords(1180)).toBe("One Thousand One Hundred Eighty Rupees Only");
    expect(amountInWords(1234.56)).toBe("One Thousand Two Hundred Thirty Four Rupees and Fifty Six Paise Only");
    expect(amountInWords(0)).toBe("Zero Rupees Only");
  });

  it("treats legacy naive API timestamps as UTC while preserving explicit offsets", () => {
    expect(parseInvoiceTimestamp("2026-11-18T06:30:00").toISOString()).toBe("2026-11-18T06:30:00.000Z");
    expect(parseInvoiceTimestamp("2026-11-18T12:00:00+05:30").toISOString()).toBe("2026-11-18T06:30:00.000Z");
  });

  it("keeps the printable document compact and configured for A4", () => {
    const html = buildInvoiceHtml(invoice);
    expect(html).toContain("@page{size:A4;margin:10mm}");
    expect(html).toContain(".footer{text-align:center");
  });

  it("wraps the saved invoice HTML in a web preview with print controls hidden on paper", () => {
    const preview = buildWebInvoicePreviewHtml("<!doctype html><html><head></head><body><article>Saved invoice</article></body></html>");
    expect(preview).toContain("Invoice preview · Print or save a PDF copy");
    expect(preview).toContain("window.print()");
    expect(preview).toContain("@media print{body");
    expect(preview).toContain("<article>Saved invoice</article></main></body>");
  });
});
