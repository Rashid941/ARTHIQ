import type { OtpChannel, OtpPurpose, RegisterPayload } from "./auth";

export type AuthFlowState = {
  verificationId: string | null;
  destination: string;
  countryCode?: string;
  channel: OtpChannel;
  purpose: OtpPurpose;
  rememberMe: boolean;
  resendAfter: number;
  deliveryStatus: "provider_accepted" | "not_sent";
  message: string;
  signupDraft?: RegisterPayload;
};

let currentFlow: AuthFlowState | null = null;

export function setAuthFlow(flow: AuthFlowState): void {
  currentFlow = flow;
}

export function getAuthFlow(): AuthFlowState | null {
  return currentFlow;
}

export function updateAuthFlow(update: Partial<AuthFlowState>): AuthFlowState | null {
  if (!currentFlow) return null;
  currentFlow = { ...currentFlow, ...update };
  return currentFlow;
}

export function clearAuthFlow(): void {
  currentFlow = null;
}
