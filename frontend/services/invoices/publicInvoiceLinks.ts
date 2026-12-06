export type IssuedPublicInvoiceLink = {
  token: string;
  path: string;
  expires_at: string | null;
};

export function buildPublicInvoiceUrl(baseUrl: string | null | undefined, path: string): string | null {
  if (!baseUrl || !path.startsWith("/i/")) return null;
  try {
    const base = new URL(baseUrl);
    if (base.username || base.password || base.search || base.hash) return null;
    if (base.protocol !== "https:" && !(base.protocol === "http:" && ["localhost", "127.0.0.1"].includes(base.hostname))) return null;
    return new URL(path, base).toString();
  } catch {
    return null;
  }
}

export function getCustomerInvoiceBaseUrl(browserOrigin?: string): string | null {
  const configured = process.env.EXPO_PUBLIC_PUBLIC_INVOICE_BASE_URL?.trim();
  return configured || browserOrigin || null;
}

export function buildInvoiceShareMessage(input: {
  customerName: string;
  storeName: string;
  invoiceNumber: string;
  invoiceDate: string;
  total: string;
  received: string;
  balance: string;
  publicUrl: string;
}): string {
  return [
    `Hello ${input.customerName},`,
    `Thank you for your business with ${input.storeName}.`,
    `Invoice ${input.invoiceNumber} dated ${input.invoiceDate}.`,
    `Invoice amount: ${input.total}. Received: ${input.received}. Balance due: ${input.balance}.`,
    "You can view your complete invoice using the View Invoice link below.",
    `View Invoice: ${input.publicUrl}`,
    `Thank you for choosing ${input.storeName}.`,
    "— Team ARTHIQ",
  ].join("\n");
}
