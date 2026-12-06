import React, { useEffect, useMemo, useState } from "react";
import { ActivityIndicator, Image, Platform, Pressable, ScrollView, StyleSheet, View, type ImageStyle } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import * as Print from "expo-print";
import { AppText } from "../../components/ui/AppText";
import { apiRequest } from "../../services/api";
import { buildInvoiceHtml, buildWebInvoicePreviewHtml, formatInvoiceMoney } from "../../services/invoices/invoiceDocument";

type PublicInvoice = {
  invoice_number: string;
  invoice_type: string;
  invoice_issued_at: string;
  created_at: string;
  status: "completed" | "cancelled";
  payment_status: "paid" | "partially_paid" | "unpaid";
  business_snapshot?: Record<string, string | null> | null;
  customer_snapshot?: Record<string, string | null> | null;
  customer_name?: string | null;
  items: Array<{
    product_name: string; sku?: string | null; quantity: number; unit: string; unit_price: number;
    tax_rate: number; discount_amount: number; taxable_value: number; tax_amount: number;
    total_amount: number; gst_components?: { tax_type: string; cgst_rate: number; cgst_amount: number; sgst_rate: number; sgst_amount: number; igst_rate: number; igst_amount: number } | null;
  }>;
  subtotal: number; total_discount: number; taxable_value: number; tax_amount: number;
  total_amount: number; amount_paid: number; balance_due: number;
  gst_breakdown_status: "complete" | "unavailable";
  gst_component_totals?: { cgst_amount: number; sgst_amount: number; igst_amount: number } | null;
  is_test_data: boolean;
  synthetic_data_note?: string | null;
};

function makeInvoiceDocument(invoice: PublicInvoice) {
  return buildInvoiceHtml(invoice, []);
}

function formatDate(value: string): string {
  const date = new Date(/(?:Z|[+-]\d{2}:?\d{2})$/i.test(value) ? value : `${value}Z`);
  return new Intl.DateTimeFormat("en-IN", { dateStyle: "medium", timeZone: "Asia/Kolkata" }).format(date);
}

