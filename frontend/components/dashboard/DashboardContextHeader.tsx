import React from "react";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { ActivityIndicator, StyleSheet, View } from "react-native";
import { useTheme } from "../../contexts/ThemeContext";
import type { DashboardBusiness, DashboardConnectivityStatus } from "../../services/dashboard/types";
import { radius, spacing } from "../../theme/spacing";
import { AppText } from "../ui/AppText";
import { Card } from "../ui/Card";

type DashboardContextHeaderProps = {
  business: DashboardBusiness;
  greeting: string;
  businessPosition: string;
  demoMode: boolean;
  connectivityStatus: DashboardConnectivityStatus;
  connectivityLabel: string;
  children: React.ReactNode;
};

export function DashboardContextHeader({ business, greeting, businessPosition, demoMode, connectivityStatus, connectivityLabel, children }: DashboardContextHeaderProps) {
  const { colors } = useTheme();
  const statusColor = connectivityStatus === "connected"
    ? colors.success
    : connectivityStatus === "disconnected"
      ? colors.danger
      : connectivityStatus === "error"
        ? colors.warning
        : colors.muted;
  return (
    <View style={styles.container}>
      <View style={styles.statusRow}>
        <View style={[styles.statusBadge, { backgroundColor: colors.surfaceSecondary }]}>
          <View style={[styles.statusDot, { backgroundColor: colors.tertiary }]} />
          <AppText variant="caption" color={colors.textSecondary} style={styles.badgeText}>Business Overview</AppText>
        </View>
        <View accessibilityRole="text" accessibilityLabel={connectivityLabel} style={[styles.statusBadge, styles.connectivityBadge, { backgroundColor: colors.surfaceSecondary }]}>
          {demoMode ? (
            <MaterialCommunityIcons name="flask-outline" size={14} color={colors.primary} />
          ) : connectivityStatus === "loading" ? (
            <ActivityIndicator size="small" color={statusColor} />
          ) : (
            <MaterialCommunityIcons
              name={connectivityStatus === "connected" ? "cloud-check-outline" : connectivityStatus === "disconnected" ? "cloud-off-outline" : "alert-circle-outline"}
              size={14}
              color={statusColor}
            />
          )}
          <AppText variant="caption" color={demoMode ? colors.textSecondary : statusColor} style={styles.badgeText}>
            {demoMode ? "SAMPLE DEMO DATA" : connectivityLabel}
          </AppText>
        </View>
      </View>

      <Card elevated style={[styles.overviewCard, { borderColor: colors.surface }]}>
        <View style={styles.welcomeRow}>
          <View style={styles.welcomeCopy}>
            <AppText variant="headline" style={styles.greeting} numberOfLines={2}>
              {greeting}, {business.ownerName || "Owner"}
            </AppText>
            <AppText variant="bodySmall" color={colors.textSecondary} numberOfLines={1} style={styles.subtitle}>
              {businessPosition}
            </AppText>
          </View>
          <View style={[styles.insightIcon, { backgroundColor: colors.surfaceSecondary }]}>
            <MaterialCommunityIcons name="chart-timeline-variant-shimmer" size={22} color={colors.primary} />
          </View>
        </View>
        {children}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: spacing.md, paddingTop: spacing.md },
  statusRow: { minHeight: 24, flexDirection: "row", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", columnGap: spacing.sm, rowGap: spacing.xs },
  statusBadge: { minHeight: 24, flexDirection: "row", alignItems: "center", gap: 6, paddingHorizontal: 10, paddingVertical: spacing.xs, borderRadius: radius.full, flexShrink: 0 },
  connectivityBadge: { marginLeft: "auto" },
  statusDot: { width: 8, height: 8, borderRadius: radius.full },
  badgeText: { fontSize: 11, lineHeight: 14, fontWeight: "600", letterSpacing: 0.25 },
  overviewCard: { gap: spacing.lg, padding: spacing.lg, borderRadius: radius.lg },
  welcomeRow: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: spacing.md },
  welcomeCopy: { flex: 1, minWidth: 0 },
  greeting: { fontSize: 24, lineHeight: 32, fontWeight: "600", letterSpacing: -0.3 },
  subtitle: { fontSize: 14, lineHeight: 20 },
  insightIcon: { width: 40, height: 40, borderRadius: radius.full, alignItems: "center", justifyContent: "center", flexShrink: 0 },
});
