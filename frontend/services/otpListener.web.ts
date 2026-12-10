import type { OtpListenerRuntimeDiagnostic } from "./otpListenerStatus";

export interface OtpListenerState {
  prepareOtpListener: (channel: "sms" | "email") => Promise<string | null>;
  diagnoseOtpListener: () => Promise<OtpListenerRuntimeDiagnostic>;
  stopOtpListener: () => void;
  otpCode: string | null;
  otpListenerMode: "retriever" | "consent" | null;
  otpListenerStatus: string;
  otpListenerFallbackUsed: boolean;
}

export function useOtpListener(): OtpListenerState {
  return {
    prepareOtpListener: async () => null,
    diagnoseOtpListener: async () => ({
      availability: "unavailable",
      appHash: { status: "unavailable", length: null },
      retrieverStartStatus: "not-supported",
      messageCompatibility: {
        status: "not-observed",
        appHashMatches: null,
        hasSixDigitCode: null,
        withinRetrieverLimit: null,
      },
    }),
    stopOtpListener: () => undefined,
    otpCode: null,
    otpListenerMode: null,
    otpListenerStatus: "unavailable",
    otpListenerFallbackUsed: false,
  };
}
