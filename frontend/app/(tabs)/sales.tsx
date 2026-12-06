import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { AppText } from "../../components/ui/AppText";
import { Badge, BadgeTone } from "../../components/ui/Badge";
import { Card } from "../../components/ui/Card";
import { useLanguage } from "../../contexts/LanguageContext";
import { useTheme } from "../../contexts/ThemeContext";
import { apiRequest } from "../../services/api";
import { getCurrentUser } from "../../services/auth";
import { getStoredAccessToken } from "../../services/session";
import type { SaleResponse, SalesListResponse } from "../../services/dashboard/dashboardMapper";
import { formatDashboardAmount } from "../../services/dashboard/formatDashboardAmount";
import { radius, spacing } from "../../theme/spacing";

const PAGE_SIZE = 20;

const copy = {
  en: {
    title: "Sales & Invoices",
    subtitle: "Invoices for your selected business",
    back: "Back to Home",
    newInvoice: "Create invoice",
    loading: "Loading invoices...",
    retry: "Retry",
    showing: "Showing",
    of: "of",
    invoices: "invoices",
    loadMore: "Load more",
    allLoaded: "All invoices loaded",
    empty: "No invoices have been recorded.",
    paid: "Settled",
    partial: "Partial",
    unpaid: "Pending",
    cancelled: "Cancelled",
    noBusiness: "No business profile is linked to this account.",
    loadError: "Unable to load invoices.",
    item: "item",
    items: "items",
  },
  hinglish: {
    title: "Sales & Invoices",
    subtitle: "Selected business ke invoices",
    back: "Home par wapas",
    newInvoice: "Naya invoice",
    loading: "Invoices load ho rahe hain...",
    retry: "Dobara try karein",
    showing: "Dikh rahe hain",
    of: "mein se",
    invoices: "invoices",
    loadMore: "Aur load karein",
    allLoaded: "Saare invoices load ho gaye",
    empty: "Abhi koi invoice record nahi hua.",
    paid: "Settled",
    partial: "Partial",
    unpaid: "Pending",
    cancelled: "Cancelled",
    noBusiness: "Is account se koi business profile linked nahi hai.",
    loadError: "Invoices load nahi ho sake.",
    item: "item",
    items: "items",
  },
  hi: {
    title: "Sales & Invoices",
    subtitle: "चुने हुए बिजनेस के invoices",
    back: "Home पर वापस",
    newInvoice: "नया invoice",
    loading: "Invoices लोड हो रहे हैं...",
    retry: "फिर कोशिश करें",
    showing: "दिख रहे हैं",
    of: "में से",
    invoices: "invoices",
    loadMore: "और लोड करें",
    allLoaded: "सभी invoices लोड हो गए",
    empty: "अभी कोई invoice दर्ज नहीं है।",
    paid: "Settled",
    partial: "Partial",
    unpaid: "Pending",
    cancelled: "Cancelled",
    noBusiness: "इस अकाउंट से कोई business profile जुड़ी नहीं है।",
    loadError: "Invoices लोड नहीं हो सके।",
    item: "item",
    items: "items",
  },
};

function paymentMethodTone(method: SaleResponse["payment_method"]): BadgeTone {
  if (method === "cash") return "success";
  if (method === "credit") return "warning";
  if (method === "bank_transfer") return "info";
  return "primary";
}

function paymentStatus(sale: SaleResponse, labels: (typeof copy)["en"]) {
  if (sale.status === "cancelled") return { label: labels.cancelled, tone: "danger" as const };
  if (sale.payment_status === "paid") return { label: labels.paid, tone: "success" as const };
  if (sale.payment_status === "partially_paid") return { label: labels.partial, tone: "warning" as const };
  return { label: labels.unpaid, tone: "danger" as const };
}

