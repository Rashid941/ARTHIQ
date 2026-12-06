import type { InvoiceReminderShareInput, InvoiceReminderShareResult } from "./whatsappReminderShare.types";

export async function shareInvoiceReminderImage(
  input: InvoiceReminderShareInput,
): Promise<InvoiceReminderShareResult> {
  const bytes = Uint8Array.from(atob(input.base64), (char) => char.charCodeAt(0));
  const file = new File([bytes], input.fileName, { type: "image/png" });

  if (typeof navigator.share !== "function" || !navigator.canShare?.({ files: [file] })) {
    return { status: "fallback", file };
  }

  try {
    await navigator.share({ files: [file], text: input.message, title: input.title });
    return { status: "shared" };
  } catch (error) {
    if ((error as DOMException)?.name === "AbortError") return { status: "cancelled" };
    return { status: "fallback", file };
  }
}
