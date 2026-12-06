import * as FileSystem from "expo-file-system/legacy";
import Share from "react-native-share";

import type { InvoiceReminderShareInput, InvoiceReminderShareResult } from "./whatsappReminderShare.types";

export async function shareInvoiceReminderImage(
  input: InvoiceReminderShareInput,
): Promise<InvoiceReminderShareResult> {
  if (!FileSystem.cacheDirectory) throw new Error("The app could not prepare a temporary invoice image.");

  const destination = `${FileSystem.cacheDirectory}${input.fileName}`;
  await FileSystem.writeAsStringAsync(destination, input.base64, {
    encoding: FileSystem.EncodingType.Base64,
  });

  await Share.shareSingle({
    social: Share.Social.WHATSAPP,
    whatsAppNumber: input.recipient,
    url: destination,
    type: "image/png",
    filename: input.fileName,
    message: input.message,
    title: input.title,
    useInternalStorage: true,
  } as Parameters<typeof Share.shareSingle>[0]);

  return { status: "shared" };
}
