import { createWhatsAppReminderMessage, getDevelopmentWhatsAppTestRecipient, normalizeWhatsAppPhone } from "../whatsappReminder";
import type { DashboardInvoice } from "../types";

const unpaidInvoice: DashboardInvoice = {
  id: "sale-1",
  invoiceNumber: "INV-2024-0890",
  createdAtLabel: "10:42 AM",
  amount: 5120,
  balanceDue: 5120,
  invoiceStatus: "completed",
  paymentStatus: "unpaid",
};

describe("WhatsApp reminder preparation", () => {
  it("uses only the non-self development test recipient", () => {
    expect(getDevelopmentWhatsAppTestRecipient(true)).toBe("919987849699");
    expect(getDevelopmentWhatsAppTestRecipient(false)).toBeNull();
  });

  it("normalizes valid phone numbers and rejects incomplete data", () => {
    expect(normalizeWhatsAppPhone("+91 90823 85277")).toBe("919082385277");
    expect(normalizeWhatsAppPhone("9082385277")).toBeNull();
    expect(normalizeWhatsAppPhone("90823")).toBeNull();
    expect(normalizeWhatsAppPhone(undefined)).toBeNull();
  });

  it("prepares a caption using invoice number and actual outstanding amount", () => {
    const message = createWhatsAppReminderMessage(unpaidInvoice, "Test Store");
    expect(message).toContain("INV-2024-0890");
    expect(message).toContain("₹5,120.00");
  });

  it("refuses cancelled, paid and zero-balance invoices", () => {
    expect(createWhatsAppReminderMessage({ ...unpaidInvoice, invoiceStatus: "cancelled" }, "Test Store")).toBeNull();
    expect(createWhatsAppReminderMessage({ ...unpaidInvoice, paymentStatus: "paid", balanceDue: 0 }, "Test Store")).toBeNull();
    expect(createWhatsAppReminderMessage({ ...unpaidInvoice, balanceDue: 0 }, "Test Store")).toBeNull();
  });
});
