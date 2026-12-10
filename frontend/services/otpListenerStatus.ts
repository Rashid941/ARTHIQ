export type OtpListenerMode = "retriever" | "consent" | null;

export type OtpListenerMessageKey =
  | "listening"
  | "consentRequired"
  | "timeout"
  | "denied"
  | "unavailable"
  | "manualEntry";

export type AppHashDiagnostic = {
  status: "generated" | "invalid" | "unavailable" | "error";
  length: number | null;
};

export type SmsMessageCompatibility = {
  status: "not-observed" | "unverified" | "compatible" | "incompatible";
  appHashMatches: boolean | null;
  hasSixDigitCode: boolean | null;
  withinRetrieverLimit: boolean | null;
};

export type OtpListenerRuntimeDiagnostic = {
  availability: "available" | "unavailable";
  appHash: AppHashDiagnostic;
  retrieverStartStatus: string;
  messageCompatibility: SmsMessageCompatibility;
};

export function getAppHashDiagnostic(value: unknown, failed = false): AppHashDiagnostic {
  if (failed) return { status: "error", length: null };
  if (value === null || value === undefined) return { status: "unavailable", length: null };
  if (typeof value !== "string" || !/^[A-Za-z0-9+/]{11}$/.test(value)) {
    return { status: "invalid", length: typeof value === "string" ? value.length : null };
  }
  return { status: "generated", length: value.length };
}

export function getSmsMessageCompatibility(
  message: string | null,
  appHash: string | null,
): SmsMessageCompatibility {
  if (!message) {
    return {
      status: "not-observed",
      appHashMatches: null,
      hasSixDigitCode: null,
      withinRetrieverLimit: null,
    };
  }

  const hasSixDigitCode = /(?:^|\D)\d{6}(?:\D|$)/.test(message);
  const withinRetrieverLimit = message.length <= 140;
  if (!appHash) {
    return {
      status: "unverified",
      appHashMatches: null,
      hasSixDigitCode,
      withinRetrieverLimit,
    };
  }

  const appHashMatches = message.trimEnd().endsWith(appHash);
  return {
    status: appHashMatches && hasSixDigitCode && withinRetrieverLimit
      ? "compatible"
      : "incompatible",
    appHashMatches,
    hasSixDigitCode,
    withinRetrieverLimit,
  };
}

export function shouldFallbackToConsent(
  mode: OtpListenerMode,
  status: string,
  diagnosticRun = false,
): boolean {
  return !diagnosticRun && mode === "retriever" && status === "unavailable";
}

export function getOtpListenerMessageKey(
  status: string,
  mode: OtpListenerMode,
  hasCode: boolean,
): OtpListenerMessageKey | null {
  if (status === "listening") return mode === "consent" ? "consentRequired" : "listening";
  if (status === "timeout") return "timeout";
  if (status === "denied") return "denied";
  if (status === "unavailable") return "unavailable";
  if (status === "received" && hasCode) return null;
  return "manualEntry";
}
