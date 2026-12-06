import { buildInvoiceShareMessage, buildPublicInvoiceUrl, getCustomerInvoiceBaseUrl } from "../publicInvoiceLinks";

describe("public invoice links", () => {
  it("builds a token path on an approved HTTPS or local development origin", () => {
    expect(buildPublicInvoiceUrl("https://invoices.example.test", "/i/opaque-token")).toBe("https://invoices.example.test/i/opaque-token");
    expect(buildPublicInvoiceUrl("http://localhost:8081", "/i/opaque-token")).toBe("http://localhost:8081/i/opaque-token");
    expect(buildPublicInvoiceUrl("http://invoices.example.test", "/i/opaque-token")).toBeNull();
  });

  it("rejects missing base URLs and unsafe route paths", () => {
    expect(buildPublicInvoiceUrl(null, "/i/token")).toBeNull();
    expect(buildPublicInvoiceUrl("https://example.test", "/sales/123")).toBeNull();
    expect(buildPublicInvoiceUrl("https://user:secret@example.test", "/i/token")).toBeNull();
    expect(buildPublicInvoiceUrl("https://example.test?token=unsafe", "/i/token")).toBeNull();
  });

  it("prepares a manual share draft with amounts and the public invoice URL", () => {
    const draft = buildInvoiceShareMessage({ customerName: "Asha", storeName: "Synthetic Store", invoiceNumber: "INV-000124", invoiceDate: "19 Nov 2026", total: "₹599.00", received: "₹0.00", balance: "₹599.00", publicUrl: "https://example.test/i/opaque" });
    expect(draft).toContain("Hello Asha");
    expect(draft).toContain("INV-000124");
    expect(draft).toContain("Balance due: ₹599.00");
    expect(draft).toContain("View Invoice: https://example.test/i/opaque");
    expect(draft).toContain("— Team ARTHIQ");
  });

  it("prefers configured public host then browser origin", () => {
    expect(getCustomerInvoiceBaseUrl("http://localhost:8081")).toBe("http://localhost:8081");
  });
});
