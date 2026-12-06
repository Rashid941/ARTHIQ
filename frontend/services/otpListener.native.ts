import { useCallback, useState } from "react";
import { Platform } from "react-native";
import { getAppHash, SmsMode, useSmsCode } from "react-native-otpkit";

export interface OtpListenerState {
  prepareOtpListener: (channel: "sms" | "email") => Promise<string | null>;
  stopOtpListener: () => void;
  otpCode: string | null;
  otpListenerStatus: string;
}

export function useOtpListener(): OtpListenerState {
  const [activeOtpMode, setActiveOtpMode] = useState<"retriever" | "consent" | null>(null);
  const retriever = useSmsCode({ mode: SmsMode.Retriever, length: 6, enabled: false });
  const consent = useSmsCode({ mode: SmsMode.Consent, length: 6, enabled: false });

  const prepareOtpListener = useCallback(async (channel: "sms" | "email") => {
    retriever.stop();
    consent.stop();
    setActiveOtpMode(null);
    if (channel !== "sms" || Platform.OS === "ios") return null;

    let appHash: string | null = null;
    if (Platform.OS === "android") {
      try {
        appHash = await getAppHash();
      } catch {
        appHash = null;
      }
    }
    const mode = appHash ? "retriever" : "consent";
    setActiveOtpMode(mode);
    if (mode === "retriever") retriever.start();
    else consent.start();

    await new Promise((resolve) => setTimeout(resolve, 250));
    return appHash;
  }, [consent, retriever]);

  const stopOtpListener = useCallback(() => {
    retriever.stop();
    consent.stop();
    setActiveOtpMode(null);
  }, [consent, retriever]);

  return {
    prepareOtpListener,
    stopOtpListener,
    otpCode: activeOtpMode === "retriever"
      ? retriever.code
      : activeOtpMode === "consent"
        ? consent.code
        : null,
    otpListenerStatus: activeOtpMode === "retriever"
      ? retriever.status
      : activeOtpMode === "consent"
        ? consent.status
        : "idle",
  };
}
