import type { OtpChannel, OtpPurpose, OtpRequestResult, RegisterPayload } from "./auth";

export type AuthFlowState = {
  verificationId: string | null;
  destination: string;
  countryCode?: string;
  channel: OtpChannel;
  purpose: OtpPurpose;
  rememberMe: boolean;
  resendAfter: number;
  resendAvailableAt?: number;
  deliveryStatus: "provider_accepted" | "not_sent" | "request_accepted";
  message: string;
  signupDraft?: RegisterPayload;
};

let currentFlow: AuthFlowState | null = null;

export function getOtpFlowDeliveryStatus(
  purpose: OtpPurpose,
  deliveryStatus: OtpRequestResult["delivery_status"],
): AuthFlowState["deliveryStatus"] | null {
  if (purpose === "password_reset") return "request_accepted";
  return deliveryStatus ?? null;
}

export function setAuthFlow(flow: AuthFlowState): AuthFlowState {
  currentFlow = {
    ...flow,
    resendAvailableAt: flow.resendAvailableAt ?? Date.now() + Math.max(0, flow.resendAfter) * 1000,
  };
  return currentFlow;
}

export function getAuthFlow(): AuthFlowState | null {
  return currentFlow;
}

export function updateAuthFlow(update: Partial<AuthFlowState>): AuthFlowState | null {
  if (!currentFlow) return null;
  currentFlow = { ...currentFlow, ...update };
  if (update.resendAfter !== undefined && update.resendAvailableAt === undefined) {
    currentFlow.resendAvailableAt = Date.now() + Math.max(0, update.resendAfter) * 1000;
  }
  return currentFlow;
}

export function resendSecondsRemaining(flow: AuthFlowState, now = Date.now()): number {
  const availableAt = flow.resendAvailableAt ?? now + Math.max(0, flow.resendAfter) * 1000;
  return Math.max(0, Math.ceil((availableAt - now) / 1000));
}

export function formatOtpCountdown(seconds: number): string {
  const remaining = Math.max(0, Math.ceil(seconds));
  const minutes = Math.floor(remaining / 60);
  const wholeSeconds = remaining % 60;
  return `${String(minutes).padStart(2, "0")}:${String(wholeSeconds).padStart(2, "0")}`;
}

export function clearAuthFlow(): void {
  currentFlow = null;
}