export default function PublicInvoiceScreen() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const [invoice, setInvoice] = useState<PublicInvoice | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState("");

  useEffect(() => {
    let active = true;
    const value = Array.isArray(token) ? token[0] : token;
    if (!value) { setError("This invoice link is unavailable."); setLoading(false); return; }
    void apiRequest<PublicInvoice>(`/api/public/invoices/${encodeURIComponent(value)}`)
      .then((response) => { if (active) setInvoice(response); })
      .catch(() => { if (active) setError("This invoice link is unavailable or has expired."); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [token]);

  const printInvoice = async () => {
    if (!invoice) return;
    setBusy(true); setFeedback("");
    try {
      const html = makeInvoiceDocument(invoice);
      if (Platform.OS === "web") {
        const preview = window.open("about:blank", "_blank");
        if (!preview) throw new Error("Allow pop-ups to open the invoice print view.");
        preview.opener = null;
        preview.document.open(); preview.document.write(buildWebInvoicePreviewHtml(html)); preview.document.close();
        preview.document.title = `ARTHIQ Invoice ${invoice.invoice_number}`;
      } else {
        await Print.printAsync({ html, width: 595, height: 842 });
      }
    } catch (printError) {
      setFeedback(printError instanceof Error ? printError.message : "Invoice print view could not be opened.");
    } finally { setBusy(false); }
  };

  const dateLabel = useMemo(() => invoice ? formatDate(invoice.invoice_issued_at) : "", [invoice]);
  const qr = invoice?.business_snapshot?.upi_qr_data_uri;
  const businessName = invoice?.business_snapshot?.business_name || "ARTHIQ business";
  const status = invoice?.status === "cancelled" ? "Cancelled" : invoice?.payment_status === "paid" ? "Paid" : invoice?.payment_status === "partially_paid" ? "Partially paid" : "Unpaid";

  return (
    <View style={{ flex: 1 }}>
    <ScrollView style={styles.page} contentContainerStyle={styles.content}>
      <View style={styles.brandRow}>
        {invoice?.business_snapshot?.logo_data_uri ? <Image accessibilityLabel={`${businessName} logo`} source={{ uri: invoice.business_snapshot.logo_data_uri }} style={styles.logo as ImageStyle} /> : <View style={styles.brandMark}><AppText style={styles.brandMarkText}>A</AppText></View>}
        <View style={styles.brandCopy}><AppText style={styles.brand}>{businessName}</AppText><AppText style={styles.tagline}>Business, Made Intelligent.</AppText></View>
        {invoice ? <View style={[styles.statusBadge, invoice.payment_status === "paid" && invoice.status !== "cancelled" ? styles.paid : styles.pending]}><AppText style={styles.statusText}>{status}</AppText></View> : null}
      </View>
      {invoice ? <View style={styles.businessDetails}>{invoice.business_snapshot?.address ? <AppText style={styles.muted}>{invoice.business_snapshot.address}</AppText> : null}{invoice.business_snapshot?.phone || invoice.business_snapshot?.email ? <AppText style={styles.muted}>{[invoice.business_snapshot.phone, invoice.business_snapshot.email].filter(Boolean).join(" · ")}</AppText> : null}{invoice.business_snapshot?.gstin ? <AppText style={styles.muted}>GSTIN {invoice.business_snapshot.gstin}</AppText> : null}</View> : null}
      {loading ? <View style={styles.state}><ActivityIndicator color="#3825d5" /><AppText style={styles.muted}>Loading invoice…</AppText></View> : error ? <View style={styles.state}><MaterialCommunityIcons name="link-off" size={30} color="#6b7280" /><AppText style={styles.errorTitle}>Invoice link unavailable</AppText><AppText style={styles.muted}>{error}</AppText></View> : invoice ? <>
        {invoice.is_test_data ? <View style={styles.synthetic}><AppText style={styles.syntheticText}>Synthetic development invoice · Not a genuine customer transaction</AppText></View> : null}
        <View style={styles.invoiceHeader}><View><AppText style={styles.eyebrow}>INVOICE</AppText><AppText style={styles.invoiceNumber}>#{invoice.invoice_number}</AppText></View><View style={styles.dateBlock}><AppText style={styles.eyebrow}>INVOICE DATE</AppText><AppText style={styles.value}>{dateLabel}</AppText></View></View>
        <View style={styles.section}><AppText style={styles.eyebrow}>BILL TO</AppText><AppText style={styles.customer}>{invoice.customer_snapshot?.name || invoice.customer_name || "Customer"}</AppText>{invoice.customer_snapshot?.phone ? <AppText style={styles.muted}>{invoice.customer_snapshot.phone}</AppText> : null}{invoice.customer_snapshot?.address ? <AppText style={styles.muted}>{invoice.customer_snapshot.address}</AppText> : null}{invoice.customer_snapshot?.gstin ? <AppText style={styles.muted}>GSTIN {invoice.customer_snapshot.gstin}</AppText> : null}</View>
        <View style={styles.itemsCard}><View style={styles.tableHead}><AppText style={[styles.eyebrow, styles.flex]}>ITEM</AppText><AppText style={[styles.eyebrow, styles.qty]}>QTY</AppText><AppText style={[styles.eyebrow, styles.amount]}>TOTAL</AppText></View>
          {invoice.items.map((item, index) => <View key={`${item.product_name}-${index}`} style={styles.itemRow}><View style={styles.flex}><AppText style={styles.itemName}>{item.product_name}</AppText>{item.sku ? <AppText style={styles.mutedSmall}>SKU {item.sku}</AppText> : null}<AppText style={styles.mutedSmall}>Rate {formatInvoiceMoney(item.unit_price)} · Discount {formatInvoiceMoney(item.discount_amount)}</AppText><AppText style={styles.mutedSmall}>Taxable {formatInvoiceMoney(item.taxable_value)} · GST {item.tax_rate}%</AppText>{invoice.gst_breakdown_status === "complete" && item.gst_components ? <AppText style={styles.mutedSmall}>{item.gst_components.tax_type === "igst" ? `IGST ${item.gst_components.igst_rate}% · ${formatInvoiceMoney(item.gst_components.igst_amount)}` : item.gst_components.tax_type === "cgst_sgst" ? `CGST ${item.gst_components.cgst_rate}% · ${formatInvoiceMoney(item.gst_components.cgst_amount)}  |  SGST ${item.gst_components.sgst_rate}% · ${formatInvoiceMoney(item.gst_components.sgst_amount)}` : "Zero tax"}</AppText> : item.tax_rate > 0 ? <AppText style={styles.mutedSmall}>GST component split unavailable</AppText> : null}</View><AppText style={styles.qty}>{item.quantity} {item.unit}</AppText><AppText style={styles.amount}>{formatInvoiceMoney(item.total_amount)}</AppText></View>)}
        </View>
        <View style={styles.summary}><SummaryRow label="Subtotal" value={invoice.subtotal} /><SummaryRow label="Discount" value={invoice.total_discount} /><SummaryRow label="Taxable amount" value={invoice.taxable_value} /><SummaryRow label="Total GST" value={invoice.tax_amount} />
          {invoice.gst_breakdown_status === "complete" && invoice.gst_component_totals ? <><SummaryRow label="CGST" value={invoice.gst_component_totals.cgst_amount} /><SummaryRow label="SGST" value={invoice.gst_component_totals.sgst_amount} /><SummaryRow label="IGST" value={invoice.gst_component_totals.igst_amount} /></> : <AppText style={styles.mutedSmall}>GST component breakdown unavailable for this invoice.</AppText>}
          <View style={styles.totalRow}><AppText style={styles.totalLabel}>Invoice total</AppText><AppText style={styles.totalAmount}>{formatInvoiceMoney(invoice.total_amount)}</AppText></View><SummaryRow label="Received" value={invoice.amount_paid} /><View style={styles.balanceRow}><AppText style={styles.balanceLabel}>Balance due</AppText><AppText style={styles.balanceAmount}>{formatInvoiceMoney(invoice.balance_due)}</AppText></View>
        </View>
        <View style={styles.paymentCard}><AppText style={styles.paymentTitle}>PAYMENT DETAILS</AppText><AppText style={styles.muted}>{invoice.business_snapshot?.payment_instructions || "Verify business payment details before making a payment."}</AppText>{invoice.business_snapshot?.upi_payee_name ? <AppText style={styles.payee}>{invoice.business_snapshot.upi_payee_name}{invoice.business_snapshot.upi_id ? ` · ${invoice.business_snapshot.upi_id}` : ""}</AppText> : null}{qr ? <Image source={{ uri: qr }} style={styles.qr as ImageStyle} resizeMode="contain" /> : null}<AppText style={styles.qrNote}>A scan does not confirm payment. Payment status updates only after the business records a payment.</AppText></View>
        <Pressable accessibilityRole="button" accessibilityLabel="Print or download invoice PDF" onPress={() => void printInvoice()} disabled={busy} style={styles.primaryButton}><MaterialCommunityIcons name="download" size={20} color="#fff" /><AppText style={styles.primaryText}>{busy ? "Preparing…" : "Print / Download PDF"}</AppText></Pressable>
        {feedback ? <AppText style={styles.feedback}>{feedback}</AppText> : null}
        <AppText style={styles.footer}>Thank you for your business.</AppText>
      </> : null}
    </ScrollView>
    </View>
  );
}

function SummaryRow({ label, value }: { label: string; value: number }) {
  return <View style={styles.summaryRow}><AppText style={styles.summaryLabel}>{label}</AppText><AppText style={styles.summaryValue}>{formatInvoiceMoney(value)}</AppText></View>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: "#f2f3f8" }, content: { width: "100%", maxWidth: 820, alignSelf: "center", padding: 18, paddingBottom: 40, gap: 14 },
  brandRow: { backgroundColor: "#fff", borderRadius: 16, padding: 18, flexDirection: "row", alignItems: "center", gap: 12, borderWidth: 1, borderColor: "#e6e8f0" }, brandMark: { width: 46, height: 46, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: "#eeeefe" }, brandMarkText: { color: "#3825d5", fontSize: 25, fontWeight: "800" }, logo: { width: 46, height: 46, borderRadius: 10 }, brandCopy: { flex: 1 }, brand: { color: "#182039", fontSize: 18, fontWeight: "700" }, tagline: { color: "#6b7280", fontSize: 12, marginTop: 3 }, businessDetails: { backgroundColor: "#fff", borderRadius: 12, padding: 14, borderWidth: 1, borderColor: "#e6e8f0", gap: 3 },
  statusBadge: { borderRadius: 22, paddingHorizontal: 11, paddingVertical: 7 }, paid: { backgroundColor: "#dff5ea" }, pending: { backgroundColor: "#fff0da" }, statusText: { color: "#26324c", fontSize: 12, fontWeight: "700" },
  synthetic: { backgroundColor: "#fff2d4", borderRadius: 8, padding: 10 }, syntheticText: { color: "#775500", fontSize: 12, fontWeight: "600" },
  invoiceHeader: { backgroundColor: "#fff", borderRadius: 16, padding: 18, flexDirection: "row", justifyContent: "space-between", borderWidth: 1, borderColor: "#e6e8f0" }, dateBlock: { alignItems: "flex-end" }, eyebrow: { color: "#68738d", fontSize: 10, fontWeight: "700", letterSpacing: 0.8 }, invoiceNumber: { color: "#182039", fontSize: 19, fontWeight: "800", marginTop: 4 }, value: { color: "#182039", fontSize: 14, fontWeight: "600", marginTop: 5 },
  section: { backgroundColor: "#fff", borderRadius: 16, padding: 18, gap: 5, borderWidth: 1, borderColor: "#e6e8f0" }, customer: { color: "#182039", fontSize: 16, fontWeight: "700", marginTop: 2 }, muted: { color: "#68738d", fontSize: 13, lineHeight: 19 }, mutedSmall: { color: "#68738d", fontSize: 11, marginTop: 3 },
  itemsCard: { backgroundColor: "#fff", borderRadius: 16, paddingHorizontal: 16, borderWidth: 1, borderColor: "#e6e8f0" }, tableHead: { flexDirection: "row", alignItems: "center", paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: "#e6e8f0" }, flex: { flex: 1 }, qty: { width: 74, textAlign: "center", color: "#182039", fontSize: 12 }, amount: { width: 96, textAlign: "right", color: "#182039", fontSize: 12, fontWeight: "600" }, itemRow: { flexDirection: "row", alignItems: "flex-start", paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: "#eff0f5" }, itemName: { color: "#182039", fontSize: 14, fontWeight: "600" },
  summary: { backgroundColor: "#fff", borderRadius: 16, padding: 18, borderWidth: 1, borderColor: "#e6e8f0" }, summaryRow: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 5 }, summaryLabel: { color: "#5c657b", fontSize: 13 }, summaryValue: { color: "#182039", fontSize: 13, fontWeight: "600" }, totalRow: { flexDirection: "row", justifyContent: "space-between", borderTopWidth: 1, borderTopColor: "#dfe2ec", paddingTop: 11, marginTop: 5 }, totalLabel: { color: "#182039", fontSize: 17, fontWeight: "700" }, totalAmount: { color: "#182039", fontSize: 18, fontWeight: "800" }, balanceRow: { flexDirection: "row", justifyContent: "space-between", padding: 11, marginTop: 8, borderRadius: 10, backgroundColor: "#eeefff" }, balanceLabel: { color: "#252c52", fontSize: 14, fontWeight: "700" }, balanceAmount: { color: "#3825d5", fontSize: 15, fontWeight: "800" },
  paymentCard: { backgroundColor: "#eeefff", borderRadius: 16, padding: 18, gap: 8, alignItems: "center" }, paymentTitle: { color: "#3324cf", fontSize: 18, fontWeight: "800", alignSelf: "flex-start" }, payee: { color: "#182039", fontSize: 13, fontWeight: "700" }, qr: { width: 150, height: 150, backgroundColor: "#fff", borderRadius: 12, padding: 8 }, qrNote: { color: "#4d5870", fontSize: 11, textAlign: "center", lineHeight: 16 },
  primaryButton: { minHeight: 50, borderRadius: 12, paddingHorizontal: 16, backgroundColor: "#3825d5", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 }, primaryText: { color: "#fff", fontWeight: "700", fontSize: 14 }, secondaryButton: { minHeight: 48, borderRadius: 12, borderWidth: 1, borderColor: "#c9cbee", backgroundColor: "#fff", flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8 }, secondaryText: { color: "#3825d5", fontWeight: "700" }, feedback: { color: "#5b6070", fontSize: 12, textAlign: "center" }, footer: { color: "#6b7280", fontSize: 12, textAlign: "center", paddingTop: 5 }, state: { minHeight: 220, alignItems: "center", justifyContent: "center", gap: 10, padding: 24, backgroundColor: "#fff", borderRadius: 16 }, errorTitle: { color: "#182039", fontSize: 16, fontWeight: "700" },
});
