import {
  getAppHashDiagnostic,
  getOtpListenerMessageKey,
  getSmsMessageCompatibility,
  shouldFallbackToConsent,
} from "../otpListenerStatus";

describe("safe OTP listener diagnostics", () => {
  it("reports app hash state without returning the hash itself", () => {
    expect(getAppHashDiagnostic("AbC123xyZ+9")).toEqual({
      status: "generated",
      length: 11,
    });
    expect(getAppHashDiagnostic(null)).toEqual({ status: "unavailable", length: null });
    expect(getAppHashDiagnostic(null, true)).toEqual({ status: "error", length: null });
    expect(getAppHashDiagnostic("invalid-format")).toEqual({
      status: "invalid",
      length: 14,
    });
  });

  it("checks synthetic message compatibility without exposing its contents", () => {
    const appHash = "AbC123xyZ+9";
    expect(getSmsMessageCompatibility(`Your code is 123456\n${appHash}`, appHash)).toEqual({
      status: "compatible",
      appHashMatches: true,
      hasSixDigitCode: true,
      withinRetrieverLimit: true,
    });
    expect(getSmsMessageCompatibility(`Your code is 654321\n${appHash}`, "OtherHash+1").status)
      .toBe("incompatible");
    expect(getSmsMessageCompatibility("Code unavailable", appHash).hasSixDigitCode).toBe(false);
    expect(getSmsMessageCompatibility(null, appHash).status).toBe("not-observed");
  });

  it("falls back to User Consent only when production Retriever startup is unavailable", () => {
    expect(shouldFallbackToConsent("retriever", "unavailable")).toBe(true);
    expect(shouldFallbackToConsent("retriever", "timeout")).toBe(false);
    expect(shouldFallbackToConsent("consent", "unavailable")).toBe(false);
    expect(shouldFallbackToConsent("retriever", "unavailable", true)).toBe(false);
  });

  it("maps listener waiting, consent, timeout, failure, and manual-entry states", () => {
    expect(getOtpListenerMessageKey("listening", "retriever", false)).toBe("listening");
    expect(getOtpListenerMessageKey("listening", "consent", false)).toBe("consentRequired");
    expect(getOtpListenerMessageKey("timeout", "retriever", false)).toBe("timeout");
    expect(getOtpListenerMessageKey("denied", "consent", false)).toBe("denied");
    expect(getOtpListenerMessageKey("unavailable", "retriever", false)).toBe("unavailable");
    expect(getOtpListenerMessageKey("received", "retriever", true)).toBeNull();
    expect(getOtpListenerMessageKey("received", "retriever", false)).toBe("manualEntry");
  });
});
