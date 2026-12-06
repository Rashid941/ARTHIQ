import React from "react";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { StyleSheet, View } from "react-native";
import { useTheme } from "../../contexts/ThemeContext";
import type { DashboardPresentation } from "../../services/dashboard/types";
import { radius, spacing } from "../../theme/spacing";
import { AppText } from "../ui/AppText";
import { Card } from "../ui/Card";
import { formatDashboardAmount } from "../../services/dashboard/formatDashboardAmount";

type GstTaxAccruedCardProps = {
  tax: DashboardPresentation["tax"];
  title: string;
  splitUnavailableLabel: string;
  centralLabel: string;
  stateLabel: string;
  integratedLabel: string;
  combinedStateLabel: string;
  notProvidedLabel: string;
  splitNote: string;
  breakdownStatus?: "complete" | "partial" | "unavailable" | "no_sales";
  breakdownCoverage?: DashboardPresentation["tax"]["breakdownCoverage"];
  coverageSummary?: string;
};

export function GstTaxAccruedCard({ tax, title, splitUnavailableLabel, centralLabel, stateLabel, integratedLabel, combinedStateLabel, notProvidedLabel, splitNote, breakdownStatus, breakdownCoverage, coverageSummary }: GstTaxAccruedCardProps) {
  const { colors } = useTheme();
  const hasFixtureSplit = !breakdownStatus && Boolean(tax.central && tax.state);
  const hasVerifiedComponents = breakdownStatus === "complete" || breakdownStatus === "no_sales" || hasFixtureSplit;
  const hasIntraState = Boolean(tax.central || tax.state);
  const hasInterState = Boolean(tax.integrated);
  const tiles = hasVerifiedComponents
    ? hasInterState && hasIntraState
      ? [
          { label: centralLabel, amount: tax.central },
          { label: stateLabel, amount: tax.state },
          { label: integratedLabel, amount: tax.integrated },
        ]
      : hasInterState
        ? [{ label: integratedLabel, amount: tax.integrated }]
        : [
            { label: centralLabel, amount: tax.central },
            { label: stateLabel, amount: tax.state },
          ]
    : [
        { label: combinedStateLabel, amount: undefined },
        { label: integratedLabel, amount: undefined },
      ];
  const hasSplit = hasVerifiedComponents;
  const displayedNote = breakdownStatus === "partial" && breakdownCoverage
    ? splitNote.replace("{covered}", String(breakdownCoverage.coveredInvoiceCount)).replace("{total}", String(breakdownCoverage.completedInvoiceCount))
    : splitNote;

  return (
    <Card elevated style={styles.card}>
      <View style={styles.header}>
        <AppText variant="caption" color={colors.textSecondary} style={styles.eyebrow}>{title}</AppText>
        <View style={[styles.splitBadge, { backgroundColor: hasSplit ? colors.primarySoft : colors.surfaceSecondary }]}>
          <MaterialCommunityIcons name={hasFixtureSplit ? "flask-outline" : hasSplit ? "calculator-variant-outline" : "information-outline"} size={13} color={hasSplit ? colors.primary : colors.textSecondary} />
          <AppText variant="caption" color={hasSplit ? colors.primary : colors.textSecondary} style={styles.splitBadgeText} numberOfLines={1}>
            {splitUnavailableLabel}
          </AppText>
        </View>
      </View>

      <View style={styles.amountBlock}>
        <AppText adjustsFontSizeToFit numberOfLines={1} style={styles.amount}>
          {formatDashboardAmount(tax.total)}
        </AppText>
        <AppText variant="caption" color={colors.textSecondary} style={styles.note}>
          GST total recorded for the selected invoice period
        </AppText>
      </View>

      <View style={styles.breakdownRow}>
        {tiles.map((tile) => (
          <View key={tile.label} style={[styles.breakdownTile, { backgroundColor: colors.surfaceSecondary }]}>
            <View style={styles.tileHeader}>
              <AppText variant="caption" color={colors.textSecondary} style={styles.tileLabel}>{tile.label}</AppText>
              <MaterialCommunityIcons name="information-outline" size={15} color={colors.muted} />
            </View>
              <AppText variant="bodySmall" color={tile.amount !== undefined ? colors.text : colors.muted} style={styles.unavailable}>
              {tile.amount !== undefined ? formatDashboardAmount(tile.amount) : notProvidedLabel}
            </AppText>
          </View>
        ))}
      </View>

      {coverageSummary ? (
        <View style={[styles.coverageRow, { backgroundColor: colors.surfaceSecondary }]}>
          <MaterialCommunityIcons name="chart-box-outline" size={15} color={colors.textSecondary} />
          <AppText variant="caption" color={colors.textSecondary} style={styles.unavailableNoteText}>
            {coverageSummary}
          </AppText>
        </View>
      ) : null}

      {!hasSplit ? (
        <View style={[styles.unavailableNote, { backgroundColor: colors.surfaceSecondary }]}>
          <MaterialCommunityIcons name="information-outline" size={15} color={colors.textSecondary} />
          <AppText variant="caption" color={colors.textSecondary} style={styles.unavailableNoteText}>
            {displayedNote}
          </AppText>
        </View>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md, borderRadius: radius.lg },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  eyebrow: { fontSize: 11, lineHeight: 16, fontWeight: "600", letterSpacing: 0.65, textTransform: "uppercase", flexShrink: 1 },
  splitBadge: { minHeight: 24, maxWidth: "58%", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: spacing.xs, paddingHorizontal: spacing.sm, borderRadius: radius.full },
  splitBadgeText: { fontSize: 10, lineHeight: 14, fontWeight: "600", flexShrink: 1 },
  amountBlock: { gap: 2 },
  amount: { fontSize: 27, lineHeight: 34, fontWeight: "700", letterSpacing: -0.8, fontVariant: ["tabular-nums"] },
  note: { fontSize: 11, lineHeight: 16 },
  breakdownRow: { flexDirection: "row", gap: spacing.sm },
  breakdownTile: { flex: 1, minWidth: 0, minHeight: 76, borderRadius: radius.md, padding: spacing.sm, justifyContent: "space-between", gap: spacing.sm },
  tileHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.xs },
  tileLabel: { fontSize: 10, lineHeight: 14, letterSpacing: 0.35 },
  unavailable: { fontSize: 13, lineHeight: 18, fontWeight: "600" },
  unavailableNote: { minHeight: 34, flexDirection: "row", alignItems: "center", gap: spacing.xs, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radius.md },
  coverageRow: { minHeight: 34, flexDirection: "row", alignItems: "center", gap: spacing.xs, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, borderRadius: radius.md },
  unavailableNoteText: { flex: 1, fontSize: 10, lineHeight: 14 },
});
