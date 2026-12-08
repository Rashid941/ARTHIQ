import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  Keyboard,
  Modal,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useLocalSearchParams, useRouter } from "expo-router";
import { AuthShell } from "../../components/auth/AuthShell";
import { AuthButton, AuthCheckbox, AuthField, AuthLink } from "../../components/auth/AuthPrimitives";
import { AuthText } from "../../components/auth/AuthText";
import { useAuthTheme } from "../../components/auth/AuthTheme";
import { useAuth } from "../../contexts/AuthContext";
import { clearAuthFlow, setAuthFlow } from "../../services/authFlow";
import { OtpChannel, OtpPurpose, RegisterPayload, requestOtp } from "../../services/auth";
import { apiRequest } from "../../services/api";

type Country = { name: string; code: string; flag: string };
const COUNTRIES: Country[] = [
  { name: "India", code: "+91", flag: "🇮🇳" },
  { name: "United States", code: "+1", flag: "🇺🇸" },
  { name: "United Kingdom", code: "+44", flag: "🇬🇧" },
  { name: "United Arab Emirates", code: "+971", flag: "🇦🇪" },
  { name: "Canada", code: "+1", flag: "🇨🇦" },
  { name: "Australia", code: "+61", flag: "🇦🇺" },
];

function PhoneEntry({
  country,
  setCountry,
  phone,
  setPhone,
}: {
  country: Country;
  setCountry: (country: Country) => void;
  phone: string;
  setPhone: (value: string) => void;
}) {
  const { colors } = useAuthTheme();
  const [open, setOpen] = useState(false);
  return (
    <View style={styles.phoneField}>
      <AuthText variant="label" style={styles.formLabel}>MOBILE NUMBER</AuthText>
      <View style={styles.phoneRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Country code ${country.name} ${country.code}`}
          onPress={() => setOpen(true)}
          style={[styles.countryButton, { backgroundColor: colors.surface, borderColor: colors.borderStrong }]}
        >
          <AuthText variant="bodySmall" style={styles.countryText}>{country.flag} {country.code}</AuthText>
          <MaterialCommunityIcons name="chevron-down" size={18} color={colors.textSecondary} />
        </Pressable>
        <AuthField
          label="Mobile number"
          value={phone}
          onChangeText={(value) => setPhone(value.replace(/[^0-9]/g, "").slice(0, 14))}
          placeholder="Enter mobile number"
          keyboardType="phone-pad"
          textContentType="telephoneNumber"
          autoComplete="tel-national"
          hideLabel
          fieldStyle={styles.phoneInputField}
          containerStyle={styles.phoneInput}
        />
      </View>
      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.modalScrim} onPress={() => setOpen(false)}>
          <View style={[styles.countryModal, { backgroundColor: colors.surface }]}>
            <AuthText variant="title" style={styles.countryTitle}>Choose your country</AuthText>
            {COUNTRIES.map((item, index) => (
              <Pressable
                key={`${item.name}-${item.code}-${index}`}
                onPress={() => { setCountry(item); setOpen(false); }}
                style={[styles.countryOption, { borderTopColor: colors.border }]}
              >
                <AuthText variant="body" style={styles.countryOptionText}>{item.flag}  {item.name}</AuthText>
                <AuthText variant="label" color={colors.textSecondary}>{item.code}</AuthText>
              </Pressable>
            ))}
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

export default function CredentialsScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ method?: string; flow?: string; reset?: string }>();
  const method = params.method === "mobile" ? "mobile" : "email";
  const flow = params.flow === "signup" ? "signup" : "login";
  const isSignup = flow === "signup";
  const isMobileLogin = method === "mobile" && !isSignup;
  const isMethodLogin = !isSignup;
  const { colors } = useAuthTheme();
  const { login, prepareOtpListener, stopOtpListener } = useAuth();

  const [ownerName, setOwnerName] = useState("");
  const [businessName, setBusinessName] = useState("");
  const [businessType, setBusinessType] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [country, setCountry] = useState<Country>(COUNTRIES[0]);
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(false);
  const [consent, setConsent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [serverStatus, setServerStatus] = useState<"checking" | "connected" | "failed">("checking");
  const [serverError, setServerError] = useState("");

  const title = isSignup ? "Create your account." : isMobileLogin ? "Sign in with mobile." : "Sign in to ARTHIQ.";
  const subtitle = isSignup
    ? "Add your details. We’ll verify your mobile number before creating the workspace."
    : isMobileLogin
      ? "We’ll send a one-time code to your verified mobile number."
      : "Use the email and password linked to your business workspace.";

  const phoneE164 = useMemo(() => `${country.code}${phone.replace(/^0+/, "")}`, [country.code, phone]);

  const checkServer = useCallback(async () => {
    setServerStatus("checking");
    setServerError("");
    try {
      const health = await apiRequest<{ status?: string; database?: string }>("/api/health", { method: "GET" });
      if (health.status !== "running" || health.database !== "connected") {
        throw new Error("ARTHIQ is reachable, but its database is not ready. Try again in a moment.");
      }
      setServerStatus("connected");
    } catch (err) {
      setServerStatus("failed");
      setServerError(err instanceof Error ? err.message : "Cannot connect to ARTHIQ server.");
    }
  }, []);

  useEffect(() => { void checkServer(); }, [checkServer, method, flow]);

  const validatePhone = () => {
    if (!/^[0-9]{6,14}$/.test(phone.replace(/^0+/, "")) || !/^\+[1-9][0-9]{7,14}$/.test(phoneE164)) {
      return "Enter a valid mobile number and country code.";
    }
    return "";
  };

  const beginOtp = async (destination: string, channel: OtpChannel, purpose: OtpPurpose, signupDraft?: RegisterPayload, countryCode?: string) => {
    const appHash = await prepareOtpListener(channel);
    const requested = await requestOtp(destination, channel, purpose, appHash ?? undefined);
    if (requested.delivery_status !== "provider_accepted") {
      throw new Error("The verification provider did not accept this code request. Try again.");
    }
    setAuthFlow({
      verificationId: requested.verification_id,
      destination,
      ...(countryCode ? { countryCode } : {}),
      channel,
      purpose,
      rememberMe,
      resendAfter: requested.resend_after,
      deliveryStatus: requested.delivery_status,
      message: requested.message,
      ...(signupDraft ? { signupDraft } : {}),
    });
    router.push("/(auth)/verify");
  };

  const handleSubmit = async () => {
    Keyboard.dismiss();
    setError("");
    if (serverStatus !== "connected") {
      setError("Connect to the ARTHIQ server before continuing.");
      return;
    }

    if (isMobileLogin) {
      const phoneError = validatePhone();
      if (phoneError) { setError(phoneError); return; }
      try {
        setLoading(true);
        await beginOtp(phoneE164, "sms", "login", undefined, country.code);
      } catch (err) {
        stopOtpListener();
        setError(err instanceof Error ? err.message : "Unable to request a verification code.");
      } finally { setLoading(false); }
      return;
    }

    const normalizedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setError("Enter a valid email address.");
      return;
    }

    if (isSignup) {
      const phoneError = validatePhone();
      if (phoneError) { setError(phoneError); return; }
      if (ownerName.trim().length < 2 || businessName.trim().length < 2 || businessType.trim().length < 2) {
        setError("Complete your name, business name, and business type.");
        return;
      }
      if (password.length < 8 || password.length > 128) {
        setError("Password must contain 8 to 128 characters.");
        return;
      }
      if (password !== confirmPassword) {
        setError("The passwords do not match.");
        return;
      }
      if (!consent) {
        setError("Please consent to account creation and verification messages to continue.");
        return;
      }
      const signupDraft: RegisterPayload = {
        owner_name: ownerName.trim(),
        email: normalizedEmail,
        password,
        phone: phoneE164,
        business_name: businessName.trim(),
        business_type: businessType.trim(),
        account_consent: true,
      };
      try {
        setLoading(true);
        await beginOtp(phoneE164, "sms", "signup", signupDraft, country.code);
      } catch (err) {
        stopOtpListener();
        setError(err instanceof Error ? err.message : "Unable to request a verification code.");
      } finally { setLoading(false); }
      return;
    }

    if (password.length < 1) { setError("Enter your password."); return; }
    try {
      setLoading(true);
      await login(normalizedEmail, password, rememberMe);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to sign in.");
    } finally { setLoading(false); }
  };

  const handleForgotPassword = async () => {
    setError("");
    if (serverStatus !== "connected") {
      setError("Connect to the ARTHIQ server before requesting a reset code.");
      return;
    }
    const normalizedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setError("Enter your email address first so we can request a reset code.");
      return;
    }
    try {
      setLoading(true);
      await beginOtp(normalizedEmail, "email", "password_reset");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to request a password reset.");
    } finally { setLoading(false); }
  };

  const footer = (
    isMethodLogin ? (
      <View style={[styles.methodFooter, { borderTopColor: colors.border }]}>
        <AuthText variant="caption" color={colors.muted}>ARTHIQ © 2026.</AuthText>
        <AuthLink
          label={isMobileLogin ? "Use email instead" : "Use mobile instead"}
          onPress={() => {
            setError("");
            stopOtpListener();
            clearAuthFlow();
            router.replace({
              pathname: "/(auth)/credentials",
              params: { method: isMobileLogin ? "email" : "mobile", flow: "login" },
            });
          }}
        />
      </View>
    ) : (
      <View style={styles.footerRow}>
        <View style={styles.footerRight}>
          <AuthText variant="bodySmall" color={colors.textSecondary}>Already have an account?</AuthText>
          <AuthLink
            label="Sign in"
            onPress={() => {
              setError("");
              router.replace({ pathname: "/(auth)/credentials", params: { method: "email", flow: "login" } });
            }}
          />
        </View>
      </View>
    )
  );

  return (
    <AuthShell
      title={title}
      subtitle={subtitle}
      titleSize={isSignup ? "medium" : "large"}
      subtitleVariant={isSignup ? "bodySmall" : "body"}
      footer={footer}
      showCopyright={!isMethodLogin}
      footerAtBottom={isMethodLogin}
      backLabel="Back to welcome"
      onBack={() => { stopOtpListener(); clearAuthFlow(); router.replace("/(auth)/login"); }}
    >
      {serverStatus === "failed" ? (
        <View style={[styles.connectionBanner, { backgroundColor: colors.dangerSoft }]}>
          <MaterialCommunityIcons name="alert-circle-outline" size={19} color={colors.danger} />
          <View style={styles.connectionCopy}>
            <AuthText variant="label" color={colors.danger}>ARTHIQ server unavailable</AuthText>
            {serverError ? <AuthText variant="caption" color={colors.danger} style={styles.connectionError}>{serverError}</AuthText> : null}
          </View>
          <AuthLink label="Retry" onPress={() => void checkServer()} disabled={loading} />
        </View>
      ) : null}

      {params.reset === "success" ? (
        <View style={[styles.successBox, { backgroundColor: colors.successSoft }]}>
          <AuthText variant="body" color={colors.success}>Password updated. Sign in with your new password.</AuthText>
        </View>
      ) : null}

      {isSignup ? (
        <>
          <AuthField label="Full name" value={ownerName} onChangeText={setOwnerName} placeholder="Your full name" autoCapitalize="words" textContentType="name" />
          <AuthField label="Email address" value={email} onChangeText={setEmail} placeholder="you@business.com" keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="emailAddress" />
          <PhoneEntry country={country} setCountry={setCountry} phone={phone} setPhone={setPhone} />
          <AuthField label="Business name" value={businessName} onChangeText={setBusinessName} placeholder="Your shop or business name" autoCapitalize="words" />
          <AuthField label="Business type" value={businessType} onChangeText={setBusinessType} placeholder="Retail, grocery, electronics…" autoCapitalize="words" />
          <AuthField label="Password" value={password} onChangeText={setPassword} placeholder="At least 8 characters" secureTextEntry={!showPassword} autoCapitalize="none" textContentType="newPassword" autoComplete="new-password" endAdornment={(
            <Pressable accessibilityRole="button" accessibilityLabel={showPassword ? "Hide password" : "Show password"} onPress={() => setShowPassword((value) => !value)} hitSlop={10} style={styles.passwordToggle}>
              <MaterialCommunityIcons name={showPassword ? "eye-off-outline" : "eye-outline"} size={20} color={colors.textSecondary} />
            </Pressable>
          )} />
          <AuthField label="Confirm password" value={confirmPassword} onChangeText={setConfirmPassword} placeholder="Enter your password again" secureTextEntry={!showConfirmPassword} autoCapitalize="none" textContentType="newPassword" autoComplete="new-password" endAdornment={(
            <Pressable accessibilityRole="button" accessibilityLabel={showConfirmPassword ? "Hide confirmation" : "Show confirmation"} onPress={() => setShowConfirmPassword((value) => !value)} hitSlop={10} style={styles.passwordToggle}>
              <MaterialCommunityIcons name={showConfirmPassword ? "eye-off-outline" : "eye-outline"} size={20} color={colors.textSecondary} />
            </Pressable>
          )} />
          <AuthCheckbox
            checked={consent}
            onPress={() => setConsent((value) => !value)}
            label="I consent to creating this business account and receiving sign-in verification codes at the contact details above."
          />
          <AuthCheckbox checked={rememberMe} onPress={() => setRememberMe((value) => !value)} label="Remember me on this device" />
        </>
      ) : isMobileLogin ? (
        <PhoneEntry country={country} setCountry={setCountry} phone={phone} setPhone={setPhone} />
      ) : (
        <>
          <AuthField label="Email address" value={email} onChangeText={setEmail} placeholder="you@business.com" keyboardType="email-address" autoCapitalize="none" autoComplete="email" textContentType="emailAddress" returnKeyType="next" />
          <AuthField label="Password" value={password} onChangeText={setPassword} placeholder="Enter your password" secureTextEntry={!showPassword} autoCapitalize="none" autoComplete="current-password" textContentType="password" endAdornment={(
            <Pressable accessibilityRole="button" accessibilityLabel={showPassword ? "Hide password" : "Show password"} onPress={() => setShowPassword((value) => !value)} hitSlop={10} style={styles.passwordToggle}>
              <MaterialCommunityIcons name={showPassword ? "eye-off-outline" : "eye-outline"} size={20} color={colors.textSecondary} />
            </Pressable>
          )} />
          <View style={styles.loginControls}>
            <AuthCheckbox checked={rememberMe} onPress={() => setRememberMe((value) => !value)} label="Remember me" />
            <AuthLink label="Forgot password?" onPress={() => void handleForgotPassword()} disabled={loading || serverStatus !== "connected"} />
          </View>
        </>
      )}

      {!isSignup && isMobileLogin ? (
        <AuthCheckbox checked={rememberMe} onPress={() => setRememberMe((value) => !value)} label="Remember me on this device" />
      ) : null}

      {error ? (
        <View style={[styles.errorBox, { backgroundColor: colors.dangerSoft }]}>
          <AuthText variant="body" color={colors.danger}>{error}</AuthText>
        </View>
      ) : null}

      <AuthButton onPress={() => void handleSubmit()} loading={loading || serverStatus === "checking"} disabled={serverStatus !== "connected"} style={styles.submitButton}>
        <AuthText variant="body" color={colors.textOnPrimary} style={styles.buttonLabel}>
          {isSignup ? "Continue to verification" : isMobileLogin ? "Send sign-in code" : "Sign in"}
        </AuthText>
      </AuthButton>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  formLabel: { fontFamily: "Inter_600SemiBold", fontSize: 12, lineHeight: 18, letterSpacing: 0.6, fontWeight: "600", marginBottom: 8 },
  phoneField: { marginBottom: 16 },
  phoneRow: { flexDirection: "row", alignItems: "center", gap: 8 },
  countryButton: { height: 48, borderWidth: 1, borderRadius: 12, paddingHorizontal: 11, flexDirection: "row", alignItems: "center", gap: 4 },
  countryText: { fontFamily: "Inter_600SemiBold", fontSize: 14, lineHeight: 21, fontWeight: "600" },
  phoneInputField: { flex: 1, minWidth: 0, marginBottom: 0 },
  phoneInput: { minHeight: 48 },
  modalScrim: { flex: 1, backgroundColor: "rgba(5, 10, 20, 0.55)", alignItems: "center", justifyContent: "center", padding: 22 },
  countryModal: { width: "100%", maxWidth: 420, borderRadius: 20, padding: 18, elevation: 16 },
  countryTitle: { marginBottom: 12 },
  countryOption: { minHeight: 50, borderTopWidth: StyleSheet.hairlineWidth, flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  countryOptionText: { flex: 1 },
  loginControls: { flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", marginTop: -5 },
  passwordToggle: { width: 38, height: 38, alignItems: "center", justifyContent: "center" },
  errorBox: { borderRadius: 12, paddingHorizontal: 14, paddingVertical: 12, marginTop: 8 },
  successBox: { borderRadius: 12, padding: 14, marginBottom: 16 },
  connectionBanner: { minHeight: 50, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 10, marginBottom: 18, flexDirection: "row", alignItems: "center", gap: 10 },
  connectionCopy: { flex: 1, gap: 4 },
  connectionError: { lineHeight: 17 },
  submitButton: { marginTop: 20 },
  buttonLabel: { fontFamily: "Inter_600SemiBold", fontWeight: "600", textAlign: "center" },
  footerRow: { flexDirection: "row", justifyContent: "center", alignItems: "center", gap: 10 },
  footerRight: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, flexWrap: "wrap" },
  methodFooter: {
    minHeight: 44,
    paddingTop: 14,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
});
