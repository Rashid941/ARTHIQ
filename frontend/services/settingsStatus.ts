export type WhatsappIntegrationStatus =
  | "loading"
  | "not_connected"
  | "configured_not_verified"
  | "unavailable";

export function getWhatsappStatusLabel(status: WhatsappIntegrationStatus): string {
  if (status === "loading") return "Checking...";
  if (status === "configured_not_verified") return "Configured; delivery not verified";
  if (status === "not_connected") return "Not connected";
  return "Status unavailable";
}

export function getAppVersionLabel(
  nativeAppVersion: string | null | undefined,
  expoVersion: string | null | undefined,
): string {
  return nativeAppVersion?.trim() || expoVersion?.trim() || "Unknown";
}

export function getBuildVersionLabel(
  nativeBuildVersion: string | null | undefined,
): string {
  return nativeBuildVersion?.trim() || "Unknown";
}
