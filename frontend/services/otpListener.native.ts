import { useCallback, useEffect, useRef, useState } from "react";
import { Platform } from "react-native";
import { getAppHash, SmsMode, useSmsCode, type SmsStatus } from "react-native-otpkit";
import {
  getAppHashDiagnostic,
  getSmsMessageCompatibility,
  shouldFallbackToConsent,
  type OtpListenerMode,
  type OtpListenerRuntimeDiagnostic,
} from "./otpListenerStatus";

export interface OtpListenerState {
  prepareOtpListener: (channel: "sms" | "email") => Promise<string | null>;
  diagnoseOtpListener: () => Promise<OtpListenerRuntimeDiagnostic>;
  stopOtpListener: () => void;
  otpCode: string | null;
  otpListenerMode: OtpListenerMode;
  otpListenerStatus: SmsStatus;
  otpListenerFallbackUsed: boolean;
}

export function useOtpListener(): OtpListenerState {
  const [activeOtpMode, setActiveOtpMode] = useState<OtpListenerMode>(null);
  const [retrieverFallbackUsed, setRetrieverFallbackUsed] = useState(false);
  const [diagnosticRun, setDiagnosticRun] = useState(false);
  const retriever = useSmsCode({ mode: SmsMode.Retriever, length: 6, enabled: false });
  const consent = useSmsCode({ mode: SmsMode.Consent, length: 6, enabled: false });
  const startRetriever = retriever.start;
  const stopRetriever = retriever.stop;
  const startConsent = consent.start;
  const stopConsent = consent.stop;
  const availabilityAtMount = useRef<"available" | "unavailable">(
    retriever.status === "unavailable" ? "unavailable" : "available",
  );
  const retrieverStatusRef = useRef<SmsStatus>(retriever.status);
  const retrieverMessageRef = useRef<string | null>(retriever.message);
  retrieverStatusRef.current = retriever.status;
  retrieverMessageRef.current = retriever.message;

  const prepareOtpListener = useCallback(async (channel: "sms" | "email") => {
    stopRetriever();
    stopConsent();
    setActiveOtpMode(null);
    setRetrieverFallbackUsed(false);
    if (channel !== "sms" || Platform.OS !== "android") return null;

    let appHash: string | null = null;
    try {
      appHash = await getAppHash();
    } catch {
      appHash = null;
    }
    const appHashStatus = getAppHashDiagnostic(appHash).status;
    const mode: OtpListenerMode = appHashStatus === "generated" ? "retriever" : "consent";
    setActiveOtpMode(mode);
    if (mode === "retriever") startRetriever();
    else startConsent();

    await new Promise((resolve) => setTimeout(resolve, 250));
    return appHashStatus === "generated" ? appHash : null;
  }, [startConsent, startRetriever, stopConsent, stopRetriever]);

  const diagnoseOtpListener = useCallback(async (): Promise<OtpListenerRuntimeDiagnostic> => {
    stopRetriever();
    stopConsent();
    setActiveOtpMode(null);
    setRetrieverFallbackUsed(false);
    setDiagnosticRun(true);

    let appHash: string | null = null;
    let hashFailed = false;
    try {
      appHash = await getAppHash();
    } catch {
      hashFailed = true;
    }
    const appHashDiagnostic = getAppHashDiagnostic(appHash, hashFailed);
    let retrieverStartStatus: string = "not-started";
    let messageCompatibility = getSmsMessageCompatibility(null, null);

    if (Platform.OS === "android" && appHashDiagnostic.status === "generated") {
      setActiveOtpMode("retriever");
      try {
        startRetriever();
        await new Promise((resolve) => setTimeout(resolve, 700));
        retrieverStartStatus = retrieverStatusRef.current;
        messageCompatibility = getSmsMessageCompatibility(
          retrieverMessageRef.current,
          appHash,
        );
      } catch {
        retrieverStartStatus = "unavailable";
      } finally {
        stopRetriever();
        setActiveOtpMode(null);
        setDiagnosticRun(false);
      }
    } else {
      setDiagnosticRun(false);
    }

    return {
      availability: availabilityAtMount.current,
      appHash: appHashDiagnostic,
      retrieverStartStatus,
      messageCompatibility,
    };
  }, [startRetriever, stopConsent, stopRetriever]);

  useEffect(() => {
    if (!shouldFallbackToConsent(activeOtpMode, retriever.status, diagnosticRun)) return;
    stopRetriever();
    setRetrieverFallbackUsed(true);
    setActiveOtpMode("consent");
    startConsent();
  }, [activeOtpMode, diagnosticRun, retriever.status, startConsent, stopRetriever]);

  const stopOtpListener = useCallback(() => {
    stopRetriever();
    stopConsent();
    setActiveOtpMode(null);
    setRetrieverFallbackUsed(false);
    setDiagnosticRun(false);
  }, [stopConsent, stopRetriever]);

  const activeListener = activeOtpMode === "retriever" ? retriever : consent;
  return {
    prepareOtpListener,
    diagnoseOtpListener,
    stopOtpListener,
    otpCode: activeOtpMode ? activeListener.code : null,
    otpListenerMode: activeOtpMode,
    otpListenerStatus: activeOtpMode ? activeListener.status : "idle",
    otpListenerFallbackUsed: retrieverFallbackUsed,
  };
}
