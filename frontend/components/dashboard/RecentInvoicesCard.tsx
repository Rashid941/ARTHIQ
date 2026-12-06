import React from "react";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { Pressable, StyleSheet, View } from "react-native";
import { useTheme } from "../../contexts/ThemeContext";
import type { DashboardInvoice } from "../../services/dashboard/types";
import { radius, spacing } from "../../theme/spacing";
import { AppText } from "../ui/AppText";
import { Badge, BadgeTone } from "../ui/Badge";
import { Card } from "../ui/Card";
import { formatDashboardAmount } from "../../services/dashboard/formatDashboardAmount";

type RecentInvoicesCardProps = {
  invoices: DashboardInvoice[];
  totalCount: number;
  title: string;
  viewAllLabel: string;
  emptyLabel: string;
  testDataLabel: string;
  paymentStatusLabels: {
    paid: string;
    partial: string;
    unpaid: string;
    cancelled: string;
  };
  onViewAll: () => void;
  onOpenInvoice: (invoiceId: string) => void;
};

function paymentMethodTone(label?: string): BadgeTone {
  const value = label?.toLowerCase();
  if (value === "cash") return "success";
  if (value === "credit" || value === "khata") return "warning";
  if (value === "bank transfer") return "info";
  return "primary";
}

function getPaymentStatus(invoice: DashboardInvoice, labels: RecentInvoicesCardProps["paymentStatusLabels"]) {
  if (invoice.invoiceStatus === "cancelled") return { label: labels.cancelled, tone: "danger" as const };
  if (invoice.paymentStatus === "paid") return { label: labels.paid, tone: "success" as const };
  if (invoice.paymentStatus === "partially_paid") return { label: labels.partial, tone: "warning" as const };
  return { label: labels.unpaid, tone: "danger" as const };
}

function invoiceDetail(invoice: DashboardInvoice): string {
  if (typeof invoice.itemCount === "number") {
    const count = `${invoice.itemCount} ${invoice.itemCount === 1 ? "item" : "items"}`;
    const products = invoice.productNames?.length ? ` (${invoice.productNames.join(", ")})` : "";
    return `${invoice.createdAtLabel} · ${count}${products}`;
  }
  return [invoice.detailLabel || invoice.createdAtLabel, invoice.customerLabel]
    .filter(Boolean)
    .join(" · ");
}

export function RecentInvoicesCard({
  invoices,
  totalCount,
  title,
  viewAllLabel,
  emptyLabel,
  testDataLabel,
  paymentStatusLabels,
  onViewAll,
  onOpenInvoice,
}: RecentInvoicesCardProps) {
  const { colors } = useTheme();

  return (
    <Card elevated style={styles.card}>
      <View style={styles.header}>
        <AppText variant="title" style={styles.title}>{title}</AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${viewAllLabel} (${totalCount})`}
          onPress={onViewAll}
          hitSlop={8}
          style={({ pressed }) => [styles.viewAll, pressed && styles.pressed]}
        >
          <AppText variant="bodySmall" color={colors.primary} style={styles.viewAllText}>
            {viewAllLabel} ({totalCount})
          </AppText>
          <MaterialCommunityIcons name="chevron-right" size={18} color={colors.primary} />
        </Pressable>
      </View>

      {invoices.length === 0 ? (
        <AppText variant="bodySmall" color={colors.textSecondary} style={styles.empty}>
          {emptyLabel}
        </AppText>
      ) : (
        <View style={styles.rows}>
          {invoices.slice(0, 3).map((invoice, index) => {
            const status = getPaymentStatus(invoice, paymentStatusLabels);
            return (
              <Pressable
                key={invoice.id}
                accessibilityRole="button"
                accessibilityLabel={`Open invoice ${invoice.invoiceNumber}`}
                onPress={() => onOpenInvoice(invoice.id)}
                style={[
                  styles.row,
                  { backgroundColor: colors.surfaceSecondary },
                  index === Math.min(invoices.length, 3) - 1 && styles.lastRow,
                ]}
                android_ripple={{ color: colors.primarySoft }}
              >
                <View style={styles.main}>
                  <View style={styles.numberRow}>
                    <AppText variant="bodySmall" style={styles.invoiceNumber} numberOfLines={1}>
                      #{invoice.invoiceNumber}
                    </AppText>
                    {invoice.isTestData ? <Badge label={testDataLabel} tone="warning" style={styles.methodBadge} /> : null}
                    {invoice.paymentMethodLabel ? (
                      <Badge label={invoice.paymentMethodLabel} tone={paymentMethodTone(invoice.paymentMethodLabel)} style={styles.methodBadge} />
                    ) : null}
                  </View>
                  <AppText variant="caption" color={colors.textSecondary} numberOfLines={1} style={styles.detail}>
                    {invoiceDetail(invoice)}
                  </AppText>
                </View>
                <View style={styles.amountColumn}>
                  <AppText variant="bodySmall" style={styles.amount} numberOfLines={1}>
                    {formatDashboardAmount({ amount: invoice.amount, currency: "INR" })}
                  </AppText>
                  <Badge label={status.label} tone={status.tone} style={styles.statusBadge} />
                </View>
              </Pressable>
            );
          })}
        </View>
      )}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { gap: spacing.md, borderRadius: radius.lg },
  header: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
  title: { fontSize: 18, lineHeight: 24, fontWeight: "600", flexShrink: 1 },
  viewAll: { minHeight: 36, flexDirection: "row", alignItems: "center", justifyContent: "flex-end", gap: 1 },
  viewAllText: { fontSize: 12, lineHeight: 18, fontWeight: "600" },
  rows: { gap: spacing.sm },
  row: { minHeight: 60, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm, borderRadius: radius.md, paddingHorizontal: spacing.sm, paddingVertical: spacing.sm },
  lastRow: { borderBottomWidth: 0 },
  main: { flex: 1, minWidth: 0, gap: spacing.xxs },
  numberRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minWidth: 0 },
  invoiceNumber: { fontSize: 13, lineHeight: 18, fontWeight: "600", flexShrink: 1 },
  methodBadge: { minHeight: 20, paddingVertical: 1, paddingHorizontal: spacing.xs, borderRadius: radius.sm },
  detail: { fontSize: 10, lineHeight: 14 },
  amountColumn: { alignItems: "flex-end", flexShrink: 0, gap: spacing.xxs },
  amount: { fontSize: 13, lineHeight: 18, fontWeight: "700", fontVariant: ["tabular-nums"] },
  statusBadge: { minHeight: 19, paddingVertical: 0, paddingHorizontal: spacing.xs, borderRadius: radius.full },
  empty: { paddingVertical: spacing.lg },
  pressed: { opacity: 0.72 },
});
