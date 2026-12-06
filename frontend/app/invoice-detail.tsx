import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, Platform, Pressable, ScrollView, StyleSheet, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { AppText } from "../components/ui/AppText";
import { Badge } from "../components/ui/Badge";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";
import { useAuth } from "../contexts/AuthContext";
import { useLanguage } from "../contexts/LanguageContext";
import { useTheme } from "../contexts/ThemeContext";
import { apiRequest } from "../services/api";
import { getStoredAccessToken } from "../services/session";
import { formatDashboardAmount } from "../services/dashboard/formatDashboardAmount";
import { radius, spacing } from "../theme/spacing";
import * as Print from "expo-print";
import { buildInvoiceHtml, buildWebInvoicePreviewHtml, parseInvoiceTimestamp } from "../services/invoices/invoiceDocument";
import { buildPublicInvoiceUrl, getCustomerInvoiceBaseUrl, IssuedPublicInvoiceLink } from "../services/invoices/publicInvoiceLinks";

type GstComponents = { cgst_amount: number; sgst_amount: number; igst_amount: number };
type InvoiceItem = {
  product_id: string; product_name: string; quantity: number; returned_quantity: number; unit: string;
  unit_price: number; tax_rate: number; gross_amount: number; discount_amount: number;
  taxable_value: number; tax_amount: number; total_amount: number;
  gst_components?: { tax_type: string; cgst_rate: number; cgst_amount: number; sgst_rate: number; sgst_amount: number; igst_rate: number; igst_amount: number } | null;
};
type Invoice = {
  id: string; invoice_number: string; customer_name: string | null; customer_id: string | null;
  items: InvoiceItem[]; subtotal: number; total_discount: number; taxable_value: number; tax_amount: number;
  total_amount: number; amount_paid: number; balance_due: number; payment_method: string;
  payment_status: "paid" | "partially_paid" | "unpaid"; status: "completed" | "cancelled";
  created_at: string; gst_breakdown_status: "complete" | "unavailable"; gst_treatment: string;
  gst_component_totals?: GstComponents | null; is_test_data?: boolean; synthetic_data_note?: string;
  invoice_issued_at?: string; invoice_type?: string;
  business_snapshot?: { business_name?: string | null; address?: string | null; phone?: string | null; email?: string | null; gstin?: string | null; upi_payee_name?: string | null; upi_id?: string | null; upi_qr_data_uri?: string | null; payment_instructions?: string | null; logo_data_uri?: string | null; authorized_signatory_name?: string | null; signature_data_uri?: string | null } | null;
  customer_snapshot?: { name?: string | null; phone?: string | null; address?: string | null; gstin?: string | null } | null;
};
type Payment = { id: string; amount: number; payment_method: string; payment_source: string; created_at: string };
type PaymentList = { total: number; payments: Payment[] };
type PaymentMethod = "cash" | "upi" | "card" | "bank_transfer";
type RefundMethod = "cash" | "upi" | "bank_transfer";
type SaleReturn = {
  id: string; business_id: string; sale_id: string; invoice_number: string;
  items: Array<{ product_id: string; product_name: string; quantity: number; refund_amount: number; stock_restored: boolean }>;
  total_return_quantity: number; refund_amount: number; reason: string;
  refund_status: "pending" | "processed" | "not_applicable";
  refund_payment_method?: RefundMethod | null; refund_transaction_reference?: string | null;
  refund_notes?: string | null; refund_processed_at?: string | null; created_at: string;
  is_test_data?: boolean; test_run_id?: string | null; test_data_source?: string | null; synthetic_data_note?: string | null;
};

const methods: PaymentMethod[] = ["upi", "cash", "card", "bank_transfer"];
const methodLabel: Record<PaymentMethod, string> = { upi: "UPI", cash: "Cash", card: "Card", bank_transfer: "Bank transfer" };

function openWebInvoicePreview(html: string, invoiceNumber: string): void {
  const previewWindow = window.open("about:blank", "_blank");
  if (!previewWindow) throw new Error("The invoice preview was blocked. Allow pop-ups for this app and try again.");
  previewWindow.opener = null;
  previewWindow.document.open();
  previewWindow.document.write(buildWebInvoicePreviewHtml(html));
  previewWindow.document.close();
  previewWindow.document.title = `ARTHIQ Invoice ${invoiceNumber}`;
}

