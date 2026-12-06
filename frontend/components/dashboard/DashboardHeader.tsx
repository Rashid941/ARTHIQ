import React from "react";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { useTheme } from "../../contexts/ThemeContext";
import type { DashboardBusiness } from "../../services/dashboard/types";
import { radius, spacing } from "../../theme/spacing";
import { AppText } from "../ui/AppText";

type DashboardHeaderProps = {
  business: DashboardBusiness;
};

export function DashboardHeader({ business }: DashboardHeaderProps) {
  const router = useRouter();
  const { colors, isDark, setTheme } = useTheme();

  return (
    <View style={[styles.container, { backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
      <View style={styles.identity}>
        <View style={[styles.storeIcon, { backgroundColor: colors.surfaceSecondary }]}>
          <MaterialCommunityIcons name="storefront-outline" size={20} color={colors.primary} />
        </View>
        <View style={styles.businessCopy}>
          <View style={styles.businessNameRow}>
            <AppText variant="title" numberOfLines={1} ellipsizeMode="tail" style={styles.businessName}>{business.name}</AppText>
            <MaterialCommunityIcons name="chevron-down" size={16} color={colors.muted} />
          </View>
          <AppText variant="caption" color={colors.muted} numberOfLines={1} style={styles.gstin}>
            GSTIN: {business.gstinLabel || "Not registered"}
          </AppText>
        </View>
      </View>

      <View style={styles.actions}>
        <View accessible accessibilityRole="image" accessibilityLabel="QR scanner unavailable" style={styles.actionButton}>
          <MaterialCommunityIcons name="qrcode-scan" size={22} color={colors.textSecondary} />
        </View>
        <View accessible accessibilityRole="image" accessibilityLabel="Notifications unavailable" style={styles.actionButton}>
          <MaterialCommunityIcons name="bell-outline" size={22} color={colors.textSecondary} />
          <View style={[styles.notificationDot, { backgroundColor: colors.primary, borderColor: colors.background }]} />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Switch to ${isDark ? "light" : "dark"} theme`}
          accessibilityHint="Changes the saved app theme preference."
          hitSlop={4}
          onPress={() => void setTheme(isDark ? "light" : "dark")}
          style={({ pressed }) => [styles.actionButton, pressed && styles.pressed]}
        >
          <MaterialCommunityIcons name={isDark ? "weather-night" : "weather-sunny"} size={20} color={colors.textSecondary} />
        </Pressable>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open Settings profile"
          hitSlop={4}
          onPress={() => router.push("/(tabs)/settings")}
          style={({ pressed }) => [styles.profileButton, { backgroundColor: colors.primary }, pressed && styles.pressed]}
        >
          <MaterialCommunityIcons name="account" size={18} color={colors.textOnPrimary} />
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { height: 64, flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.lg, borderBottomWidth: StyleSheet.hairlineWidth },
  identity: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: spacing.sm },
  storeIcon: { width: 36, height: 36, borderRadius: radius.md, alignItems: "center", justifyContent: "center" },
  businessCopy: { flex: 1, minWidth: 0, paddingRight: spacing.xs },
  businessNameRow: { flexDirection: "row", alignItems: "center", gap: spacing.xs, minWidth: 0 },
  businessName: { flexShrink: 1, fontSize: 16, lineHeight: 24, fontWeight: "600" },
  gstin: { fontSize: 11, lineHeight: 14 },
  actions: { flexDirection: "row", alignItems: "center", flexShrink: 0 },
  actionButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: radius.md, position: "relative" },
  notificationDot: { position: "absolute", top: 10, right: 10, width: 8, height: 8, borderRadius: radius.full, borderWidth: 2 },
  profileButton: { width: 32, height: 32, marginLeft: spacing.sm, borderRadius: radius.full, alignItems: "center", justifyContent: "center" },
  pressed: { opacity: 0.78 },
});
