import React, { useEffect, useRef, useState } from "react";
import {
  Animated,
  Keyboard,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import type { OTPFieldProps, OTPStatus } from "react-native-otpkit";
import { useLocalSearchParams, useRouter } from "expo-router";
import { AuthShell } from "../../components/auth/AuthShell";
import { AuthButton, AuthField } from "../../components/auth/AuthPrimitives";
import { AuthText } from "../../components/auth/AuthText";
import { useAuthTheme } from "../../components/auth/AuthTheme";
import { useAuth } from "../../contexts/AuthContext";
import {
  clearAuthFlow,
  formatOtpCountdown,
  getAuthFlow,
  resendSecondsRemaining,
  setAuthFlow,
  updateAuthFlow,
  AuthFlowState,
} from "../../services/authFlow";
import { requestOtp, verifyOtp } from "../../services/auth";

function NativeOtpField(props: OTPFieldProps) {
  if (Platform.OS === "web") return null;
  const OTPField = (require("react-native-otpkit") as typeof import("react-native-otpkit")).OTPField;
  return <OTPField {...props} />;
}

type OtpPreviewState = "detecting" | "error" | "expired" | "verified";

const previewStateCopy: Record<OtpPreviewState, string> = {
  detecting: "Detecting verification code...",
  error: "Incorrect code. Please check and try again.",
  expired: "Verification code expired. Request a new code.",
  verified: "Verified preview only. Authentication is not completed.",
};

const previewFlow: AuthFlowState = {
  verificationId: null,
  destination: "",
  countryCode: "+91",
  channel: "sms",
  purpose: "login",
  rememberMe: false,
  resendAfter: 60,
  deliveryStatus: "not_sent",
  message: "Preview only — no code was sent or accepted.",
};

export default function VerifyScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ preview?: string }>();
  const previewOnly = __DEV__ && params.preview === "1";
  const { colors } = useAuthTheme();
  const {
    establishSession,
    register,
    prepareOtpListener,
    stopOtpListener,
    otpCode,
    otpListenerStatus,
  } = useAuth();
  const [flow, setFlow] = useState<AuthFlowState | null>(() => previewOnly
    ? {
      ...previewFlow,
      resendAvailableAt: Date.now() + previewFlow.resendAfter * 1000,
    }
    : getAuthFlow());
  const [code, setCode] = useState("");
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState("");
  const [clock, setClock] = useState(() => Date.now());
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [previewState, setPreviewState] = useState<OtpPreviewState | null>(() => previewOnly ? "detecting" : null);
  const [previewControlsExpanded, setPreviewControlsExpanded] = useState(false);
  const busy = useRef(false);
  const resendBusy = useRef(false);
  const lastAutoCode = useRef<string | null>(null);
  const rotation = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (flow || previewOnly) return;
    router.replace("/(auth)/credentials?method=email&flow=login");
  }, [flow, previewOnly, router]);

  const isReset = flow?.purpose === "password_reset";
  const detecting = flow?.channel === "sms" && otpListenerStatus === "listening";
  const detected = !previewOnly && flow?.channel === "sms" && otpListenerStatus === "received" && !!otpCode;
  const seconds = flow ? resendSecondsRemaining(flow, clock) : 0;
  const showSpinner = loading || (previewState ? previewState === "detecting" : detecting);
  const title = isReset ? "Reset your password." : flow?.channel === "sms" ? "Verify your mobile number." : "Verify your email address.";
  const maskedPhone = flow?.channel === "sms"
    ? previewOnly
      ? `${flow.countryCode ?? "+91"} ••••• ••••`
      : `${flow.countryCode ? `${flow.countryCode} ` : ""}••••• •${flow.destination.replace(/\D/g, "").slice(-4)}`
    : null;
  const description = previewOnly
    ? "Preview-only states. No code is sent or accepted."
    : flow?.channel === "email"
    ? `Enter the verification code sent to ${flow.destination}.`
    : `Enter the 6-digit code sent to ${maskedPhone ?? "your mobile number"}.`;

  useEffect(() => {
    if (!flow || seconds <= 0) return;
    const timer = setInterval(() => setClock(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [flow?.resendAvailableAt, seconds > 0]);

  useEffect(() => {
    if (!showSpinner) {
      rotation.stopAnimation();
      rotation.setValue(0);
      return;
    }
    const spin = Animated.loop(Animated.timing(rotation, {
      toValue: 1,
      duration: 950,
      useNativeDriver: Platform.OS !== "web",
    }));
    spin.start();
    return () => spin.stop();
  }, [showSpinner, rotation]);

  const finishAuthentication = async (tokens: Parameters<typeof establishSession>[0], rememberMe: boolean) => {
    stopOtpListener();
    await establishSession(tokens, rememberMe);
    clearAuthFlow();
  };

  const submitCode = async (candidate = code) => {
    if (previewOnly) return;
    const activeFlow = flow;
    const value = candidate.replace(/\D/g, "").slice(0, 6);
    if (!activeFlow || value.length !== 6 || busy.current) return;
    busy.current = true;
    Keyboard.dismiss();
    setError("");
    setLoading(true);
    try {
      if (activeFlow.purpose === "password_reset") {
        if (newPassword.length < 8 || newPassword.length > 128) {
          throw new Error("Choose a password with 8 to 128 characters.");
        }
        if (newPassword !== confirmPassword) throw new Error("The passwords do not match.");
      }
      if (!activeFlow.verificationId) {
        throw new Error("The provider has not accepted a code yet. Wait for the resend timer, then try again.");
      }

      const result = await verifyOtp({
        verificationId: activeFlow.verificationId,
        destination: activeFlow.destination,
        channel: activeFlow.channel,
        purpose: activeFlow.purpose,
        code: value,
        rememberMe: activeFlow.rememberMe,
        ...(activeFlow.purpose === "password_reset" ? { newPassword } : {}),
      });

      if (activeFlow.purpose === "signup") {
        if (!result.phone_verification_token || !activeFlow.signupDraft) {
          throw new Error("Mobile verification completed, but the account details are missing. Please start again.");
        }
        const registration = await register(
          activeFlow.signupDraft,
          result.phone_verification_token,
          activeFlow.rememberMe,
        );
        if (registration.token?.access_token) {
          stopOtpListener();
          clearAuthFlow();
          return;
        }
        if (registration.email_verification_required) {
          let verificationId = registration.email_verification_id ?? null;
          let message = registration.message;
          const resendAfter = registration.email_verification_resend_after ?? 60;
          const deliveryStatus: AuthFlowState["deliveryStatus"] = verificationId ? "provider_accepted" : "not_sent";
          const emailFlow: AuthFlowState = {
            verificationId,
            destination: activeFlow.signupDraft.email,
            channel: "email",
            purpose: "email_verification",
            rememberMe: activeFlow.rememberMe,
            resendAfter,
            deliveryStatus,
            message,
          };
          const nextEmailFlow = setAuthFlow(emailFlow);
          setFlow(nextEmailFlow);
          setClock(Date.now());
          setCode("");
          setError("");
          return;
        }
        throw new Error("Your mobile number was verified, but the server did not create a session. Please sign in.");
      }

      if (activeFlow.purpose === "password_reset") {
        stopOtpListener();
        clearAuthFlow();
        router.replace("/(auth)/credentials?method=email&flow=login&reset=success");
        return;
      }

      if (!result.access_token) throw new Error("Verification succeeded without a session response. Please sign in again.");
      await finishAuthentication(result as Parameters<typeof establishSession>[0], activeFlow.rememberMe);
    } catch (err) {
      const message = err instanceof Error ? err.message : "The verification code could not be accepted.";
      setError(message);
      lastAutoCode.current = null;
    } finally {
      setLoading(false);
      busy.current = false;
    }
  };

  useEffect(() => {
    if (previewOnly) return;
    if (!otpCode || otpCode.length !== 6 || flow?.channel !== "sms") return;
    setCode(otpCode);
    if (lastAutoCode.current === otpCode) return;
    lastAutoCode.current = otpCode;
    void submitCode(otpCode);
    // submitCode reads current form state and the current in-memory challenge.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [otpCode, flow?.channel, previewOnly]);

  const resend = async () => {
    if (previewOnly || resendBusy.current) return;
    if (!flow || seconds > 0 || loading || resending) return;
    resendBusy.current = true;
    try {
      setResending(true);
      setError("");
      const appHash = await prepareOtpListener(flow.channel);
      const requested = await requestOtp(flow.destination, flow.channel, flow.purpose, appHash ?? undefined);
      if (requested.delivery_status !== "provider_accepted") {
        throw new Error(requested.message || "The verification provider did not accept the request.");
      }
      const nextFlow = updateAuthFlow({
        verificationId: requested.verification_id,
        resendAfter: requested.resend_after,
        deliveryStatus: requested.delivery_status,
        message: requested.message,
      });
      if (!nextFlow) throw new Error("This verification session expired. Please start again.");
      setFlow(nextFlow);
      setCode("");
      lastAutoCode.current = null;
      setClock(Date.now());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to resend the verification code.");
      stopOtpListener();
    } finally {
      resendBusy.current = false;
      setResending(false);
    }
  };

  const changePhone = () => {
    const next = flow?.purpose === "signup" ? "signup" : "login";
    stopOtpListener();
    clearAuthFlow();
    router.replace({ pathname: "/(auth)/credentials", params: { method: next === "signup" ? "email" : "mobile", flow: next } });
  };

  const backToSignIn = () => {
    stopOtpListener();
    clearAuthFlow();
    router.replace("/(auth)/credentials?method=email&flow=login");
  };

  const footer = (
    <View style={styles.footerRow}>
      <Pressable
        accessibilityRole="button"
        onPress={() => void resend()}
        disabled={previewOnly || seconds > 0 || loading || resending}
        hitSlop={8}
      >
        <AuthText
          variant="label"
          color={previewOnly || seconds > 0 || loading || resending ? colors.muted : colors.primary}
        >
          {resending
            ? "Sending..."
            : seconds > 0
              ? `Resend code in ${formatOtpCountdown(seconds)}`
              : "Resend verification code"}
        </AuthText>
      </Pressable>
    </View>
  );

  if (!flow) return null;

  const previewError = previewState === "error" || previewState === "expired";
  const inputStatus: OTPStatus = loading ? "verifying" : error || previewError ? "error" : "idle";
  const statusText = loading
    ? "Verifying with ARTHIQ securely…"
    : previewState
        ? previewStateCopy[previewState]
        : detected
          ? "Code detected. Verifying securely…"
          : detecting
            ? "Detecting verification code..."
            : flow.channel === "sms" && (otpListenerStatus === "unavailable" || otpListenerStatus === "denied")
              ? "Automatic code detection is unavailable here. Enter the code below."
              : "Enter the code below to continue.";
  const statusColor = error || previewError
    ? colors.danger
    : previewState === "verified"
      ? colors.success
      : colors.textSecondary;

  return (
    <AuthShell
      title={title}
      subtitle={description}
      titleSize="medium"
      subtitleVariant="bodySmall"
      footer={footer}
      backLabel={flow.channel === "sms" ? "Change phone number" : "Back to sign in"}
      onBack={flow.channel === "sms" ? changePhone : backToSignIn}
      footerTagline
      compact={isReset}
    >
      <View style={[
        styles.statusRow,
        isReset && styles.compactStatusRow,
        { backgroundColor: colors.surfaceSecondary, borderColor: colors.border },
      ]}>
        {showSpinner ? (
          <Animated.View style={[
            styles.progressRing,
            { borderColor: colors.borderStrong, borderTopColor: colors.primary },
            { transform: [{ rotate: rotation.interpolate({ inputRange: [0, 1], outputRange: ["0deg", "360deg"] }) }] },
          ]} />
        ) : previewState && previewState !== "detecting" ? (
          <MaterialCommunityIcons
            name={previewState === "verified" ? "check-circle-outline" : previewState === "expired" ? "clock-alert-outline" : "alert-circle-outline"}
            size={24}
            color={statusColor}
            accessibilityElementsHidden
          />
        ) : (
          <View style={[styles.statusIcon, { backgroundColor: colors.primarySoft }]}>
            <AuthText variant="title" color={colors.primary}>{detected ? "✓" : "•"}</AuthText>
          </View>
        )}
        <AuthText variant="label" color={statusColor} style={styles.statusText}>{statusText}</AuthText>
      </View>

      <AuthText
        variant="label"
        style={StyleSheet.flatten([
          styles.codeLabel,
          isReset ? styles.compactCodeLabel : undefined,
        ]) ?? styles.codeLabel}
      >
        VERIFICATION CODE
      </AuthText>
      <View style={[styles.codeField, isReset && styles.compactCodeField]}>
        {previewOnly ? (
          <View style={styles.previewCodeRow} accessibilityLabel="Preview only; code entry disabled">
            {Array.from({ length: 6 }, (_, index) => (
              <View
                key={index}
                style={[
                  styles.previewCodeCell,
                  {
                    backgroundColor: colors.surface,
                    borderColor: previewError
                      ? colors.danger
                      : previewState === "verified"
                        ? colors.success
                        : colors.borderStrong,
                  },
                ]}
              />
            ))}
          </View>
        ) : Platform.OS !== "android" && Platform.OS !== "ios" ? (
          <TextInput
            value={code}
            onChangeText={(next) => {
              const numeric = next.replace(/\D/g, "").slice(0, 6);
              setCode(numeric);
              if (error) setError("");
              if (numeric.length === 6) void submitCode(numeric);
            }}
            accessibilityLabel="Six-digit verification code"
            keyboardType="number-pad"
            textContentType="oneTimeCode"
            autoComplete={flow.channel === "sms" ? "sms-otp" : "one-time-code"}
            maxLength={6}
            autoFocus
            style={[
              styles.webCodeInput,
              {
                color: colors.text,
                borderColor: error || previewError
                  ? colors.danger
                  : previewState === "verified"
                    ? colors.success
                    : colors.borderStrong,
                backgroundColor: colors.surface,
              },
            ]}
          />
        ) : (
          <NativeOtpField
            length={6}
            type="numeric"
            value={code}
            onChange={(next) => { setCode(next); if (error) setError(""); }}
            onComplete={(next) => { void submitCode(next); }}
            status={inputStatus}
            autoFocus={Platform.OS === "ios" || Platform.OS === "android"}
            clearOnError={false}
            variant="box"
            groups={[3, 3]}
            cellStyle={({ isActive }) => ({
              width: 43,
              height: 54,
              borderRadius: 12,
              borderWidth: 1.5,
              borderColor: error || previewError
                ? colors.danger
                : previewState === "verified"
                  ? colors.success
                  : isActive
                    ? colors.primary
                    : colors.borderStrong,
              backgroundColor: colors.surface,
            })}
            textStyle={{
              color: colors.text,
              fontFamily: "SpaceGrotesk_600SemiBold",
              fontSize: 20,
              lineHeight: 26,
              fontWeight: "600",
            }}
            textInputProps={{
              accessibilityLabel: "Six-digit verification code",
              keyboardType: "number-pad",
              textContentType: "oneTimeCode",
              autoComplete: flow.channel === "sms" ? "sms-otp" : "one-time-code",
            }}
          />
        )}
      </View>

      {previewOnly ? (
        <View style={[styles.previewPanel, { borderTopColor: colors.border }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Toggle development verification preview states"
            accessibilityState={{ expanded: previewControlsExpanded }}
            onPress={() => setPreviewControlsExpanded((expanded) => !expanded)}
            style={styles.previewToggle}
          >
            <AuthText variant="caption" color={colors.muted}>
              Development preview states
            </AuthText>
            <MaterialCommunityIcons
              name={previewControlsExpanded ? "chevron-up" : "chevron-down"}
              size={18}
              color={colors.muted}
            />
          </Pressable>
          {previewControlsExpanded ? (
            <View style={styles.previewExpanded}>
              <View style={styles.previewControls}>
                {(["detecting", "error", "expired", "verified"] as const).map((state) => {
                  const selected = previewState === state;
                  const tone = state === "verified"
                    ? colors.success
                    : state === "error" || state === "expired"
                      ? colors.danger
                      : colors.textSecondary;
                  const label = state === "verified" ? "Verified" : state === "detecting" ? "Detecting" : state === "expired" ? "Expired" : "Error";
                  return (
                    <Pressable
                      key={state}
                      accessibilityRole="button"
                      accessibilityLabel={`Preview ${state} verification state`}
                      accessibilityState={{ selected }}
                      onPress={() => {
                        setPreviewState(state);
                        setError("");
                      }}
                      style={[
                        styles.previewButton,
                        { backgroundColor: colors.surfaceSecondary, borderColor: selected ? tone : colors.border },
                      ]}
                    >
                      <AuthText variant="caption" color={tone} style={styles.previewButtonLabel}>
                        {label}
                      </AuthText>
                    </Pressable>
                  );
                })}
              </View>
              <AuthText variant="caption" color={colors.warning} style={styles.previewWarning}>
                Preview only — verification and sign-in are disabled.
              </AuthText>
            </View>
          ) : null}
        </View>
      ) : null}

      {isReset ? (
        <View style={[styles.passwordFields, styles.compactPasswordFields]}>
          <AuthField fieldStyle={styles.compactPasswordField} label="New password" value={newPassword} onChangeText={setNewPassword} placeholder="At least 8 characters" secureTextEntry={!showNewPassword} autoCapitalize="none" autoComplete="new-password" textContentType="newPassword" endAdornment={(
            <Pressable accessibilityRole="button" accessibilityLabel={showNewPassword ? "Hide password" : "Show password"} onPress={() => setShowNewPassword((value) => !value)} hitSlop={10} style={styles.passwordToggle}>
              <MaterialCommunityIcons name={showNewPassword ? "eye-off-outline" : "eye-outline"} size={20} color={colors.textSecondary} />
            </Pressable>
          )} />
          <AuthField fieldStyle={styles.compactPasswordField} label="Confirm new password" value={confirmPassword} onChangeText={setConfirmPassword} placeholder="Enter the new password again" secureTextEntry={!showConfirmPassword} autoCapitalize="none" autoComplete="new-password" textContentType="newPassword" endAdornment={(
            <Pressable accessibilityRole="button" accessibilityLabel={showConfirmPassword ? "Hide confirmation" : "Show confirmation"} onPress={() => setShowConfirmPassword((value) => !value)} hitSlop={10} style={styles.passwordToggle}>
              <MaterialCommunityIcons name={showConfirmPassword ? "eye-off-outline" : "eye-outline"} size={20} color={colors.textSecondary} />
            </Pressable>
          )} />
        </View>
      ) : null}

      {error ? (
        <View style={[styles.errorBox, { backgroundColor: colors.dangerSoft }]}>
          <AuthText variant="body" color={colors.danger}>{error}</AuthText>
        </View>
      ) : null}

      {!previewOnly && flow.deliveryStatus === "not_sent" && !error ? (
        <View style={[styles.errorBox, { backgroundColor: colors.warningSoft }]}>
          <AuthText variant="body" color={colors.warning}>{flow.message || "No code was sent. You can request another code when the timer ends."}</AuthText>
        </View>
      ) : null}

      <AuthButton
        onPress={() => void submitCode()}
        loading={loading}
        disabled={previewOnly || code.length !== 6}
        style={[styles.verifyButton, isReset && styles.compactVerifyButton, previewOnly && styles.disabledVerifyButton]}
      >
        <AuthText variant="body" color={colors.textOnPrimary} style={styles.buttonLabel}>
          {isReset ? "Verify and reset password" : "Verify code"}
        </AuthText>
      </AuthButton>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  statusRow: { flexDirection: "row", alignItems: "center", gap: 13, minHeight: 52, marginBottom: 20, borderWidth: 1, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 8 },
  compactStatusRow: { minHeight: 48, marginBottom: 12, paddingVertical: 6 },
  progressRing: { width: 40, height: 40, borderRadius: 20, borderWidth: 3.5 },
  statusIcon: { width: 40, height: 40, borderRadius: 20, alignItems: "center", justifyContent: "center" },
  statusText: { flex: 1 },
  codeLabel: { fontFamily: "Inter_600SemiBold", fontSize: 12, lineHeight: 18, letterSpacing: 0.6, fontWeight: "600", marginBottom: 11 },
  compactCodeLabel: { marginBottom: 8 },
  codeField: { alignItems: "center", marginBottom: 20, minHeight: 58 },
  compactCodeField: { marginBottom: 12 },
  previewCodeRow: { flexDirection: "row", justifyContent: "center", gap: 6 },
  previewCodeCell: { width: 34, height: 48, borderRadius: 9, borderWidth: 1.5 },
  previewPanel: { paddingTop: 12, borderTopWidth: StyleSheet.hairlineWidth, gap: 8 },
  previewToggle: { minHeight: 36, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 4 },
  previewExpanded: { gap: 8 },
  previewControls: { flexDirection: "row", justifyContent: "center", flexWrap: "wrap", gap: 6 },
  previewButton: { minHeight: 36, paddingHorizontal: 9, justifyContent: "center", borderWidth: 1, borderRadius: 9 },
  previewButtonLabel: { fontWeight: "500" },
  previewWarning: { textAlign: "center" },
  disabledVerifyButton: { opacity: 0.45 },
  webCodeInput: {
    width: 244,
    height: 54,
    borderRadius: 12,
    borderWidth: 1.5,
    fontFamily: "SpaceGrotesk_600SemiBold",
    fontSize: 20,
    lineHeight: 26,
    fontWeight: "600",
    textAlign: "center",
    letterSpacing: 12,
  },
  passwordFields: { marginTop: 10 },
  compactPasswordFields: { marginTop: 6 },
  compactPasswordField: { marginBottom: 8 },
  passwordToggle: { width: 38, height: 38, alignItems: "center", justifyContent: "center" },
  errorBox: { borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, marginTop: 8 },
  verifyButton: { marginTop: 12 },
  compactVerifyButton: { marginTop: 8 },
  buttonLabel: { fontFamily: "Inter_600SemiBold", fontWeight: "600", textAlign: "center" },
  footerRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 10 },
});
