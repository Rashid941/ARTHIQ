export interface OtpListenerState {
  prepareOtpListener: (channel: "sms" | "email") => Promise<string | null>;
  stopOtpListener: () => void;
  otpCode: string | null;
  otpListenerStatus: string;
}

export function useOtpListener(): OtpListenerState {
  return {
    prepareOtpListener: async () => null,
    stopOtpListener: () => undefined,
    otpCode: null,
    otpListenerStatus: "unavailable",
  };
}
