import React from "react";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Pressable, StyleSheet, View } from "react-native";
import { useTheme } from "../../contexts/ThemeContext";
import type { DashboardPresentation } from "../../services/dashboard/types";
import { radius, spacing } from "../../theme/spacing";
import { AppText } from "../ui/AppText";
import { Card } from "../ui/Card";
import { formatDashboardAmount } from "../../services/dashboard/formatDashboardAmount";

type OutstandingKhataCardProps = {
  outstanding: DashboardPresentation["outstanding"];
  invoiceCounts: DashboardPresentation["sales"]["invoiceCounts"];
  title: string;
  pendingLabel: string;
  clearLabel: string;
  countsLabel: (customers: number, pendingInvoices: number) => string;
  reminderUnavailableLabel: string;
  reminderLabel: string;
  reminderEnabled: boolean;
  reminderHint: string;
  reminderFeedback?: string;
  onReminderPress: () => void;
  viewLedgersLabel: string;
  onViewLedgers: () => void;
};

export function OutstandingKhataCard({
  outstanding,
  invoiceCounts,
  title,
  pendingLabel,
  clearLabel,
  countsLabel,
  reminderUnavailableLabel,
  reminderLabel,
  reminderEnabled,
  reminderHint,
  reminderFeedback,
  onReminderPress,
  viewLedgersLabel,
  onViewLedgers,
}: OutstandingKhataCardProps) {
  const { colors } = useTheme();
  const isPending = outstanding.amount.amount > 0 || outstanding.pendingInvoiceCount > 0;

  return (
    <Card elevated style={styles.card}>
      <View style={styles.header}>
        <View style={styles.titleGroup}>
          <AppText variant="caption" color={colors.textSecondary} style={styles.eyebrow}>{title}</AppText>
          {isPending ? <View style={[styles.statusDot, { backgroundColor: colors.danger }]} /> : null}
        </View>
        <View style={[styles.statusBadge, { backgroundColor: isPending ? colors.dangerSoft : colors.successSoft }]}>
          <AppText variant="caption" color={isPending ? colors.danger : colors.success} style={styles.statusText}>
            {isPending ? pendingLabel : clearLabel}
          </AppText>
        </View>
      </View>

      <View style={styles.summaryRow}>
        <View style={styles.summaryCopy}>
          <AppText adjustsFontSizeToFit numberOfLines={1} style={styles.amount}>
            {formatDashboardAmount(outstanding.amount)}
          </AppText>
          <AppText variant="caption" color={colors.textSecondary} style={styles.description}>
            {countsLabel(outstanding.accountCount ?? invoiceCounts.unpaid + invoiceCounts.partiallyPaid, outstanding.pendingInvoiceCount)}
          </AppText>
        </View>
        <View style={[styles.iconCircle, { backgroundColor: isPending ? colors.dangerSoft : colors.successSoft }]}>
          <MaterialCommunityIcons
            name={isPending ? "clipboard-clock-outline" : "check-circle-outline"}
            size={20}
            color={isPending ? colors.danger : colors.success}
          />
        </View>
      </View>

      <Pressable accessibilityRole="button" onPress={onViewLedgers} style={styles.viewLedgersButton}>
        <MaterialCommunityIcons name="book-open-page-variant-outline" size={17} color={colors.primary} />
        <AppText variant="bodySmall" color={colors.primary} style={styles.reminderText}>{viewLedgersLabel}</AppText>
        <MaterialCommunityIcons name="arrow-right" size={17} color={colors.primary} />
      </Pressable>

      <Pressable
        accessibilityRole="button"
        accessibilityState={{ disabled: !reminderEnabled }}
        accessibilityHint={reminderHint}
        disabled={!reminderEnabled}
        onPress={onReminderPress}
        style={({ pressed }) => [
          styles.reminderButton,
          {
            backgroundColor: reminderEnabled ? colors.success : colors.surfaceSecondary,
            borderColor: reminderEnabled ? colors.success : colors.border,
          },
          pressed && reminderEnabled && styles.pressed,
        ]}
      >
        <MaterialCommunityIcons name="message-text-outline" size={18} color={reminderEnabled ? colors.textOnPrimary : colors.muted} />
        <AppText variant="bodySmall" color={reminderEnabled ? colors.textOnPrimary : colors.muted} style={styles.reminderText}>
          {reminderEnabled ? reminderLabel : reminderUnavailableLabel}
        </AppText>
      </Pressable>
      {reminderFeedback ? (
        <AppText accessibilityRole="text" variant="caption" color={colors.textSecondary} style={styles.feedback}>
          {reminderFeedback}
        </AppText>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md, borderRadius: radius.lg },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  titleGroup: { flexDirection: "row", alignItems: "center", gap: spacing.xs, minWidth: 0, flexShrink: 1 },
  eyebrow: { fontSize: 11, lineHeight: 16, fontWeight: "600", letterSpacing: 0.65, textTransform: "uppercase", flexShrink: 1 },
  statusBadge: { minHeight: 24, alignItems: "center", justifyContent: "center", paddingHorizontal: spacing.sm, borderRadius: radius.full },
  statusText: { fontSize: 10, lineHeight: 14, fontWeight: "600" },
  statusDot: { width: 7, height: 7, borderRadius: radius.full },
  summaryRow: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  summaryCopy: { flex: 1, minWidth: 0, gap: 2 },
  amount: { fontSize: 27, lineHeight: 34, fontWeight: "700", letterSpacing: -0.8, fontVariant: ["tabular-nums"] },
  description: { fontSize: 11, lineHeight: 16 },
  iconCircle: { width: 36, height: 36, borderRadius: radius.full, alignItems: "center", justifyContent: "center" },
  reminderButton: { minHeight: 42, borderWidth: 1, borderRadius: radius.md, paddingHorizontal: spacing.md, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.sm },
  viewLedgersButton: { minHeight: 40, borderWidth: 1, borderColor: "transparent", borderRadius: radius.md, paddingHorizontal: spacing.sm, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.xs },
  reminderText: { fontSize: 13, lineHeight: 18, fontWeight: "600" },
  feedback: { fontSize: 10, lineHeight: 15 },
  pressed: { opacity: 0.82 },
});
