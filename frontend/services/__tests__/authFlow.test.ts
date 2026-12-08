import type { AuthFlowState } from "../authFlow";
import {
  clearAuthFlow,
  formatOtpCountdown,
  resendSecondsRemaining,
  setAuthFlow,
  updateAuthFlow,
} from "../authFlow";

const createFlow = (resendAfter: number): AuthFlowState => ({
  verificationId: "test-verification",
  destination: "+911234567890",
  countryCode: "+91",
  channel: "sms",
  purpose: "login",
  rememberMe: false,
  resendAfter,
  deliveryStatus: "provider_accepted",
  message: "Test-only flow.",
});

describe("OTP resend countdown", () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date("2026-12-07T00:00:00.000Z"));
    clearAuthFlow();
  });

  afterEach(() => {
    clearAuthFlow();
    jest.useRealTimers();
  });

  it("counts down from the backend-provided cooldown and formats 27 seconds", () => {
    const flow = setAuthFlow(createFlow(60));
    expect(resendSecondsRemaining(flow)).toBe(60);

    jest.advanceTimersByTime(33_000);

    expect(resendSecondsRemaining(flow)).toBe(27);
    expect(formatOtpCountdown(resendSecondsRemaining(flow))).toBe("00:27");
  });

  it("formats minute-long cooldowns and allows resend only at zero", () => {
    const flow = setAuthFlow(createFlow(60));
    expect(formatOtpCountdown(60)).toBe("01:00");

    jest.advanceTimersByTime(60_000);

    expect(resendSecondsRemaining(flow)).toBe(0);
    expect(formatOtpCountdown(0)).toBe("00:00");
  });

  it("uses a 27-second cooldown when that value comes from the backend", () => {
    const flow = setAuthFlow(createFlow(27));

    expect(resendSecondsRemaining(flow)).toBe(27);
    expect(formatOtpCountdown(resendSecondsRemaining(flow))).toBe("00:27");
  });

  it("starts a fresh deadline only when the flow is updated with a new response", () => {
    setAuthFlow(createFlow(60));
    jest.advanceTimersByTime(60_000);

    const updatedFlow = updateAuthFlow({
      verificationId: "next-verification",
      resendAfter: 60,
    });

    if (!updatedFlow) throw new Error("Expected an active OTP flow.");
    expect(resendSecondsRemaining(updatedFlow)).toBe(60);
  });
});
