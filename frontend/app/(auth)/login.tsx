import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { AuthShell } from "../../components/auth/AuthShell";
import { AuthButton } from "../../components/auth/AuthPrimitives";
import { AuthText } from "../../components/auth/AuthText";
import { useAuth } from "../../contexts/AuthContext";
import { useLanguage } from "../../contexts/LanguageContext";
import { useAuthTheme } from "../../components/auth/AuthTheme";

const logoutNoticeCopy = {
  en: {
    "restoration-block-unconfirmed": "Signed out on this device, but automatic session restoration could not be blocked.",
    "server-revocation-unconfirmed": "Signed out on this device, but the server could not confirm refresh-session revocation.",
    "credential-cleanup-unconfirmed": "Signed out, but local credential cleanup could not be confirmed.",
  },
  hinglish: {
    "restoration-block-unconfirmed": "Is device se sign out ho gaya, lekin automatic session restoration rokne ki confirmation nahi mili.",
    "server-revocation-unconfirmed": "Is device se sign out ho gaya, lekin server refresh session revoke confirm nahi kar saka.",
    "credential-cleanup-unconfirmed": "Sign out ho gaya, lekin device par saved credentials clear hone ki confirmation nahi mili.",
  },
  hi: {
    "restoration-block-unconfirmed": "इस डिवाइस से साइन आउट हो गया, लेकिन automatic session restoration रोकने की पुष्टि नहीं हो सकी।",
    "server-revocation-unconfirmed": "इस डिवाइस से साइन आउट हो गया, लेकिन सर्वर refresh session रद्द होने की पुष्टि नहीं कर सका।",
    "credential-cleanup-unconfirmed": "साइन आउट हो गया, लेकिन डिवाइस पर सेव credentials हटने की पुष्टि नहीं हो सकी।",
  },
};

export default function WelcomeAuthScreen() {
  const router = useRouter();
  const { colors } = useAuthTheme();
  const { logoutNotice } = useAuth();
  const { language } = useLanguage();

  const openCredentials = (method: "email" | "mobile", flow: "login" | "signup") => {
    router.push({ pathname: "/(auth)/credentials", params: { method, flow } });
  };

  return (
    <AuthShell
      title="Welcome back."
      subtitle="Choose how you want to sign in to your business workspace."
      footerTagline
    >
      {logoutNotice ? (
        <View
          accessibilityRole="alert"
          style={[styles.logoutNotice, { backgroundColor: colors.dangerSoft }]}
        >
          <MaterialCommunityIcons name="alert-circle-outline" size={18} color={colors.danger} />
          <AuthText variant="caption" color={colors.danger} style={styles.logoutNoticeText}>
            {logoutNoticeCopy[language][logoutNotice]}
          </AuthText>
        </View>
      ) : null}

      <View style={styles.methodList}>
        <AuthButton onPress={() => openCredentials("mobile", "login")} style={styles.methodButton}>
          <View style={styles.buttonContent}>
            <MaterialCommunityIcons name="cellphone" size={21} color={colors.textOnPrimary} />
            <AuthText variant="body" color={colors.textOnPrimary} style={styles.buttonLabel}>Continue with mobile number</AuthText>
          </View>
        </AuthButton>

        <AuthButton secondary onPress={() => openCredentials("email", "login")} style={styles.methodButton}>
          <View style={styles.buttonContent}>
            <MaterialCommunityIcons name="email-outline" size={21} color={colors.primary} />
            <AuthText variant="body" color={colors.text} style={styles.buttonLabel}>Continue with email</AuthText>
          </View>
        </AuthButton>
      </View>

      <View style={[styles.securityInfo, { backgroundColor: colors.surfaceSecondary, borderColor: colors.border }]}>
        <MaterialCommunityIcons name="shield-check-outline" size={18} color={colors.primary} />
        <AuthText variant="label" color={colors.textSecondary} style={styles.securityCopy}>
          Protected by 256-bit workspace encryption &amp; verified device access.
        </AuthText>
      </View>

      <View style={styles.divider}>
        <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
        <AuthText variant="label" color={colors.muted}>OR</AuthText>
        <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
      </View>

      <View style={styles.signupRow}>
        <AuthText variant="bodySmall" color={colors.textSecondary}>New to ARTHIQ?</AuthText>
        <Pressable onPress={() => openCredentials("email", "signup")} accessibilityRole="button" hitSlop={8}>
          <AuthText variant="bodySmall" color={colors.primary} style={styles.linkText}>Create account</AuthText>
        </Pressable>
      </View>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  logoutNotice: { minHeight: 44, padding: 12, borderRadius: 10, flexDirection: "row", alignItems: "center", gap: 9, marginBottom: 16 },
  logoutNoticeText: { flex: 1, lineHeight: 18 },
  methodList: { gap: 13 },
  methodButton: { minHeight: 52 },
  buttonLabel: { fontFamily: "Inter_600SemiBold", fontWeight: "600", textAlign: "center" },
  buttonContent: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12 },
  securityInfo: { minHeight: 48, paddingHorizontal: 14, paddingVertical: 11, borderWidth: 1, borderRadius: 10, flexDirection: "row", alignItems: "center", gap: 10, marginTop: 18 },
  securityCopy: { flex: 1 },
  divider: { flexDirection: "row", alignItems: "center", gap: 14, marginTop: 22, marginBottom: 20 },
  dividerLine: { flex: 1, height: 1 },
  signupRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  linkText: { fontFamily: "Inter_600SemiBold", fontWeight: "600" },
});