export default function SalesInvoiceDetailScreen() {
  const { saleId, businessId: routeBusinessId, returnToSales } = useLocalSearchParams<{ saleId: string; businessId?: string; returnToSales?: string }>();
  const router = useRouter();
  const { user } = useAuth();
  const { colors } = useTheme();
  const { language } = useLanguage();
  const hinglish = language === "hinglish";
  const [invoice, setInvoice] = useState<Invoice | null>(null);
  const [payments, setPayments] = useState<Payment[]>([]);
  const [returns, setReturns] = useState<SaleReturn[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [amount, setAmount] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("cash");
  const [saving, setSaving] = useState(false);
  const [returnSaving, setReturnSaving] = useState(false);
  const [refundSaving, setRefundSaving] = useState(false);
  const [returnFeedback, setReturnFeedback] = useState("");
  const [returnReason, setReturnReason] = useState("");
  const [returnQuantities, setReturnQuantities] = useState<Record<string, string>>({});
  const [refundReturnId, setRefundReturnId] = useState<string | null>(null);
  const [refundMethod, setRefundMethod] = useState<RefundMethod>("cash");
  const [refundReference, setRefundReference] = useState("");
  const [refundNotes, setRefundNotes] = useState("");
  const [feedback, setFeedback] = useState("");
  const [documentBusy, setDocumentBusy] = useState(false);
  const [publicLink, setPublicLink] = useState<IssuedPublicInvoiceLink | null>(null);
  const [publicLinkUrl, setPublicLinkUrl] = useState("");
  const idempotencyKey = useRef("");
  const returnIdempotencyKey = useRef("");
  const business = user?.businesses?.find((item) => item.business_id === routeBusinessId) ?? user?.businesses?.[0];
  const canRecordPayment = ["owner", "manager"].includes(business?.role ?? "");
  const canManageReturns = ["owner", "manager"].includes(business?.role ?? "");
  const mode = __DEV__ ? "development" : "business";
  const publicInvoiceBaseUrl = getCustomerInvoiceBaseUrl(
    Platform.OS === "web" && typeof window !== "undefined"
      ? window.location.origin
      : __DEV__
        ? "http://localhost:8081"
        : undefined,
  );

  const load = useCallback(async () => {
    if (!saleId || !business?.business_id) {
      setError(hinglish ? "Invoice ya business context available nahi hai." : "Invoice or business context is unavailable.");
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      const token = await getStoredAccessToken();
      if (!token) throw new Error("Session expired. Sign in again.");
      const businessId = encodeURIComponent(business.business_id);
      const query = `data_mode=${mode}`;
      const [loadedInvoice, paymentList, returnList] = await Promise.all([
        apiRequest<Invoice>(`/api/sales/businesses/${businessId}/${encodeURIComponent(saleId)}?${query}`, {}, token),
        apiRequest<PaymentList>(`/api/sales/businesses/${businessId}/${encodeURIComponent(saleId)}/payments?${query}`, {}, token),
        apiRequest<SaleReturn[]>(`/api/sales/businesses/${businessId}/${encodeURIComponent(saleId)}/returns`, {}, token),
      ]);
      setInvoice(loadedInvoice);
      setPayments(paymentList.payments);
      setReturns(returnList);
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Invoice could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [business?.business_id, hinglish, mode, saleId]);

  useEffect(() => { void load(); }, [load]);

  const recordPayment = async () => {
    if (!invoice || !business?.business_id) return;
    const parsedAmount = Number(amount);
    if (!Number.isFinite(parsedAmount) || parsedAmount <= 0 || parsedAmount > invoice.balance_due) {
      setFeedback(hinglish ? "Payment amount valid hona chahiye aur baki balance se zyada nahi." : "Enter a valid amount no greater than the outstanding balance.");
      return;
    }
    try {
      setSaving(true);
      setFeedback("");
      const token = await getStoredAccessToken();
      if (!token) throw new Error("Session expired. Sign in again.");
      if (!idempotencyKey.current) idempotencyKey.current = `${invoice.id}-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      await apiRequest(`/api/sales/businesses/${encodeURIComponent(business.business_id)}/${encodeURIComponent(invoice.id)}/payments?data_mode=${mode}`, {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey.current },
        body: JSON.stringify({ amount: parsedAmount.toFixed(2), payment_method: paymentMethod }),
      }, token);
      idempotencyKey.current = "";
      setAmount("");
      setFeedback(hinglish ? "Payment record save ho gaya." : "Payment record saved.");
      await load();
    } catch (paymentError) {
      setFeedback(paymentError instanceof Error ? paymentError.message : "Payment could not be recorded.");
    } finally {
      setSaving(false);
    }
  };

  const createReturn = async () => {
    if (!invoice || !business?.business_id || !canManageReturns) return;
    const items: Array<{ product_id: string; quantity: number }> = [];
    for (const item of invoice.items) {
      const raw = returnQuantities[item.product_id]?.trim();
      if (!raw) continue;
      const quantity = Number(raw);
      const remaining = Math.max(0, item.quantity - (item.returned_quantity || 0));
      if (!Number.isFinite(quantity) || quantity <= 0 || quantity > remaining) {
        setReturnFeedback(`Enter a return quantity up to ${remaining} for ${item.product_name}.`);
        return;
      }
      items.push({ product_id: item.product_id, quantity });
    }
    if (!items.length) {
      setReturnFeedback("Enter a return quantity for at least one item.");
      return;
    }
    if (returnReason.trim().length < 3) {
      setReturnFeedback("Add a return reason with at least 3 characters.");
      return;
    }
    try {
      setReturnSaving(true);
      setReturnFeedback("");
      const token = await getStoredAccessToken();
      if (!token) throw new Error("Session expired. Sign in again.");
      if (!returnIdempotencyKey.current) {
        returnIdempotencyKey.current = `${invoice.id}-return-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
      }
      await apiRequest<SaleReturn>(
        `/api/sales/businesses/${encodeURIComponent(business.business_id)}/${encodeURIComponent(invoice.id)}/returns`,
        {
          method: "POST",
          headers: { "Idempotency-Key": returnIdempotencyKey.current },
          body: JSON.stringify({ items, reason: returnReason.trim() }),
        },
        token,
      );
      returnIdempotencyKey.current = "";
      setReturnQuantities({});
      setReturnReason("");
      setReturnFeedback("Return saved. Stock and invoice balances were refreshed.");
      await load();
    } catch (returnError) {
      setReturnFeedback(returnError instanceof Error ? returnError.message : "Return could not be saved. Refresh before trying again.");
    } finally {
      setReturnSaving(false);
    }
  };

  const recordManualRefund = async (returnItem: SaleReturn) => {
    if (!business?.business_id || !invoice) return;
    if (refundMethod !== "cash" && !refundReference.trim()) {
      setReturnFeedback("Enter the UPI or bank transfer reference before recording this refund.");
      return;
    }
    try {
      setRefundSaving(true);
      setReturnFeedback("");
      const token = await getStoredAccessToken();
      if (!token) throw new Error("Session expired. Sign in again.");
      await apiRequest<SaleReturn>(
        `/api/sales/businesses/${encodeURIComponent(business.business_id)}/${encodeURIComponent(invoice.id)}/returns/${encodeURIComponent(returnItem.id)}/process-refund`,
        {
          method: "POST",
          body: JSON.stringify({
            payment_method: refundMethod,
            transaction_reference: refundReference.trim() || null,
            notes: refundNotes.trim() || null,
          }),
        },
        token,
      );
      setRefundReturnId(null);
      setRefundReference("");
      setRefundNotes("");
      setReturnFeedback("Manual refund confirmation saved. ARTHIQ did not transfer money.");
      await load();
    } catch (refundError) {
      setReturnFeedback(refundError instanceof Error ? refundError.message : "Refund confirmation could not be saved.");
    } finally {
      setRefundSaving(false);
    }
  };

  const back = () => returnToSales === "1" ? router.replace("/(tabs)/sales") : router.canGoBack() ? router.back() : router.replace("/(tabs)");
  const previewInvoice = async () => {
    if (!invoice) return;
    try {
      setDocumentBusy(true);
      setFeedback("");
      const html = buildInvoiceHtml(invoice, payments);
      if (Platform.OS === "web") {
        openWebInvoicePreview(html, invoice.invoice_number);
        return;
      }
      await Print.printAsync({ html, width: 595, height: 842 });
    } catch (previewError) {
      setFeedback(previewError instanceof Error ? previewError.message : "Invoice preview could not be opened.");
    } finally {
      setDocumentBusy(false);
    }
  };
  const createPublicInvoiceLink = async () => {
    if (!invoice || !business?.business_id) return;
    if (!publicInvoiceBaseUrl) {
      setFeedback("Customer invoice links are not configured for this app build. Set EXPO_PUBLIC_PUBLIC_INVOICE_BASE_URL to the public ARTHIQ web address.");
      return;
    }
    if (!buildPublicInvoiceUrl(publicInvoiceBaseUrl, "/i/preflight")) {
      setFeedback("Customer invoice links require a valid HTTPS public address; HTTP is allowed only for localhost development.");
      return;
    }
    try {
      setDocumentBusy(true); setFeedback("");
      const token = await getStoredAccessToken();
      if (!token) throw new Error("Session expired. Sign in again.");
      const issued = await apiRequest<IssuedPublicInvoiceLink>(
        `/api/sales/businesses/${encodeURIComponent(business.business_id)}/${encodeURIComponent(invoice.id)}/public-link?data_mode=${mode}`,
        { method: "POST", body: JSON.stringify({ expires_in_days: 30 }) }, token,
      );
      const url = buildPublicInvoiceUrl(publicInvoiceBaseUrl, issued.path);
      if (!url) throw new Error("The configured public invoice address is invalid.");
      setPublicLink(issued); setPublicLinkUrl(url);
      setFeedback("Secure read-only invoice link created. Share it only with the intended customer.");
    } catch (linkError) {
      setFeedback(linkError instanceof Error ? linkError.message : "Customer invoice link could not be created.");
    } finally { setDocumentBusy(false); }
  };
  const revokePublicInvoiceLink = async () => {
    if (!invoice || !business?.business_id || !publicLink) return;
    try {
      setDocumentBusy(true); setFeedback("");
      const token = await getStoredAccessToken();
      if (!token) throw new Error("Session expired. Sign in again.");
      const result = await apiRequest<{ revoked: boolean }>(
        `/api/sales/businesses/${encodeURIComponent(business.business_id)}/${encodeURIComponent(invoice.id)}/public-link?data_mode=${mode}`,
        { method: "DELETE" }, token,
      );
      setPublicLink(null); setPublicLinkUrl("");
      setFeedback(result.revoked ? "Public invoice link revoked. It can no longer be opened." : "No active public invoice link was found.");
    } catch (revokeError) {
      setFeedback(revokeError instanceof Error ? revokeError.message : "Invoice link could not be revoked.");
    } finally { setDocumentBusy(false); }
  };
  const viewCustomerInvoice = () => {
    if (publicLink) router.push({ pathname: "/i/[token]", params: { token: publicLink.token } });
  };
  const styles = makeStyles(colors);
  const statusLabel = invoice?.status === "cancelled" ? "Cancelled" : invoice?.payment_status === "paid" ? "Settled" : invoice?.payment_status === "partially_paid" ? "Partial" : "Pending";
  const completeGst = invoice?.gst_breakdown_status === "complete";
  const dateLabel = invoice ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(parseInvoiceTimestamp(invoice.created_at)) : "";

  return (
    <SafeAreaView style={styles.screen} edges={["top"]}>
      <View style={[styles.header, { borderBottomColor: colors.border }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={back} hitSlop={8} style={styles.backButton}>
          <MaterialCommunityIcons name="arrow-left" size={22} color={colors.primary} />
        </Pressable>
        <View style={styles.headerCopy}>
          <AppText variant="title">{hinglish ? "Invoice details" : "Invoice details"}</AppText>
          <AppText variant="caption" color={colors.textSecondary}>{invoice?.invoice_number ?? "Sales & Invoices"}</AppText>
        </View>
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {loading ? <Card style={styles.state}><ActivityIndicator color={colors.primary} /><AppText color={colors.textSecondary}>Loading invoice…</AppText></Card> : error ? <Card style={styles.state}><AppText color={colors.danger}>{error}</AppText><Button label="Retry" variant="secondary" onPress={() => void load()} /></Card> : invoice ? <>
          <Card style={styles.card}><AppText variant="title">Invoice document</AppText><Button label={documentBusy ? "Preparing…" : "Preview invoice"} onPress={() => void previewInvoice()} loading={documentBusy} disabled={documentBusy} /><Button label={documentBusy ? "Creating link…" : publicLink ? "Refresh secure invoice link" : "Create secure invoice link"} variant="secondary" onPress={() => void createPublicInvoiceLink()} disabled={documentBusy || !publicInvoiceBaseUrl} />{publicLinkUrl ? <><AppText selectable variant="caption" color={colors.textSecondary}>{publicLinkUrl}</AppText>{publicLink?.expires_at ? <AppText variant="caption" color={colors.textSecondary}>Link expires {new Intl.DateTimeFormat(undefined, { dateStyle: "medium" }).format(new Date(publicLink.expires_at))}.</AppText> : null}<Button label="View customer invoice page" variant="secondary" onPress={viewCustomerInvoice} disabled={documentBusy} /><Button label="Revoke customer invoice link" variant="secondary" onPress={() => void revokePublicInvoiceLink()} disabled={documentBusy} /></> : !publicInvoiceBaseUrl ? <AppText variant="caption" color={colors.textSecondary}>Customer invoice links are not configured for this app build.</AppText> : null}{feedback ? <AppText variant="caption" color={colors.textSecondary}>{feedback}</AppText> : null}</Card>
          <Card style={styles.card}>
            <View style={styles.rowBetween}><AppText variant="headline">#{invoice.invoice_number}</AppText><Badge label={statusLabel} tone={invoice.status === "cancelled" ? "danger" : invoice.payment_status === "paid" ? "success" : "warning"} /></View>
            <AppText variant="caption" color={colors.textSecondary}>{dateLabel}{invoice.customer_snapshot?.name ?? invoice.customer_name ? ` · ${invoice.customer_snapshot?.name ?? invoice.customer_name}` : " · No customer linked"}</AppText>
            {invoice.customer_snapshot?.phone ? <AppText variant="caption" color={colors.textSecondary}>{invoice.customer_snapshot.phone}</AppText> : null}
            {invoice.business_snapshot?.business_name ? <AppText variant="caption" color={colors.textSecondary}>{invoice.business_snapshot.business_name}</AppText> : <AppText variant="caption" color={colors.warning}>Business identity was not saved on this legacy invoice.</AppText>}
            {invoice.is_test_data ? <Badge label="SYNTHETIC TEST" tone="warning" /> : null}
          </Card>

          <Card style={styles.card}>
            <AppText variant="title">Items</AppText>
            {invoice.items.map((item) => <View key={item.product_id} style={styles.item}>
              <View style={styles.rowBetween}><AppText variant="bodySmall" style={styles.itemName}>{item.product_name}</AppText><AppText variant="bodySmall" style={styles.value}>{formatDashboardAmount({ amount: item.total_amount, currency: "INR" })}</AppText></View>
              <AppText variant="caption" color={colors.textSecondary}>{item.quantity} {item.unit} × {formatDashboardAmount({ amount: item.unit_price, currency: "INR" })} · Discount {formatDashboardAmount({ amount: item.discount_amount, currency: "INR" })}</AppText>
              <AppText variant="caption" color={colors.textSecondary}>Taxable {formatDashboardAmount({ amount: item.taxable_value, currency: "INR" })} · GST {item.tax_rate}% ({formatDashboardAmount({ amount: item.tax_amount, currency: "INR" })})</AppText>
              {completeGst && item.gst_components ? <AppText variant="caption" color={colors.textSecondary}>{item.gst_components.tax_type === "igst" ? `IGST ${item.gst_components.igst_rate}% · ${formatDashboardAmount({ amount: item.gst_components.igst_amount, currency: "INR" })}` : item.gst_components.tax_type === "cgst_sgst" ? `CGST ${item.gst_components.cgst_rate}% · ${formatDashboardAmount({ amount: item.gst_components.cgst_amount, currency: "INR" })}  |  SGST ${item.gst_components.sgst_rate}% · ${formatDashboardAmount({ amount: item.gst_components.sgst_amount, currency: "INR" })}` : "Zero tax"}</AppText> : item.tax_rate > 0 ? <AppText variant="caption" color={colors.muted}>GST component split unavailable</AppText> : null}
              {canManageReturns && invoice.status === "completed" ? <View style={styles.returnQuantityRow}>
                <AppText variant="caption" color={colors.textSecondary}>Returnable: {Math.max(0, item.quantity - (item.returned_quantity || 0))} {item.unit}</AppText>
                <TextInput
                  accessibilityLabel={`Return quantity for ${item.product_name}`}
                  keyboardType="decimal-pad"
                  value={returnQuantities[item.product_id] ?? ""}
                  onChangeText={(value) => { returnIdempotencyKey.current = ""; setReturnQuantities((current) => ({ ...current, [item.product_id]: value })); }}
                  placeholder="Return qty"
                  placeholderTextColor={colors.muted}
                  style={styles.quantityInput}
                />
              </View> : null}
            </View>)}
          </Card>

          <Card style={styles.card}>
            <AppText variant="title">Returns & refunds</AppText>
            {returns.length === 0 ? <AppText variant="caption" color={colors.textSecondary}>No returns recorded for this invoice.</AppText> : returns.map((returnItem) => {
              const returnValue = returnItem.items.reduce((sum, item) => sum + item.refund_amount, 0);
              return <View key={returnItem.id} style={styles.returnRecord}>
                <View style={styles.rowBetween}>
                  <AppText variant="bodySmall" style={styles.value}>Return · {new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(parseInvoiceTimestamp(returnItem.created_at))}</AppText>
                  <Badge label={returnItem.refund_status === "pending" ? "Refund pending" : returnItem.refund_status === "processed" ? "Refund recorded" : "Credit applied"} tone={returnItem.refund_status === "pending" ? "warning" : "success"} />
                </View>
                <AppText variant="caption" color={colors.textSecondary}>{returnItem.reason} · {returnItem.total_return_quantity} item(s) · Return value {formatDashboardAmount({ amount: returnValue, currency: "INR" })}</AppText>
                {returnItem.refund_amount > 0 ? <AppText variant="caption" color={colors.textSecondary}>Cash refund due {formatDashboardAmount({ amount: returnItem.refund_amount, currency: "INR" })}{returnItem.refund_payment_method ? ` · ${returnItem.refund_payment_method.replace("_", " ")}` : ""}</AppText> : null}
                {returnItem.is_test_data ? <Badge label="Demo" tone="warning" /> : null}
                {canManageReturns && returnItem.refund_status === "pending" && returnItem.refund_amount > 0 ? <>
                  {refundReturnId === returnItem.id ? <View style={styles.refundForm}>
                    <AppText variant="caption" color={colors.warning}>Only confirm a refund you have already paid manually. This does not transfer money.</AppText>
                    <View style={styles.methods}>{(["cash", "upi", "bank_transfer"] as const).map((method) => <Pressable key={method} accessibilityRole="radio" accessibilityState={{ checked: refundMethod === method }} onPress={() => setRefundMethod(method)} style={[styles.methodOption, { borderColor: refundMethod === method ? colors.primary : colors.border, backgroundColor: refundMethod === method ? colors.primarySoft : colors.surface }]}><AppText variant="caption" color={refundMethod === method ? colors.primary : colors.textSecondary}>{method === "bank_transfer" ? "Bank transfer" : method.toUpperCase()}</AppText></Pressable>)}</View>
                    {refundMethod !== "cash" ? <TextInput accessibilityLabel="Refund transaction reference" value={refundReference} onChangeText={setRefundReference} placeholder="UPI or bank reference *" placeholderTextColor={colors.muted} style={styles.input} maxLength={100} /> : null}
                    <TextInput accessibilityLabel="Refund notes" value={refundNotes} onChangeText={setRefundNotes} placeholder="Notes (optional)" placeholderTextColor={colors.muted} style={styles.input} maxLength={500} />
                    <Button label={refundSaving ? "Saving…" : "Record manual refund"} onPress={() => void recordManualRefund(returnItem)} loading={refundSaving} disabled={refundSaving || (refundMethod !== "cash" && !refundReference.trim())} />
                    <Button label="Cancel" variant="secondary" onPress={() => setRefundReturnId(null)} disabled={refundSaving} />
                  </View> : <Button label="Record a manually completed refund" variant="secondary" onPress={() => { setRefundReturnId(returnItem.id); setReturnFeedback(""); }} />}
                </> : null}
              </View>;
            })}
            {canManageReturns && invoice.status === "completed" && invoice.items.some((item) => item.quantity > (item.returned_quantity || 0)) ? <View style={styles.returnForm}>
              <AppText variant="label">Record a product return</AppText>
              <AppText variant="caption" color={colors.textSecondary}>Enter quantities above. The server uses the saved invoice prices and GST snapshots, updates stock, and applies the credit to the unpaid balance first.</AppText>
              <TextInput
                accessibilityLabel="Return reason"
                value={returnReason}
                onChangeText={(value) => { returnIdempotencyKey.current = ""; setReturnReason(value); }}
                placeholder="Reason for return *"
                placeholderTextColor={colors.muted}
                style={styles.input}
                maxLength={300}
              />
              <Button label={returnSaving ? "Saving return…" : "Save return"} onPress={() => void createReturn()} loading={returnSaving} disabled={returnSaving || !returnReason.trim()} />
            </View> : null}
            {returnFeedback ? <AppText variant="caption" color={returnFeedback.includes("saved") || returnFeedback.includes("recorded") ? colors.success : colors.textSecondary}>{returnFeedback}</AppText> : null}
          </Card>

          <Card style={styles.card}>
            <AppText variant="title">GST and totals</AppText>
            <AmountRow label="Subtotal" value={invoice.subtotal} />
            <AmountRow label="Discount" value={invoice.total_discount} />
            <AmountRow label="Taxable value" value={invoice.taxable_value} />
            <AmountRow label="Total GST" value={invoice.tax_amount} />
            {completeGst && invoice.gst_component_totals ? <>
              <AmountRow label="CGST" value={invoice.gst_component_totals.cgst_amount} />
              <AmountRow label="SGST" value={invoice.gst_component_totals.sgst_amount} />
              <AmountRow label="IGST" value={invoice.gst_component_totals.igst_amount} />
            </> : <AppText variant="caption" color={colors.textSecondary}>Tax components unavailable for this invoice.</AppText>}
            <View style={styles.totalRow}><AppText variant="title">Invoice total</AppText><AppText variant="title">{formatDashboardAmount({ amount: invoice.total_amount, currency: "INR" })}</AppText></View>
          </Card>

          <Card style={styles.card}>
            <AppText variant="title">Payments</AppText>
            <AmountRow label="Recorded paid" value={invoice.amount_paid} />
            <AmountRow label="Outstanding" value={invoice.balance_due} />
            <AppText variant="caption" color={colors.textSecondary}>Invoice method: {invoice.payment_method.replace("_", " ")}</AppText>
            {payments.map((payment) => <View key={payment.id} style={styles.paymentRow}>
              <AppText variant="bodySmall">{formatDashboardAmount({ amount: payment.amount, currency: "INR" })} · {methodLabel[payment.payment_method as PaymentMethod] ?? payment.payment_method}</AppText>
              <AppText variant="caption" color={colors.textSecondary}>{new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: "Asia/Kolkata" }).format(parseInvoiceTimestamp(payment.created_at))} · {payment.payment_source.replace("_", " ")}</AppText>
            </View>)}
            {payments.length === 0 && invoice.amount_paid > 0 ? <AppText variant="caption" color={colors.textSecondary}>This legacy invoice has a recorded paid amount and method snapshot; no individual payment events are stored.</AppText> : null}
            {canRecordPayment && invoice.status === "completed" && invoice.balance_due > 0 ? <>
              <AppText variant="label">Record a payment</AppText>
              <TextInput accessibilityLabel="Payment amount" keyboardType="decimal-pad" value={amount} onChangeText={setAmount} placeholder="Amount" placeholderTextColor={colors.muted} style={styles.input} />
              <View style={styles.methods}>{methods.map((method) => <Pressable key={method} accessibilityRole="radio" accessibilityState={{ checked: paymentMethod === method }} onPress={() => setPaymentMethod(method)} style={[styles.methodOption, { borderColor: paymentMethod === method ? colors.primary : colors.border, backgroundColor: paymentMethod === method ? colors.primarySoft : colors.surface }]}><AppText variant="caption" color={paymentMethod === method ? colors.primary : colors.textSecondary}>{methodLabel[method]}</AppText></Pressable>)}</View>
              <Button label={saving ? "Saving…" : "Record payment"} onPress={() => void recordPayment()} loading={saving} disabled={saving || !amount.trim()} />
              {feedback ? <AppText variant="caption" color={feedback.includes("saved") || feedback.includes("save ho") ? colors.success : colors.textSecondary}>{feedback}</AppText> : null}
            </> : null}
          </Card>
        </> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function AmountRow({ label, value }: { label: string; value: number }) {
  const { colors } = useTheme();
  return <View style={makeStyles(colors).amountRow}><AppText variant="bodySmall" color={colors.textSecondary}>{label}</AppText><AppText variant="bodySmall" style={makeStyles(colors).value}>{formatDashboardAmount({ amount: value, currency: "INR" })}</AppText></View>;
}

function makeStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    header: { minHeight: 58, flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingHorizontal: spacing.lg, borderBottomWidth: StyleSheet.hairlineWidth },
    backButton: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: radius.full },
    headerCopy: { flex: 1, minWidth: 0, gap: spacing.xxs },
    content: { width: "100%", maxWidth: 800, alignSelf: "center", padding: spacing.lg, paddingBottom: spacing.xxxl, gap: spacing.md },
    card: { gap: spacing.md }, state: { minHeight: 120, alignItems: "center", justifyContent: "center", gap: spacing.md },
    rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md },
    item: { gap: spacing.xs, paddingVertical: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
    itemName: { flex: 1, fontWeight: "600" }, value: { fontWeight: "700", fontVariant: ["tabular-nums"] },
    amountRow: { minHeight: 32, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md },
    returnQuantityRow: { minHeight: 42, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.sm },
    quantityInput: { width: 112, minHeight: 40, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, paddingHorizontal: spacing.sm, textAlign: "right", color: colors.text, backgroundColor: colors.surface },
    returnRecord: { gap: spacing.sm, paddingVertical: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
    returnForm: { gap: spacing.sm, paddingTop: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
    refundForm: { gap: spacing.sm, padding: spacing.md, borderRadius: radius.md, backgroundColor: colors.surfaceSecondary },
    totalRow: { marginTop: spacing.sm, paddingTop: spacing.md, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, flexDirection: "row", justifyContent: "space-between", gap: spacing.md },
    paymentRow: { gap: spacing.xxs, paddingVertical: spacing.sm, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
    input: { minHeight: 48, borderWidth: 1, borderColor: colors.borderStrong, borderRadius: radius.md, paddingHorizontal: spacing.md, color: colors.text, backgroundColor: colors.surface },
    methods: { flexDirection: "row", flexWrap: "wrap", gap: spacing.sm },
    methodOption: { minHeight: 40, borderWidth: 1, borderRadius: radius.full, paddingHorizontal: spacing.md, alignItems: "center", justifyContent: "center" },
    imageCapture: { position: "absolute", left: -1200, top: 0, width: 1080 },
  });
}
