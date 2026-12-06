import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Pressable, RefreshControl, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { AppText } from "../../components/ui/AppText";
import { Badge } from "../../components/ui/Badge";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { useAuth } from "../../contexts/AuthContext";
import { useTheme } from "../../contexts/ThemeContext";
import { apiRequest } from "../../services/api";
import { getStoredAccessToken } from "../../services/session";
import { formatDashboardAmount } from "../../services/dashboard/formatDashboardAmount";
import { radius, spacing } from "../../theme/spacing";

type DataMode = "business" | "development";
type Customer = { id: string; name: string; phone?: string | null; address?: string | null; gstin?: string | null; is_test_data: boolean };
type CustomerList = { total: number; page: number; page_size: number; total_pages: number; customers: Customer[] };
type LedgerInvoice = { sale_id: string; invoice_number: string; total_amount: number; amount_paid: number; balance_due: number; payment_status: "paid" | "partially_paid" | "unpaid"; created_at: string; due_date?: string | null; is_test_data: boolean };
type LedgerCustomer = { customer_id: string | null; name: string; phone?: string | null; is_test_data: boolean; balance_due: number; invoice_count: number; is_overdue: boolean; invoices: LedgerInvoice[] };
type Ledger = { outstanding_amount: number; customer_count: number; invoice_count: number; pending_invoice_count: number; customers: LedgerCustomer[] };

