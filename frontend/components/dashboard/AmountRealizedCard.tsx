import React from "react";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { StyleSheet, View } from "react-native";
import { useTheme } from "../../contexts/ThemeContext";
import type { DashboardPresentation } from "../../services/dashboard/types";
import { radius, spacing } from "../../theme/spacing";
import { AppText } from "../ui/AppText";
import { Card } from "../ui/Card";
import { formatDashboardAmount } from "../../services/dashboard/formatDashboardAmount";

type AmountRealizedCardProps = {
  collection: DashboardPresentation["collection"];
  invoiceCounts: DashboardPresentation["sales"]["invoiceCounts"];
  title: string;
  recordedPaidNote: string;
  unavailableLabel: string;
  realizationLabel: string;
  paidLabel: string;
  partialLabel: string;
  unpaidLabel: string;
  paymentMethodsUnavailableLabel: string;
};

export function AmountRealizedCard({
  collection,
  invoiceCounts,
  title,
  recordedPaidNote,
  unavailableLabel,
  realizationLabel,
  paidLabel,
  partialLabel,
  unpaidLabel,
  paymentMethodsUnavailableLabel,
}: AmountRealizedCardProps) {
  const { colors } = useTheme();
  const rawPercent = collection.realizationPercent;
  const hasValidPercent = typeof rawPercent === "number" && Number.isFinite(rawPercent) && rawPercent >= 0;
  const progressPercent = hasValidPercent ? Math.min(rawPercent, 100) : 0;

  const metrics = [
    { label: paidLabel, value: invoiceCounts.paid },
    { label: partialLabel, value: invoiceCounts.partiallyPaid },
    { label: unpaidLabel, value: invoiceCounts.unpaid },
  ];
  const methodColors = {
    upi: { foreground: colors.primary, background: colors.primarySoft },
    cash: { foreground: colors.success, background: colors.successSoft },
    card: { foreground: colors.info, background: colors.infoSoft },
    bank_transfer: { foreground: colors.warning, background: colors.warningSoft },
    other: { foreground: colors.textSecondary, background: colors.surfaceSecondary },
  };
  const methodLabel: Record<NonNullable<typeof collection.methods>[number]["method"], string> = {
    upi: "UPI",
    cash: "Cash",
    card: "Card",
    bank_transfer: "Bank transfer",
    other: "Other",
  };

  return (
    <Card elevated style={styles.card}>
      <View style={styles.header}>
        <AppText variant="caption" color={colors.textSecondary} style={styles.eyebrow}>{title}</AppText>
        <View style={[styles.percentBadge, { backgroundColor: hasValidPercent ? colors.primarySoft : colors.surfaceSecondary }]}>
          {hasValidPercent ? <MaterialCommunityIcons name="check-circle" size={13} color={colors.primary} /> : null}
          <AppText variant="caption" color={hasValidPercent ? colors.primary : colors.textSecondary} style={styles.percentText}>
            {hasValidPercent ? `${rawPercent.toFixed(1)}% ${realizationLabel}` : unavailableLabel}
          </AppText>
        </View>
      </View>

      <View style={styles.amountBlock}>
        <AppText adjustsFontSizeToFit numberOfLines={1} style={styles.amount}>
          {formatDashboardAmount(collection.amount)}
        </AppText>
        <AppText variant="caption" color={colors.textSecondary} style={styles.note}>
          {recordedPaidNote}
        </AppText>
      </View>

      <View
        accessibilityRole="progressbar"
        accessibilityLabel={hasValidPercent ? `${rawPercent.toFixed(1)}% realized` : unavailableLabel}
        accessibilityValue={hasValidPercent ? { min: 0, max: 100, now: progressPercent } : undefined}
        style={[styles.progressTrack, { backgroundColor: colors.surfaceSecondary }]}
      >
        <View style={[styles.progressFill, { width: `${progressPercent}%`, backgroundColor: colors.dashboardAction }]} />
      </View>

      <View style={styles.metricsRow}>
        {metrics.map((metric) => (
          <View key={metric.label} style={[styles.metricTile, { backgroundColor: colors.surfaceSecondary }]}>
            <AppText variant="caption" color={colors.textSecondary} numberOfLines={1} style={styles.metricLabel}>
              {metric.label}
            </AppText>
            <AppText variant="title" style={styles.metricValue}>{metric.value}</AppText>
          </View>
        ))}
      </View>

      {collection.paymentMethodBreakdownStatus === "complete" ? (
        <View style={styles.methodsWrap}>
          {(collection.methods ?? []).map((method) => {
            const tone = methodColors[method.method];
            return (
              <View key={method.method} style={[styles.methodTile, { backgroundColor: tone.background }]}>
                <View style={styles.methodHeading}>
                  <View style={[styles.methodDot, { backgroundColor: tone.foreground }]} />
                  <AppText variant="caption" color={colors.text} numberOfLines={1} style={styles.methodLabel}>{methodLabel[method.method]}</AppText>
                </View>
                <AppText variant="bodySmall" style={styles.methodAmount} numberOfLines={1}>{formatDashboardAmount({ amount: method.amount, currency: "INR" })}</AppText>
                <AppText variant="caption" color={tone.foreground} style={styles.methodShare}>{method.sharePercent}%</AppText>
              </View>
            );
          })}
          {(collection.methods ?? []).length === 0 && collection.amount.amount > 0 ? (
            <AppText variant="caption" color={colors.textSecondary}>{paymentMethodsUnavailableLabel}</AppText>
          ) : null}
        </View>
      ) : collection.paymentMethodBreakdownStatus === "unavailable" ? (
        <AppText variant="caption" color={colors.textSecondary}>{paymentMethodsUnavailableLabel}</AppText>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md, borderRadius: radius.lg },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  eyebrow: { fontSize: 11, lineHeight: 16, fontWeight: "600", letterSpacing: 0.65, textTransform: "uppercase", flexShrink: 1 },
  percentBadge: { minHeight: 24, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.xs, paddingHorizontal: spacing.sm, borderRadius: radius.full },
  percentText: { fontSize: 10, lineHeight: 14, fontWeight: "600" },
  amountBlock: { gap: 2 },
  amount: { fontSize: 28, lineHeight: 34, fontWeight: "700", letterSpacing: -0.8, fontVariant: ["tabular-nums"] },
  note: { fontSize: 11, lineHeight: 16 },
  progressTrack: { height: 12, borderRadius: radius.full, overflow: "hidden" },
  progressFill: { height: "100%", borderRadius: radius.full },
  metricsRow: { flexDirection: "row", gap: spacing.sm },
  metricTile: { flex: 1, minWidth: 0, borderRadius: radius.md, padding: spacing.sm, gap: spacing.xs },
  metricLabel: { fontSize: 10, lineHeight: 14 },
  metricValue: { fontSize: 16, lineHeight: 20, fontWeight: "700", fontVariant: ["tabular-nums"] },
  methodsWrap: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
  methodTile: { flexGrow: 1, flexBasis: "28%", minWidth: 90, borderRadius: radius.md, padding: spacing.sm, gap: spacing.xxs },
  methodHeading: { flexDirection: "row", alignItems: "center", gap: spacing.xs, minWidth: 0 },
  methodDot: { width: 7, height: 7, borderRadius: radius.full },
  methodLabel: { fontSize: 10, lineHeight: 14, flexShrink: 1 },
  methodAmount: { fontSize: 13, lineHeight: 18, fontWeight: "600", fontVariant: ["tabular-nums"] },
  methodShare: { fontSize: 10, lineHeight: 14 },
});
