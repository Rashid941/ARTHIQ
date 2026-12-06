export interface InvoiceReminderShareInput {
  base64: string;
  fileName: string;
  message: string;
  recipient: string;
  title: string;
}

export type InvoiceReminderShareResult =
  | { status: "shared" }
  | { status: "cancelled" }
  | { status: "fallback"; file: File };