export default function CustomersScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ dataMode?: string }>();
  const { user } = useAuth();
  const { colors } = useTheme();
  const business = user?.businesses?.[0];
  const canCreate = ["owner", "manager"].includes(business?.role ?? "");
  const initialMode: DataMode = __DEV__ && params.dataMode === "development" ? "development" : "business";
  const [dataMode, setDataMode] = useState<DataMode>(initialMode);
  const [search, setSearch] = useState("");
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [ledger, setLedger] = useState<Ledger | null>(null);
  const [page, setPage] = useState(1);
  const pageRef = useRef(1);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState("");

  const load = useCallback(async ({ append = false, quiet = false } = {}) => {
    if (!business?.business_id) {
      setError("No active business is linked to this account.");
      setLoading(false);
      return;
    }
    if (append) setRefreshing(true);
    else if (quiet) setRefreshing(true);
    else setLoading(true);
    setError("");
    try {
      const token = await getStoredAccessToken();
      if (!token) throw new Error("Session expired. Sign in again.");
      const businessId = encodeURIComponent(business.business_id);
      const modeQuery = `data_mode=${dataMode}`;
      const nextPage = append ? pageRef.current + 1 : 1;
      const searchQuery = search.trim() ? `&search=${encodeURIComponent(search.trim())}` : "";
      const [customersResult, ledgerResult] = await Promise.all([
        apiRequest<CustomerList>(`/api/customers/businesses/${businessId}?page=${nextPage}&page_size=100&${modeQuery}${searchQuery}`, {}, token),
        apiRequest<Ledger>(`/api/sales/businesses/${businessId}/outstanding?${modeQuery}`, {}, token),
      ]);
      setCustomers((current) => append ? [...current, ...customersResult.customers] : customersResult.customers);
      pageRef.current = customersResult.page;
      setPage(customersResult.page);
      setTotalPages(customersResult.total_pages || 1);
      setLedger(ledgerResult);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Customer ledger could not be loaded.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [business?.business_id, dataMode, search]);

  useEffect(() => {
    const timer = setTimeout(() => { void load(); }, 220);
    return () => clearTimeout(timer);
  }, [load]);

  const saveCustomer = async () => {
    if (!business?.business_id) return;
    if (name.trim().length < 2) {
      setFeedback("Enter a customer name with at least 2 characters.");
      return;
    }
    try {
      setSaving(true);
      setFeedback("");
      const token = await getStoredAccessToken();
      if (!token) throw new Error("Session expired. Sign in again.");
      await apiRequest<Customer>(`/api/customers/businesses/${encodeURIComponent(business.business_id)}`, {
        method: "POST",
        body: JSON.stringify({ name: name.trim(), phone: phone.trim() || null, address: address.trim() || null }),
      }, token);
      setName(""); setPhone(""); setAddress(""); setShowForm(false);
      setFeedback("Customer saved to the business records.");
      setDataMode("business");
      pageRef.current = 1;
      setPage(1);
      await load();
    } catch (saveError) {
      setFeedback(saveError instanceof Error ? saveError.message : "Customer could not be saved.");
    } finally {
      setSaving(false);
    }
  };

  const customerLedger = useMemo(() => new Map((ledger?.customers ?? []).map((entry) => [entry.customer_id ?? `name:${entry.name}`, entry])), [ledger]);
  const styles = makeStyles(colors);

  return (
    <SafeAreaView style={styles.screen} edges={["top"]}>
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.canGoBack() ? router.back() : router.replace("/(tabs)")} hitSlop={8} style={styles.backButton}>
          <MaterialCommunityIcons name="arrow-left" size={22} color={colors.primary} />
        </Pressable>
        <View style={styles.headerCopy}>
          <AppText variant="title">Customers & khata</AppText>
          <AppText variant="caption" color={colors.textSecondary}>{business?.business_name ?? "Business ledger"}</AppText>
        </View>
        <Pressable accessibilityRole="button" accessibilityLabel="Refresh customers" onPress={() => void load({ quiet: true })} style={styles.iconButton}>
          <MaterialCommunityIcons name="refresh" size={22} color={colors.primary} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled" refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void load({ quiet: true })} tintColor={colors.primary} />}>
        {__DEV__ ? <Card style={styles.modeCard}>
          <AppText variant="label">Records shown</AppText>
          <View style={styles.modeRow}>
            {(["business", "development"] as const).map((mode) => <Pressable key={mode} accessibilityRole="radio" accessibilityState={{ checked: dataMode === mode }} onPress={() => { pageRef.current = 1; setPage(1); setDataMode(mode); }} style={[styles.modeOption, { borderColor: dataMode === mode ? colors.primary : colors.border, backgroundColor: dataMode === mode ? colors.primarySoft : colors.surface }]}>
              <AppText variant="caption" color={dataMode === mode ? colors.primary : colors.textSecondary}>{mode === "business" ? "Business records" : "Demo records"}</AppText>
            </Pressable>)}
          </View>
          {dataMode === "development" ? <AppText variant="caption" color={colors.textSecondary}>Demo records are isolated from regular business reporting. Switch to Business records to add a customer.</AppText> : null}
        </Card> : null}

        <Card style={styles.summaryCard}>
          <View style={styles.summaryTop}><View><AppText variant="caption" color={colors.textSecondary}>OUTSTANDING KHATA</AppText><AppText variant="headline">{formatDashboardAmount({ amount: ledger?.outstanding_amount ?? 0, currency: "INR" })}</AppText></View><MaterialCommunityIcons name="book-open-page-variant-outline" size={28} color={colors.primary} /></View>
          <View style={styles.summaryMeta}>
            <AppText variant="caption" color={colors.textSecondary}>{ledger?.customer_count ?? 0} customers with balance</AppText>
            <AppText variant="caption" color={colors.textSecondary}>{ledger?.pending_invoice_count ?? 0} unpaid invoices</AppText>
          </View>
        </Card>

        <View style={styles.sectionHeading}>
          <AppText variant="title">Customer accounts</AppText>
          {canCreate && dataMode === "business" ? <Pressable accessibilityRole="button" onPress={() => { setShowForm((value) => !value); setFeedback(""); }} style={styles.addButton}><MaterialCommunityIcons name={showForm ? "close" : "account-plus-outline"} size={18} color={colors.primary} /><AppText variant="bodySmall" color={colors.primary}>{showForm ? "Close" : "Add customer"}</AppText></Pressable> : null}
        </View>

        {showForm && dataMode === "business" ? <Card style={styles.formCard}>
          <AppText variant="label">New business customer</AppText>
          <TextInput accessibilityLabel="Customer name" value={name} onChangeText={setName} placeholder="Customer name *" placeholderTextColor={colors.muted} style={styles.input} maxLength={100} />
          <TextInput accessibilityLabel="Customer phone" value={phone} onChangeText={setPhone} placeholder="Phone with country code, e.g. +919876543210" placeholderTextColor={colors.muted} keyboardType="phone-pad" style={styles.input} maxLength={16} />
          <TextInput accessibilityLabel="Customer address" value={address} onChangeText={setAddress} placeholder="Address (optional)" placeholderTextColor={colors.muted} style={styles.input} maxLength={500} />
          <AppText variant="caption" color={colors.textSecondary}>Saving creates a customer record only. No message is sent.</AppText>
          <Button label={saving ? "Saving…" : "Save customer"} onPress={() => void saveCustomer()} loading={saving} disabled={saving || !name.trim()} />
          {feedback ? <AppText variant="caption" color={colors.textSecondary}>{feedback}</AppText> : null}
        </Card> : null}

          <TextInput accessibilityLabel="Search customers" value={search} onChangeText={(value) => { pageRef.current = 1; setPage(1); setSearch(value); }} placeholder="Search name or phone" placeholderTextColor={colors.muted} style={styles.searchInput} />
        {feedback && !showForm ? <AppText variant="caption" color={colors.success}>{feedback}</AppText> : null}
        {loading ? <Card style={styles.state}><ActivityIndicator color={colors.primary} /><AppText color={colors.textSecondary}>Loading customer accounts…</AppText></Card> : error ? <Card style={styles.state}><AppText color={colors.danger}>{error}</AppText><Button label="Retry" variant="secondary" onPress={() => void load()} /></Card> : customers.length === 0 ? <Card style={styles.state}><MaterialCommunityIcons name="account-search-outline" size={28} color={colors.muted} /><AppText color={colors.textSecondary}>{search ? "No customers match this search." : "No customer accounts in this record set yet."}</AppText></Card> : customers.map((customer) => {
          const entry = customerLedger.get(customer.id) ?? customerLedger.get(`name:${customer.name}`);
          const open = expandedId === customer.id;
          return <Card key={customer.id} style={styles.customerCard}>
            <Pressable accessibilityRole="button" accessibilityState={{ expanded: open }} onPress={() => setExpandedId(open ? null : customer.id)} style={styles.customerHeader}>
              <View style={styles.customerIdentity}><View style={[styles.avatar, { backgroundColor: colors.primarySoft }]}><MaterialCommunityIcons name="account-outline" size={20} color={colors.primary} /></View><View style={styles.customerCopy}><AppText variant="bodySmall" style={styles.customerName}>{customer.name}</AppText><AppText variant="caption" color={colors.textSecondary}>{customer.phone || "No phone saved"}</AppText></View></View>
              <View style={styles.balanceCopy}><AppText variant="bodySmall" style={styles.balance}>{formatDashboardAmount({ amount: entry?.balance_due ?? 0, currency: "INR" })}</AppText><MaterialCommunityIcons name={open ? "chevron-up" : "chevron-down"} size={20} color={colors.muted} /></View>
            </Pressable>
            {customer.is_test_data ? <Badge label="Demo" tone="warning" /> : null}
            {open ? <View style={styles.invoiceList}>
              {entry?.invoices.length ? entry.invoices.map((invoice) => <Pressable key={invoice.sale_id} accessibilityRole="button" onPress={() => router.push({ pathname: "/invoice-detail", params: { saleId: invoice.sale_id, businessId: business?.business_id } })} style={[styles.invoiceRow, { borderTopColor: colors.border }]}>
                <View style={styles.customerCopy}><AppText variant="caption" style={styles.customerName}>#{invoice.invoice_number}</AppText><AppText variant="caption" color={colors.textSecondary}>{new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(new Date(invoice.created_at))} · {invoice.payment_status.replace("_", " ")}</AppText></View>
                <View style={styles.balanceCopy}><AppText variant="caption" style={styles.balance}>{formatDashboardAmount({ amount: invoice.balance_due, currency: "INR" })}</AppText><MaterialCommunityIcons name="arrow-top-right" size={16} color={colors.primary} /></View>
              </Pressable>) : <AppText variant="caption" color={colors.textSecondary}>No outstanding invoices for this customer.</AppText>}
              {customer.address ? <AppText variant="caption" color={colors.textSecondary}>{customer.address}</AppText> : null}
              {customer.gstin ? <AppText variant="caption" color={colors.textSecondary}>GSTIN {customer.gstin}</AppText> : null}
            </View> : null}
          </Card>;
        })}
        {!loading && !error && page < totalPages ? <Button label={refreshing ? "Loading…" : "Load more customers"} variant="secondary" onPress={() => void load({ append: true })} loading={refreshing} disabled={refreshing} /> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function makeStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    header: { minHeight: 58, flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.lg, borderBottomWidth: StyleSheet.hairlineWidth },
    backButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: radius.full },
    iconButton: { width: 42, height: 42, alignItems: "center", justifyContent: "center" },
    headerCopy: { flex: 1, minWidth: 0, gap: spacing.xxs },
    content: { width: "100%", maxWidth: 800, alignSelf: "center", padding: spacing.lg, paddingBottom: spacing.xxxl, gap: spacing.md },
    summaryCard: { gap: spacing.sm }, summaryTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" }, summaryMeta: { flexDirection: "row", justifyContent: "space-between", gap: spacing.md },
    modeCard: { gap: spacing.sm }, modeRow: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm }, modeOption: { minHeight: 40, borderWidth: 1, borderRadius: radius.full, paddingHorizontal: spacing.md, alignItems: "center", justifyContent: "center" },
    sectionHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm }, addButton: { flexDirection: "row", alignItems: "center", gap: spacing.xs, paddingVertical: spacing.sm },
    formCard: { gap: spacing.sm }, input: { minHeight: 48, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, paddingHorizontal: spacing.md, color: colors.text, backgroundColor: colors.surface }, searchInput: { minHeight: 48, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, paddingHorizontal: spacing.md, color: colors.text, backgroundColor: colors.surface },
    state: { minHeight: 130, alignItems: "center", justifyContent: "center", gap: spacing.md }, customerCard: { gap: spacing.sm }, customerHeader: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm }, customerIdentity: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: spacing.sm }, avatar: { width: 38, height: 38, borderRadius: radius.full, alignItems: "center", justifyContent: "center" }, customerCopy: { flex: 1, minWidth: 0, gap: 2 }, customerName: { fontWeight: "600" }, balanceCopy: { flexDirection: "row", alignItems: "center", gap: spacing.xs }, balance: { fontWeight: "700", fontVariant: ["tabular-nums"] }, invoiceList: { gap: spacing.sm, paddingTop: spacing.sm }, invoiceRow: { minHeight: 54, borderTopWidth: StyleSheet.hairlineWidth, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm, paddingTop: spacing.sm },
  });
}
