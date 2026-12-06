import React from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { AuthShell } from "../../components/auth/AuthShell";
import { AuthButton } from "../../components/auth/AuthPrimitives";
import { AppText } from "../../components/ui/AppText";
import { useTheme } from "../../contexts/ThemeContext";

export default function WelcomeAuthScreen() {
  const router = useRouter();
  const { colors } = useTheme();

  const openCredentials = (method: "email" | "mobile", flow: "login" | "signup") => {
    router.push({ pathname: "/(auth)/credentials", params: { method, flow } });
  };

  return (
    <AuthShell
      title="Welcome back."
      subtitle="Choose how you want to sign in to your business workspace."
    >
      <View style={[styles.secureBadge, { backgroundColor: colors.primarySoft }]}>
        <MaterialCommunityIcons name="shield-lock-outline" size={16} color={colors.primary} />
        <AppText variant="caption" color={colors.primary} style={styles.secureText}>Secure business access</AppText>
      </View>

      <View style={styles.methodList}>
        <AuthButton onPress={() => openCredentials("mobile", "login")} style={styles.methodButton}>
          <View style={styles.buttonContent}>
            <MaterialCommunityIcons name="cellphone" size={21} color={colors.textOnPrimary} />
            <AppText variant="title" color={colors.textOnPrimary}>Continue with mobile number</AppText>
          </View>
        </AuthButton>

        <AuthButton secondary onPress={() => openCredentials("email", "login")} style={styles.methodButton}>
          <View style={styles.buttonContent}>
            <MaterialCommunityIcons name="email-outline" size={21} color={colors.primary} />
            <AppText variant="title" color={colors.text}>Continue with email</AppText>
          </View>
        </AuthButton>
      </View>

      <View style={[styles.divider, { borderTopColor: colors.border }]} />

      <View style={styles.signupRow}>
        <AppText variant="body" color={colors.textSecondary}>New to ARTHIQ?</AppText>
        <Pressable onPress={() => openCredentials("email", "signup")} accessibilityRole="button" hitSlop={8}>
          <AppText variant="label" color={colors.primary}>Create account</AppText>
        </Pressable>
      </View>

      <AppText variant="caption" color={colors.muted} style={styles.methodHint}>
        Email sign-in uses your password. Mobile sign-in verifies a one-time code sent by the configured provider.
      </AppText>
    </AuthShell>
  );
}

const styles = StyleSheet.create({
  secureBadge: { minHeight: 34, paddingHorizontal: 11, borderRadius: 18, flexDirection: "row", alignItems: "center", alignSelf: "flex-start", gap: 7, marginBottom: 24 },
  secureText: { fontWeight: "700" },
  methodList: { gap: 13 },
  methodButton: { minHeight: 62 },
  buttonContent: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 12 },
  divider: { borderTopWidth: 1, marginTop: 28, marginBottom: 23 },
  signupRow: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 6 },
  methodHint: { textAlign: "center", lineHeight: 18, marginTop: 17, paddingHorizontal: 12 },
});
