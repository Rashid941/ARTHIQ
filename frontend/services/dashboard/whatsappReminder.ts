import { formatDashboardAmount } from "./formatDashboardAmount";

type ReminderInvoice = {
  invoiceNumber: string;
  balanceDue?: number;
  invoiceStatus: "completed" | "cancelled";
  paymentStatus: "paid" | "partially_paid" | "unpaid";
};
export { getDevelopmentWhatsAppTestRecipient } from "./developmentWhatsAppConfig";

export function normalizeWhatsAppPhone(phone: string | undefined): string | null {
  if (!phone) return null;
  const trimmed = phone.trim();
  const digits = trimmed.replace(/\D/g, "");
  const explicitlyInternational = trimmed.startsWith("+") || trimmed.startsWith("00");
  if (!/^\d{8,15}$/.test(digits) || (!explicitlyInternational && digits.length < 11)) return null;
  return trimmed.startsWith("00") ? digits.slice(2) : digits;
}

export function createWhatsAppReminderMessage(
  invoice: ReminderInvoice,
  businessName: string,
): string | null {
  const balanceDue = invoice.balanceDue;
  if (
    invoice.invoiceStatus !== "completed" ||
    invoice.paymentStatus === "paid" ||
    typeof balanceDue !== "number" ||
    !Number.isFinite(balanceDue) ||
    balanceDue <= 0
  ) {
    return null;
  }

  return `Hello, this is a payment reminder from ${businessName} for invoice ${invoice.invoiceNumber}. Outstanding balance: ${formatDashboardAmount({ amount: balanceDue, currency: "INR" })}. Please contact the store if you have already paid.`;
}