export default function SalesListScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const { language } = useLanguage();
  const labels = copy[(language as keyof typeof copy) || "en"] || copy.en;
  const [sales, setSales] = useState<SaleResponse[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [totalPages, setTotalPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState("");
  const [selectedBusinessId, setSelectedBusinessId] = useState("");

  const loadPage = useCallback(async (requestedPage: number, append: boolean) => {
    setError("");
    append ? setLoadingMore(true) : setLoading(true);
    try {
      const token = await getStoredAccessToken();
      if (!token) throw new Error("Authentication session not found. Please sign in again.");
      const user = await getCurrentUser(token);
      const businessId = user.businesses[0]?.business_id;
      if (!businessId) throw new Error(labels.noBusiness);
      setSelectedBusinessId(businessId);
      const result = await apiRequest<SalesListResponse>(
        `/api/sales/businesses/${encodeURIComponent(businessId)}?page=${requestedPage}&page_size=${PAGE_SIZE}&data_mode=${__DEV__ ? "development" : "business"}`,
        { method: "GET" },
        token
      );
      setSales((current) => append ? [...current, ...result.sales] : result.sales);
      setTotal(result.total);
      setPage(result.page);
      setTotalPages(result.total_pages);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : labels.loadError);
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  }, [labels.loadError, labels.noBusiness]);

  useEffect(() => {
    void loadPage(1, false);
  }, [loadPage]);

  const styles = makeStyles(colors);

  return (
    <SafeAreaView style={styles.screen} edges={["top"]}>
      <View style={[styles.pageHeader, { borderBottomColor: colors.border }]}>
        <Pressable accessibilityRole="button" accessibilityLabel={labels.back} onPress={() => router.back()} hitSlop={8} style={styles.backButton}>
          <MaterialCommunityIcons name="arrow-left" size={20} color={colors.primary} />
        </Pressable>
        <View style={styles.headerCopy}>
          <AppText variant="title">{labels.title}</AppText>
          {!!labels.subtitle && <AppText variant="caption" color={colors.textSecondary}>{labels.subtitle}</AppText>}
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel={labels.newInvoice} onPress={() => router.push("/new-sale")} hitSlop={8} style={styles.backButton}>
          <MaterialCommunityIcons name="plus" size={22} color={colors.primary} />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        {loading && sales.length === 0 ? (
          <View style={styles.stateCard}>
            <ActivityIndicator color={colors.primary} />
            <AppText variant="bodySmall" color={colors.textSecondary}>{labels.loading}</AppText>
          </View>
        ) : error && sales.length === 0 ? (
          <Card style={styles.stateCard}>
            <AppText variant="bodySmall" color={colors.danger}>{error || labels.loadError}</AppText>
            <Pressable accessibilityRole="button" onPress={() => void loadPage(1, false)} style={styles.retryButton}>
              <AppText variant="bodySmall" color={colors.primary}>{labels.retry}</AppText>
            </Pressable>
          </Card>
        ) : (
          <>
            <AppText variant="caption" color={colors.textSecondary} style={styles.countText}>
              {labels.showing} {sales.length} {labels.of} {total} {labels.invoices}
            </AppText>
            {sales.length === 0 ? (
              <Card style={styles.stateCard}>
                <AppText variant="bodySmall" color={colors.textSecondary}>{labels.empty}</AppText>
              </Card>
            ) : (
              <Card style={styles.listCard}>
                {sales.map((sale, index) => {
                  const status = paymentStatus(sale, labels);
                  const itemSummary = `${sale.items.length} ${sale.items.length === 1 ? labels.item : labels.items}`;
                  const productSummary = sale.items.map((item) => item.product_name).filter(Boolean).join(", ");
                  const created = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(new Date(sale.created_at));
                  return (
                    <Pressable key={sale.id} accessibilityRole="button" accessibilityLabel={`Open invoice ${sale.invoice_number}`} onPress={() => router.push({ pathname: "/invoice-detail", params: { saleId: sale.id, businessId: selectedBusinessId } })} style={[styles.invoiceRow, index === sales.length - 1 && styles.lastRow]}>
                      <View style={styles.invoiceMain}>
                        <View style={styles.invoiceTitleRow}>
                          <AppText variant="bodySmall" style={styles.invoiceNumber} numberOfLines={1}>#{sale.invoice_number}</AppText>
                          <Badge label={sale.payment_method.replace("_", " ")} tone={paymentMethodTone(sale.payment_method)} style={styles.methodBadge} />
                        </View>
                        <AppText variant="caption" color={colors.textSecondary} numberOfLines={2} style={styles.invoiceDetail}>
                          {created} · {itemSummary}{productSummary ? ` (${productSummary})` : ""}{sale.customer_name ? ` · ${sale.customer_name}` : ""}
                        </AppText>
                      </View>
                      <View style={styles.amountColumn}>
                        <AppText variant="bodySmall" style={styles.amount} numberOfLines={1}>
                          {formatDashboardAmount({ amount: sale.total_amount, currency: "INR" })}
                        </AppText>
                        <Badge label={status.label} tone={status.tone} style={styles.statusBadge} />
                      </View>
                    </Pressable>
                  );
                })}
              </Card>
            )}

            {error ? <AppText variant="caption" color={colors.danger} style={styles.errorText}>{error}</AppText> : null}
            {page < totalPages ? (
              <Pressable accessibilityRole="button" onPress={() => void loadPage(page + 1, true)} disabled={loadingMore} style={styles.loadMore}>
                {loadingMore ? <ActivityIndicator size="small" color={colors.primary} /> : <AppText variant="bodySmall" color={colors.primary}>{labels.loadMore}</AppText>}
              </Pressable>
            ) : total > 0 ? (
              <AppText variant="caption" color={colors.muted} style={styles.allLoaded}>{labels.allLoaded}</AppText>
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function makeStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    pageHeader: { minHeight: 56, paddingHorizontal: spacing.lg, paddingVertical: spacing.sm, borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: "row", alignItems: "center", gap: spacing.sm },
    headerCopy: { flex: 1, minWidth: 0, gap: spacing.xxs },
    content: { flexGrow: 1, width: "100%", maxWidth: 800, alignSelf: "center", padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xl },
    backButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: radius.full },
    countText: { fontSize: 12, lineHeight: 18 },
    listCard: { padding: spacing.md, gap: 0, borderRadius: radius.lg },
    invoiceRow: { minHeight: 72, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border, paddingVertical: spacing.sm },
    lastRow: { borderBottomWidth: 0 },
    invoiceMain: { flex: 1, minWidth: 0, gap: spacing.xs },
    invoiceTitleRow: { flexDirection: "row", alignItems: "center", gap: spacing.sm, minWidth: 0 },
    invoiceNumber: { fontSize: 14, lineHeight: 20, fontWeight: "700", flexShrink: 1 },
    methodBadge: { minHeight: 20, paddingVertical: 1, paddingHorizontal: spacing.xs, borderRadius: radius.sm },
    invoiceDetail: { fontSize: 11, lineHeight: 16 },
    amountColumn: { alignItems: "flex-end", gap: spacing.xs, flexShrink: 0 },
    amount: { fontSize: 14, lineHeight: 20, fontWeight: "700", fontVariant: ["tabular-nums"] },
    statusBadge: { minHeight: 20, paddingVertical: 1, paddingHorizontal: spacing.xs, borderRadius: radius.full },
    stateCard: { padding: spacing.lg, minHeight: 100, justifyContent: "center", alignItems: "center", gap: spacing.md },
    retryButton: { minHeight: 40, justifyContent: "center", paddingHorizontal: spacing.md },
    loadMore: { minHeight: 44, flexDirection: "row", alignItems: "center", justifyContent: "center" },
    errorText: { fontSize: 11, lineHeight: 16 },
    allLoaded: { textAlign: "center", paddingVertical: spacing.sm },
  });
}
