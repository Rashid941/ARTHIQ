
import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from "react-native-svg";

import { useTheme } from "../../contexts/ThemeContext";
import { useLanguage } from "../../contexts/LanguageContext";
import { useAuth } from "../../contexts/AuthContext";
import { useDashboardPresentation } from "../../hooks/useDashboardPresentation";
import { useWindowClass } from "../../hooks/useWindowClass";
import { DashboardHeader } from "../../components/dashboard/DashboardHeader";
import { DashboardContextHeader } from "../../components/dashboard/DashboardContextHeader";
import { QuickOperationsCard } from "../../components/dashboard/QuickOperationsCard";
import { PeriodSelector } from "../../components/dashboard/PeriodSelector";
import { AmountRealizedCard } from "../../components/dashboard/AmountRealizedCard";
import { OutstandingKhataCard } from "../../components/dashboard/OutstandingKhataCard";
import { GstTaxAccruedCard } from "../../components/dashboard/GstTaxAccruedCard";
import { RecentInvoicesCard } from "../../components/dashboard/RecentInvoicesCard";
import {
  resolveDashboardScenario,
  syntheticDashboardRepository,
} from "../../services/dashboard/demoDashboardRepository";
import { dashboardApiRepository } from "../../services/dashboard/dashboardApiRepository";
import { invalidateDashboardCache } from "../../services/dashboard/dashboardCache";
import { createWhatsAppReminderMessage, normalizeWhatsAppPhone } from "../../services/dashboard/whatsappReminder";
import { shareInvoiceReminderImage } from "../../services/dashboard/whatsappReminderShare";
import { getDevelopmentWhatsAppTestRecipient } from "../../services/dashboard/developmentWhatsAppConfig";
import { apiRequest } from "../../services/api";
import { getStoredAccessToken } from "../../services/session";
import { InvoiceShareImage, getInvoiceShareImageHeight } from "../../components/invoices/InvoiceShareImage";
import type { InvoiceDocumentData } from "../../services/invoices/invoiceDocument";
import type {
  DashboardConnectivityStatus,
  DashboardPeriod,
  DashboardPresentation,
} from "../../services/dashboard/types";

interface SalesTrendPoint {
  label: string;
  total_sales: number;
  invoice_count: number;
}

type SalesPeriod = DashboardPeriod;

const copy = {
  en: {
    welcome: "Good morning",
    executive: "EXECUTIVE COCKPIT",
    connected: "SAMPLE DEMO DATA",
    syntheticInvoiceLabel: "SYNTHETIC TEST",
    businessPosition: "Your store's performance at a glance",
    operations: "Quick Operations & Actions",
    operationsHint: "Point of sale, stock audits & alerts",
    sales: "GROSS SALES",
    collected: "AMOUNT REALIZED",
    outstanding: "OUTSTANDING KHATA",
    gst: "GST TAX ACCRUED",
    invoices: "Recent Invoices",
    viewAll: "View All",
    settled: "Settled",
    partial: "Partially paid",
    unpaid: "Pending",
    cancelled: "Cancelled",
    noInvoices: "No invoices recorded yet.",
    invoiceCount: "Settled invoices",
    catalog: "Active catalog SKUs",
    realization: "Collected",
    pendingAccounts: "customer ledgers awaiting settlement",
    unavailable: "Unavailable",
    paidInvoicesLabel: "Paid invoices",
    partialInvoicesLabel: "Partially paid",
    unpaidInvoicesLabel: "Unpaid invoices",
    paymentMethodsUnavailable: "Payment method details unavailable",
    pending: "Pending",
    actionRequired: "Action Required",
    clear: "Clear",
    reminderUnavailable: "WhatsApp reminders unavailable",
    reminderNoInvoice: "No outstanding invoice is available for a reminder.",
    reminderNoPhone: "Customer phone number is not available from the sales API.",
    reminderOpened: "WhatsApp opened. Review the message and press Send there; ARTHIQ has not sent it.",
    reminderFailed: "WhatsApp could not be opened. No message was sent.",
    reminderLabel: "Send WhatsApp Reminder",
    viewLedgers: "View customer ledgers",
    gstSplitUnavailable: "Breakdown unavailable",
    illustrativeGstSplit: "Illustrative split",
    centralGst: "CGST · Central",
    stateGst: "SGST · State",
    combinedStateGst: "CGST + SGST",
    integratedGst: "IGST · Integrated",
    notProvided: "Not recorded",
    gstSplitNote: "Invoice data records total GST only; a tax split is unavailable.",
    gstSplitComplete: "Component amounts reconcile to invoice GST; this is not a compliance certification.",
    gstSplitPartial: "Split available for {covered} of {total} completed invoices; period totals are withheld.",
    gstCoverageSummary: (covered: number, total: number, unavailable: number, percent: string) => total > 0 ? `Coverage: ${covered}/${total} completed invoices (${percent}%). ${unavailable} unavailable.` : "No completed invoices to calculate coverage.",
    gstNoSales: "No completed invoices in the selected period.",
    gstComponentsAvailable: "Components calculated",
    gstCoveragePartial: "Partial coverage",
    gstNoInvoices: "No invoices",
    gstFixtureSplitNote: "Illustrative fixture values; not business records.",
    businessOverview: "Business Overview",
    loading: "Loading your business data...",
    error: "Unable to load dashboard data.",
    retry: "Try again",
    noBusiness: "No business profile is linked to this account.",
    settings: "Settings",
    logout: "Sign out",
    refresh: "Refresh",
    account: "Account",
    email: "Account email",
    lowStock: "Low Stock",
    outOfStock: "Out of stock",
    unitsLeft: "units left",
    noLowStock: "No low-stock products. Inventory looks good.",
    dataNote: "All figures shown are synthetic UI fixtures, not live business activity.",
    paidVsSales: "Paid against invoices created in this period; not payment-date collections.",
    gstFromCompletedSales: "GST total from completed invoices. CGST/SGST split unavailable.",
    totalSales: "Total sales",
    today: "Today",
    last7Days: "7D",
    monthToDate: "MTD",
    salesTrend: "DAILY SALES TREND",
    previousPeriod: "vs previous period",
    noPreviousSales: "No previous-period sales for comparison",
    noSalesInPeriod: "No sales recorded in this period yet.",
    periodLoading: "Updating sales...",
    todayGrossSales: "TODAY'S GROSS SALES",
    sevenDayGrossSales: "LAST 7 DAYS' GROSS SALES",
    monthGrossSales: "MONTH-TO-DATE GROSS SALES",
    previousPeriodShort: "vs previous period",
    noComparisonShort: "No previous-period comparison",
    paidInvoicesShort: "Settled Invoices",
    activeSkusShort: "Active SKUs",
    target: "Target",
    remaining: "remaining",
    achieved: "achieved",
  },
  hinglish: {
    welcome: "Good morning",
    executive: "EXECUTIVE COCKPIT",
    connected: "SAMPLE DEMO DATA",
    syntheticInvoiceLabel: "SYNTHETIC TEST",
    businessPosition: "Your store's performance at a glance",
    operations: "Quick Operations & Actions",
    operationsHint: "POS, stock audits aur alerts",
    sales: "GROSS SALES",
    collected: "AMOUNT REALIZED",
    outstanding: "OUTSTANDING KHATA",
    gst: "GST TAX ACCRUED",
    invoices: "Recent Invoices",
    viewAll: "View All",
    settled: "Settled",
    partial: "Partially paid",
    unpaid: "Pending",
    cancelled: "Cancelled",
    noInvoices: "Abhi koi invoice record nahi hui.",
    invoiceCount: "Settled invoices",
    catalog: "Active catalog SKUs",
    realization: "Collected",
    pendingAccounts: "customer ledgers ka settlement baaki",
    unavailable: "Unavailable",
    paidInvoicesLabel: "Paid invoices",
    partialInvoicesLabel: "Partially paid",
    unpaidInvoicesLabel: "Unpaid invoices",
    paymentMethodsUnavailable: "Payment method details available nahi hain",
    pending: "Pending",
    actionRequired: "Action Required",
    clear: "Clear",
    reminderUnavailable: "WhatsApp reminders unavailable",
    reminderNoInvoice: "Reminder ke liye outstanding invoice available nahi hai.",
    reminderNoPhone: "Sales API mein customer phone number available nahi hai.",
    reminderOpened: "WhatsApp khul gaya. Message review karke wahan Send dabayein; ARTHIQ ne message send nahi kiya.",
    reminderFailed: "WhatsApp nahi khul saka. Koi message send nahi hua.",
    reminderLabel: "Send WhatsApp Reminder",
    viewLedgers: "Customer ledgers dekhein",
    gstSplitUnavailable: "Breakdown unavailable",
    illustrativeGstSplit: "Illustrative split",
    centralGst: "CGST · Central",
    stateGst: "SGST · State",
    combinedStateGst: "CGST + SGST",
    integratedGst: "IGST · Integrated",
    notProvided: "Record nahi hai",
    gstSplitNote: "Invoice data mein total GST hai; CGST/SGST split nahi hai.",
    gstSplitComplete: "Component amounts invoice GST se reconcile hote hain; ye compliance certification nahi hai.",
    gstSplitPartial: "{total} completed invoices mein se {covered} ka split available hai; period total nahi dikhaya ja raha.",
    gstCoverageSummary: (covered: number, total: number, unavailable: number, percent: string) => total > 0 ? `Coverage: ${covered}/${total} invoices (${percent}%). ${unavailable} unavailable.` : "Coverage ke liye koi completed invoice nahi hai.",
    gstNoSales: "Selected period mein koi completed invoice nahi hai.",
    gstComponentsAvailable: "Components calculate hue",
    gstCoveragePartial: "Partial coverage",
    gstNoInvoices: "Invoices nahi hain",
    gstFixtureSplitNote: "Illustrative fixture values; business records nahi.",
    businessOverview: "Business Overview",
    loading: "Business data load ho raha hai...",
    error: "Dashboard data load nahi ho saka.",
    retry: "Dobara try karo",
    noBusiness: "Is account se koi business profile linked nahi hai.",
    settings: "Settings",
    logout: "Sign out",
    refresh: "Refresh",
    account: "Account",
    email: "Account email",
    lowStock: "Low Stock",
    outOfStock: "Stock khatam",
    unitsLeft: "units bache",
    noLowStock: "Koi low-stock product nahi hai.",
    dataNote: "Yeh synthetic UI fixtures hain, live business activity nahi.",
    paidVsSales: "Is period mein bane invoices par paid amount; payment-date collection nahi.",
    gstFromCompletedSales: "Completed invoices ka GST total. CGST/SGST split available nahi hai.",
    totalSales: "Total sales",
    today: "Aaj",
    last7Days: "7D",
    monthToDate: "MTD",
    salesTrend: "DAILY SALES TREND",
    previousPeriod: "pichhle period ke mukable",
    noPreviousSales: "Pichhle period mein sales record nahi hui",
    noSalesInPeriod: "Is period mein abhi sales record nahi hui.",
    periodLoading: "Sales update ho rahi hai...",
    todayGrossSales: "AAJ KI GROSS SALES",
    sevenDayGrossSales: "PICHLE 7 DIN KI GROSS SALES",
    monthGrossSales: "IS MAHINE KI GROSS SALES",
    previousPeriodShort: "pichhle period ke mukable",
    noComparisonShort: "Pichhle period ka comparison available nahi",
    paidInvoicesShort: "Settled invoices",
    activeSkusShort: "Active SKUs",
    target: "Target",
    remaining: "remaining",
    achieved: "achieved",
  },
  hi: {
    welcome: "नमस्कार",
    executive: "एक्जीक्यूटिव डैशबोर्ड",
    connected: "डेमो डेटा",
    syntheticInvoiceLabel: "SYNTHETIC TEST",
    businessPosition: "Your store's performance at a glance",
    operations: "त्वरित ऑपरेशन और कार्य",
    operationsHint: "बिक्री, स्टॉक ऑडिट और अलर्ट",
    sales: "कुल बिक्री",
    collected: "प्राप्त राशि",
    outstanding: "बकाया खाता",
    gst: "कुल GST",
    invoices: "हाल के बिल",
    viewAll: "सभी देखें",
    settled: "भुगतान पूर्ण",
    partial: "आंशिक भुगतान",
    unpaid: "बकाया",
    cancelled: "रद्द",
    noInvoices: "अभी तक कोई बिल दर्ज नहीं हुआ।",
    invoiceCount: "भुगतान किए गए बिल",
    catalog: "सक्रिय उत्पाद",
    realization: "प्राप्त",
    pendingAccounts: "customer ledgers का settlement बाकी",
    unavailable: "उपलब्ध नहीं",
    paidInvoicesLabel: "Paid invoices",
    partialInvoicesLabel: "Partially paid",
    unpaidInvoicesLabel: "Unpaid invoices",
    paymentMethodsUnavailable: "Payment method details उपलब्ध नहीं हैं",
    pending: "Pending",
    actionRequired: "कार्रवाई आवश्यक",
    clear: "Clear",
    reminderUnavailable: "WhatsApp reminders unavailable",
    reminderNoInvoice: "रिमाइंडर के लिए कोई बकाया invoice उपलब्ध नहीं है।",
    reminderNoPhone: "Sales API में customer phone number उपलब्ध नहीं है।",
    reminderOpened: "WhatsApp खुल गया। Message जाँचकर वहीं Send दबाएँ; ARTHIQ ने message नहीं भेजा।",
    reminderFailed: "WhatsApp नहीं खुल सका। कोई message नहीं भेजा गया।",
    reminderLabel: "Send WhatsApp Reminder",
    viewLedgers: "View customer ledgers",
    gstSplitUnavailable: "Breakdown unavailable",
    illustrativeGstSplit: "Illustrative split",
    centralGst: "CGST · Central",
    stateGst: "SGST · State",
    combinedStateGst: "CGST + SGST",
    integratedGst: "IGST · Integrated",
    notProvided: "Darj nahi",
    gstSplitNote: "Invoice record mein sirf total GST hai; CGST/SGST split uplabdh nahi hai.",
    gstSplitComplete: "Component amounts invoice GST से मेल खाते हैं; यह compliance certification नहीं है।",
    gstSplitPartial: "{total} completed invoices में से {covered} का split उपलब्ध है; period total नहीं दिखाया जा रहा।",
    gstCoverageSummary: (covered: number, total: number, unavailable: number, percent: string) => total > 0 ? `कवरेज: ${covered}/${total} invoices (${percent}%)। ${unavailable} unavailable।` : "कवरेज के लिए कोई completed invoice नहीं है।",
    gstNoSales: "चुनी अवधि में कोई completed invoice नहीं है।",
    gstComponentsAvailable: "Components calculated",
    gstCoveragePartial: "Partial coverage",
    gstNoInvoices: "कोई invoice नहीं",
    gstFixtureSplitNote: "Illustrative fixture values; business records nahi.",
    businessOverview: "व्यवसाय विवरण",
    loading: "व्यवसाय डेटा लोड हो रहा है...",
    error: "डैशबोर्ड डेटा लोड नहीं हो सका।",
    retry: "फिर कोशिश करें",
    noBusiness: "इस अकाउंट से कोई बिजनेस प्रोफाइल जुड़ी नहीं है।",
    settings: "सेटिंग्स",
    logout: "साइन आउट",
    refresh: "रिफ्रेश",
    account: "खाता",
    email: "अकाउंट ईमेल",
    lowStock: "कम स्टॉक",
    outOfStock: "स्टॉक खत्म",
    unitsLeft: "यूनिट बाकी",
    noLowStock: "कोई उत्पाद कम स्टॉक में नहीं है।",
    dataNote: "ये synthetic UI fixtures हैं, वास्तविक बिजनेस गतिविधि नहीं।",
    paidVsSales: "इस अवधि में बने invoices पर दर्ज paid राशि; payment-date collection नहीं।",
    gstFromCompletedSales: "Completed invoices ka GST total. CGST/SGST split available nahi hai.",
    totalSales: "कुल बिक्री",
    today: "आज",
    last7Days: "7D",
    monthToDate: "MTD",
    salesTrend: "दैनिक बिक्री",
    previousPeriod: "पिछली अवधि की तुलना में",
    noPreviousSales: "पिछली अवधि में बिक्री दर्ज नहीं हुई",
    noSalesInPeriod: "इस अवधि में अभी बिक्री दर्ज नहीं हुई।",
    periodLoading: "बिक्री अपडेट हो रही है...",
    todayGrossSales: "आज की कुल बिक्री",
    sevenDayGrossSales: "पिछले 7 दिनों की बिक्री",
    monthGrossSales: "इस महीने की कुल बिक्री",
    previousPeriodShort: "पिछली अवधि की तुलना में",
    noComparisonShort: "पिछली अवधि का डेटा उपलब्ध नहीं",
    paidInvoicesShort: "भुगतान किए बिल",
    activeSkusShort: "सक्रिय उत्पाद",
    target: "लक्ष्य",
    remaining: "बाकी",
    achieved: "पूरा हुआ",
  },
};

type LanguageKey = keyof typeof copy;

function getWelcomeGreeting(language: LanguageKey): string {
  const hour = new Date().getHours();

  if (hour >= 5 && hour < 12) {
    return language === "hi" ? "सुप्रभात" : "Good morning";
  }

  if (hour >= 12 && hour < 17) {
    return language === "hi" ? "नमस्कार" : "Good afternoon";
  }

  if (hour >= 17 && hour < 21) {
    return language === "hi" ? "शुभ संध्या" : "Good evening";
  }

  return language === "hi" ? "शुभ रात्रि" : "Good night";
}


interface SalesTrendChartProps {
  points: SalesTrendPoint[];
}

function buildSmoothLinePath(
  coordinates: Array<{ x: number; y: number }>
): string {
  if (coordinates.length === 0) return "";
  if (coordinates.length === 1) {
    const point = coordinates[0];
    return `M ${point.x} ${point.y}`;
  }

  let path = `M ${coordinates[0].x} ${coordinates[0].y}`;

  for (let index = 0; index < coordinates.length - 1; index += 1) {
    const current = coordinates[index];
    const next = coordinates[index + 1];
    const midpointX = (current.x + next.x) / 2;

    path += ` C ${midpointX} ${current.y}, ${midpointX} ${next.y}, ${next.x} ${next.y}`;
  }

  return path;
}

function formatTrendLabel(label: string): string {
  // Hourly API labels are 24-hour values (HH:mm); display them as 12-hour time.
  const timeMatch = /^(\d{1,2}):(\d{2})$/.exec(label);
  if (timeMatch) {
    const hour = Number(timeMatch[1]);
    const minute = timeMatch[2];
    const suffix = hour >= 12 ? "PM" : "AM";
    const hour12 = hour % 12 || 12;
    return `${hour12}:${minute} ${suffix}`;
  }

  // Daily labels are ISO dates; avoid timezone conversion shifting the day.
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(label);
  if (dateMatch) {
    const date = new Date(Number(dateMatch[1]), Number(dateMatch[2]) - 1, Number(dateMatch[3]));
    return date.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  }

  return label;
}

function SalesTrendChart({
  points,
  isDesktopLayout = false,
}: SalesTrendChartProps & { isDesktopLayout?: boolean }) {
  const { colors } = useTheme();
  const [chartWidth, setChartWidth] = useState(0);
  const [selectedIndex, setSelectedIndex] = useState<number | null>(null);
  const chartHeight = 66;
  const horizontalInset = 5;
  const topInset = 7;
  const bottomInset = 7;
  const baselineY = chartHeight - bottomInset;

  const coordinates = useMemo(() => {
    if (chartWidth <= 0 || points.length === 0) return [];

    const maxValue = Math.max(1, ...points.map((point) => point.total_sales || 0));
    const drawableWidth = Math.max(1, chartWidth - horizontalInset * 2);
    const drawableHeight = chartHeight - topInset - bottomInset;

    return points.map((point, index) => {
      const x =
        points.length === 1
          ? chartWidth / 2
          : horizontalInset + (index / (points.length - 1)) * drawableWidth;
      const value = Math.max(0, point.total_sales || 0);
      const y = baselineY - (value / maxValue) * drawableHeight;

      return { x, y, value, label: point.label, invoiceCount: point.invoice_count };
    });
  }, [chartWidth, points]);

  const linePath = useMemo(
    () => buildSmoothLinePath(coordinates),
    [coordinates]
  );

  const areaPath = useMemo(() => {
    if (coordinates.length < 2 || !linePath) return "";
    const first = coordinates[0];
    const last = coordinates[coordinates.length - 1];
    return `${linePath} L ${last.x} ${baselineY} L ${first.x} ${baselineY} Z`;
  }, [coordinates, linePath, baselineY]);

  const selectPointAtX = (x: number) => {
    if (coordinates.length === 0 || chartWidth <= 0) return;
    let nearestIndex = 0;
    let nearestDistance = Number.POSITIVE_INFINITY;
    coordinates.forEach((point, index) => {
      const distance = Math.abs(point.x - x);
      if (distance < nearestDistance) {
        nearestDistance = distance;
        nearestIndex = index;
      }
    });
    setSelectedIndex(nearestIndex);
  };

  const selectedPoint =
    selectedIndex !== null ? coordinates[selectedIndex] : null;

  return (
    <View
      style={[
        chartStyles.container,
        isDesktopLayout && chartStyles.containerDesktop,
      ]}
    >
        <View
        pointerEvents="none"
        style={[
          chartStyles.tooltip,
            { backgroundColor: colors.surface, borderColor: colors.border, shadowColor: colors.text },
          !selectedPoint && chartStyles.tooltipHidden,
        ]}
      >
        <Text style={[chartStyles.tooltipTitle, { color: colors.textSecondary }]}>
          {selectedPoint ? formatTrendLabel(selectedPoint.label) : " "}
        </Text>
        <Text style={[chartStyles.tooltipAmount, { color: colors.text }]}>
          {selectedPoint
            ? `₹${selectedPoint.value.toLocaleString("en-IN", {
                minimumFractionDigits: 2,
                maximumFractionDigits: 2,
              })}`
            : " "}
        </Text>
        <Text style={[chartStyles.tooltipMeta, { color: colors.textSecondary }]}>
          {selectedPoint
            ? `${selectedPoint.invoiceCount} ${
                selectedPoint.invoiceCount === 1 ? "invoice" : "invoices"
              }`
            : " "}
        </Text>
      </View>

      <View
        style={chartStyles.svgWrap}
        onLayout={(event) => {
          const nextWidth = event.nativeEvent.layout.width;
          if (nextWidth > 0 && Math.abs(nextWidth - chartWidth) > 1) {
            setChartWidth(nextWidth);
          }
        }}
        // Capture the gesture while the finger is inside the chart.
        // This prevents the parent ScrollView from stealing the drag and
        // moving the whole screen while the user explores chart points.
        onStartShouldSetResponderCapture={() => true}
        onMoveShouldSetResponderCapture={() => true}
        onResponderGrant={(event) =>
          selectPointAtX(event.nativeEvent.locationX)
        }
        onResponderMove={(event) =>
          selectPointAtX(event.nativeEvent.locationX)
        }
        onResponderRelease={() => setSelectedIndex(null)}
        onResponderTerminate={() => setSelectedIndex(null)}
        onPointerMove={(event) => {
          if (event.nativeEvent.pointerType === "mouse") {
            // React Native's NativePointerEvent type does not expose locationX.
            // On web, offsetX is the pointer position relative to this chart view.
            const pointerEvent = event.nativeEvent as unknown as {
              offsetX?: number;
              locationX?: number;
            };
            const pointerX = pointerEvent.offsetX ?? pointerEvent.locationX;
            if (typeof pointerX === "number") {
              selectPointAtX(pointerX);
            }
          }
        }}
        onPointerLeave={() => setSelectedIndex(null)}
      >
        {chartWidth > 0 ? (
          <Svg width={chartWidth} height={chartHeight} viewBox={`0 0 ${chartWidth} ${chartHeight}`}>
            <Defs>
              <LinearGradient id="salesTrendFill" x1="0" y1="0" x2="0" y2="1">
                <Stop offset="0" stopColor={colors.primary} stopOpacity="0.28" />
                <Stop offset="1" stopColor={colors.primary} stopOpacity="0.015" />
              </LinearGradient>
            </Defs>

            <Path
              d={`M ${horizontalInset} ${baselineY} L ${chartWidth - horizontalInset} ${baselineY}`}
              stroke={colors.border}
              strokeWidth={1}
              fill="none"
            />

            {areaPath ? <Path d={areaPath} fill="url(#salesTrendFill)" /> : null}
            {coordinates.length > 1 ? (
              <Path
                d={linePath}
                stroke={colors.primary}
                strokeWidth={2.6}
                strokeLinecap="round"
                strokeLinejoin="round"
                fill="none"
              />
            ) : null}

            {selectedPoint ? (
              <>
                <Path
                  d={`M ${selectedPoint.x} 0 L ${selectedPoint.x} ${baselineY}`}
                  stroke={colors.primary}
                  strokeWidth={1}
                  strokeDasharray="3 3"
                  opacity={0.45}
                />
                <Circle
                  cx={selectedPoint.x}
                  cy={selectedPoint.y}
                  r={7}
                  fill={colors.primary}
                  opacity={0.15}
                />
                <Circle
                  cx={selectedPoint.x}
                  cy={selectedPoint.y}
                  r={3.5}
                  fill={colors.surface}
                  stroke={colors.primary}
                  strokeWidth={2}
                />
              </>
            ) : coordinates.length === 1 ? (
              <>
                <Circle cx={coordinates[0].x} cy={coordinates[0].y} r={8} fill={colors.primary} opacity={0.12} />
                <Circle cx={coordinates[0].x} cy={coordinates[0].y} r={4} fill={colors.primary} />
              </>
            ) : (
              coordinates.map((point, index) =>
                point.value > 0 && (index === 0 || index === coordinates.length - 1) ? (
                  <Circle
                    key={`${point.label}-${index}`}
                    cx={point.x}
                    cy={point.y}
                    r={3}
                    fill={colors.surface}
                    stroke={colors.primary}
                    strokeWidth={2}
                  />
                ) : null
              )
            )}
          </Svg>
        ) : null}
      </View>
      {/* Interaction hint intentionally removed to keep the sales card clean. */}
    </View>
  );
}

const chartStyles = StyleSheet.create({
  container: {
    width: "100%",
    paddingTop: 48,
    gap: 0,
  },
  containerDesktop: {
    paddingTop: 22,
  },
  svgWrap: {
    width: "100%",
    height: 66,
    overflow: "hidden",
  },
  tooltip: {
    position: "absolute",
    top: 2,
    alignSelf: "center",
    minWidth: 150,
    backgroundColor: "transparent",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "transparent",
    paddingHorizontal: 14,
    paddingVertical: 7,
    alignItems: "center",
    shadowColor: "transparent",
    shadowOpacity: 0.10,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
    elevation: 3,
    zIndex: 10,
  },
  tooltipHidden: {
    opacity: 0,
  },
  tooltipTitle: {
    color: "transparent",
    fontSize: 10,
    fontWeight: "700",
  },
  tooltipAmount: {
    color: "transparent",
    fontSize: 17,
    fontWeight: "700",
    marginTop: 2,
  },
  tooltipMeta: {
    color: "transparent",
    fontSize: 10,
    fontWeight: "600",
    marginTop: 2,
  },
  hint: {
    color: "transparent",
    fontSize: 9,
    textAlign: "center",
    marginTop: 1,
  },
});

export default function DashboardScreen() {
  const router = useRouter();
  const routeParams = useLocalSearchParams<{ dashboardScenario?: string; dashboardSource?: string }>();

  const { colors } = useTheme();
  const { language } = useLanguage();
  const { user } = useAuth();
  const { width: screenWidth } = useWindowDimensions();

  const languageKey = (language as LanguageKey) || "en";
  const text = copy[languageKey] || copy.en;
  const welcomeGreeting = getWelcomeGreeting(languageKey);

  // Fixtures require an explicit development-only URL selection, for example:
  // ?dashboardSource=fixtures&dashboardScenario=populated
  const fixtureMode = __DEV__ && routeParams.dashboardSource === "fixtures";
  const selectedScenario = fixtureMode
    ? resolveDashboardScenario(routeParams.dashboardScenario)
    : "populated";
  const dashboardRepository = fixtureMode ? syntheticDashboardRepository : dashboardApiRepository;
  const [selectedPeriod, setSelectedPeriod] = useState<SalesPeriod>("today");
  const [reminderFeedback, setReminderFeedback] = useState("");
  const [reminderDocument, setReminderDocument] = useState<InvoiceDocumentData | null>(null);
  const [pendingReminderShare, setPendingReminderShare] = useState<{ recipient: string; message: string } | null>(null);
  const [webReminderFile, setWebReminderFile] = useState<{ file: File; recipient: string; message: string } | null>(null);
  const reminderImageRef = useRef<Svg | null>(null);
  const reminderBusy = useRef(false);
  const dashboardRequest = useMemo(
    () => ({ period: selectedPeriod, scenario: selectedScenario, user }),
    [selectedPeriod, selectedScenario, user]
  );
  const { state: dashboardState, reload: loadDashboard } = useDashboardPresentation(
    dashboardRepository,
    dashboardRequest
  );
  const data: DashboardPresentation | null =
    dashboardState.status === "ready" || dashboardState.status === "empty"
      ? dashboardState.data
      : null;
  const isLoading = dashboardState.status === "loading";
  const isRefreshing = dashboardState.status === "ready" || dashboardState.status === "empty"
    ? Boolean(dashboardState.refreshing)
    : false;
  const error = dashboardState.status === "error" ? dashboardState.message : "";
  const business = data?.business ?? dashboardRepository.previewBusiness;
  const gstBreakdownStatus = data?.tax.breakdownStatus ?? (data?.tax.central && data.tax.state ? "complete" : "unavailable");
  const hasFixtureGstSplit = Boolean(fixtureMode && data?.tax.central && data.tax.state);
  const gstBreakdownBadge = hasFixtureGstSplit
    ? text.illustrativeGstSplit
    : gstBreakdownStatus === "complete"
      ? text.gstComponentsAvailable
      : gstBreakdownStatus === "partial"
        ? text.gstCoveragePartial
        : gstBreakdownStatus === "no_sales"
          ? text.gstNoInvoices
          : text.gstSplitUnavailable;
  const gstBreakdownNote = hasFixtureGstSplit
    ? text.gstFixtureSplitNote
    : gstBreakdownStatus === "complete"
      ? text.gstSplitComplete
      : gstBreakdownStatus === "partial"
        ? text.gstSplitPartial
        : gstBreakdownStatus === "no_sales"
          ? text.gstNoSales
          : text.gstSplitNote;
  const gstCoverage = data?.tax.breakdownCoverage;
  const gstCoverageSummary = !fixtureMode && gstCoverage
    && gstCoverage.completedInvoiceCount > 0
    ? text.gstCoverageSummary(
        gstCoverage.coveredInvoiceCount,
        gstCoverage.completedInvoiceCount,
        gstCoverage.unavailableInvoiceCount,
        gstCoverage.completedInvoiceCount > 0
          ? ((gstCoverage.coveredInvoiceCount / gstCoverage.completedInvoiceCount) * 100).toFixed(1)
          : "0.0",
      )
    : undefined;

  // Scale dashboard typography gently on wider browser/tablet layouts while
  // keeping the current Android phone sizing as the minimum.
  const windowClass = useWindowClass();
  const isDesktopLayout = windowClass !== "compact";
  // Keep phone typography unchanged. Scale more visibly on browser/tablet
  // widths so the dashboard does not look like a narrow mobile page.
  // The dashboard card column is capped at 448 px; do not scale typography
  // from the full browser width when the responsive shell has wider gutters.
  const responsiveScale = Math.min(
    Math.max(Math.sqrt(Math.min(screenWidth, 448) / 390), 1),
    1.65
  );
  const styles = useMemo(
    () => createStyles(colors, responsiveScale, isDesktopLayout),
    [colors, responsiveScale, isDesktopLayout]
  );

  const formatCurrency = (value: number) =>
    new Intl.NumberFormat("en-IN", {
      style: "currency",
      currency: "INR",
      maximumFractionDigits: 2,
    }).format(value || 0);

  const connectivityStatus: DashboardConnectivityStatus = fixtureMode
    ? "not-applicable"
    : dashboardState.connectivityStatus ?? (isLoading ? "loading" : error ? "error" : "connected");
  const connectivityLabel = connectivityStatus === "connected"
    ? "API Connected"
    : connectivityStatus === "disconnected"
      ? "Disconnected"
      : connectivityStatus === "error"
        ? "API Error"
        : connectivityStatus === "loading"
          ? "Checking API"
          : "Fixture mode";
  const fixtureReminderInvoice = data?.invoices.find((invoice) =>
    invoice.invoiceStatus === "completed" &&
    invoice.paymentStatus !== "paid" &&
    typeof invoice.balanceDue === "number" &&
    invoice.balanceDue > 0
  );
  const apiReminder = data?.outstanding.customers?.flatMap((customer) =>
    customer.invoices
      .filter((invoice) => invoice.balanceDue > 0 && invoice.paymentStatus !== "paid")
      .map((invoice) => ({ customer, invoice }))
  ).find(({ customer, invoice }) => Boolean(customer.phone) && invoice.isTestData === customer.isTestData);
  const reminderInvoice = fixtureMode
    ? fixtureReminderInvoice
    : apiReminder
      ? {
          id: apiReminder.invoice.saleId,
          invoiceNumber: apiReminder.invoice.invoiceNumber,
          amount: apiReminder.invoice.totalAmount,
          balanceDue: apiReminder.invoice.balanceDue,
          invoiceStatus: "completed" as const,
          paymentStatus: apiReminder.invoice.paymentStatus,
        }
      : undefined;
  const reminderRecipient = fixtureMode
    ? getDevelopmentWhatsAppTestRecipient()
    : apiReminder?.invoice.isTestData
      ? getDevelopmentWhatsAppTestRecipient()
      : apiReminder?.customer.phone ?? undefined;
  const reminderEnabled = Boolean(!fixtureMode && reminderInvoice && reminderRecipient);
  const reminderUnavailableLabel = reminderInvoice ? text.reminderNoPhone : text.reminderNoInvoice;
  const reminderHint = reminderEnabled
    ? `Opens a prefilled reminder for ${reminderInvoice?.invoiceNumber}. Review and send it manually.`
    : reminderInvoice
      ? text.reminderNoPhone
      : text.reminderNoInvoice;

  const handleReminderPress = async () => {
    setReminderFeedback("");
    if (reminderBusy.current || !reminderInvoice || !reminderRecipient) return;
    const recipient = normalizeWhatsAppPhone(reminderRecipient);
    if (!recipient) {
      setReminderFeedback(text.reminderNoPhone);
      return;
    }
    reminderBusy.current = true;
    try {
      const token = await getStoredAccessToken();
      if (!token) throw new Error("Your session expired. Sign in again.");
      const businessId = user?.businesses?.[0]?.business_id;
      if (!businessId) throw new Error("No active business is linked to this account.");
      const invoice = await apiRequest<InvoiceDocumentData>(
        `/api/sales/businesses/${encodeURIComponent(businessId)}/${encodeURIComponent(reminderInvoice.id)}?data_mode=${__DEV__ ? "development" : "business"}`,
        {},
        token,
      );
      if (invoice.is_test_data && !__DEV__) throw new Error("Synthetic invoice reminders are available only in the development app.");
      const message = createWhatsAppReminderMessage({
        invoiceNumber: invoice.invoice_number,
        balanceDue: invoice.balance_due,
        invoiceStatus: "completed",
        paymentStatus: invoice.payment_status as "paid" | "partially_paid" | "unpaid",
      }, invoice.business_snapshot?.business_name || business.name);
      if (!message) {
      setReminderFeedback(text.reminderNoInvoice);
      return;
    }
      setReminderDocument(invoice);
      setPendingReminderShare({ recipient, message });
      setReminderFeedback("Preparing the invoice image and reminder…");
    } catch (shareError) {
      setReminderFeedback(shareError instanceof Error ? shareError.message : text.reminderFailed);
      reminderBusy.current = false;
    }
  };

  useEffect(() => {
    if (!reminderDocument || !pendingReminderShare) return;
    let active = true;
    const prepareAndOpen = async () => {
      try {
        await new Promise<void>((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())));
        const svg = reminderImageRef.current;
        if (!svg) throw new Error("Invoice image could not be prepared. Please try again.");
        const base64 = await new Promise<string>((resolve) => svg.toDataURL(resolve, {
          width: 1080,
          height: getInvoiceShareImageHeight(reminderDocument),
        }));
        const safeNumber = reminderDocument.invoice_number.replace(/[^A-Za-z0-9_-]/g, "_");
        const fileName = `ARTHIQ-${safeNumber}.png`;
        const result = await shareInvoiceReminderImage({
          base64,
          fileName,
          message: pendingReminderShare.message,
          recipient: pendingReminderShare.recipient,
          title: `Payment reminder · ${safeNumber}`,
        });
        if (!active) return;
        if (result.status === "cancelled") {
          setReminderFeedback("Sharing cancelled. No message was sent.");
        } else if (result.status === "fallback") {
          setWebReminderFile({ file: result.file, ...pendingReminderShare });
          setReminderFeedback("This browser cannot share the invoice image and caption together. Use the reminder fallback below.");
        } else {
          setReminderFeedback("WhatsApp opened with the invoice image and reminder caption. Review it and press Send manually; ARTHIQ has not sent it.");
        }
      } catch (shareError) {
        if (active) setReminderFeedback(shareError instanceof Error ? shareError.message : text.reminderFailed);
      } finally {
        reminderBusy.current = false;
        if (active) {
          setPendingReminderShare(null);
          setReminderDocument(null);
        }
      }
    };
    void prepareAndOpen();
    return () => { active = false; };
  }, [pendingReminderShare, reminderDocument, text.reminderFailed]);
  const salesTrendPoints: SalesTrendPoint[] = (data?.sales.trend || []).map(
    (point) => ({
      label: point.label,
      total_sales: point.amount,
      invoice_count: point.invoiceCount,
    })
  );

  const maxTrendSales = Math.max(
    0,
    ...salesTrendPoints.map((point) => point.total_sales || 0)
  );

  const salesChange = data?.sales.comparisonPercent;
  const selectedSalesTarget = data?.sales.target?.amount;
  const hasSalesTarget =
    typeof selectedSalesTarget === "number" &&
    Number.isFinite(selectedSalesTarget) &&
    selectedSalesTarget > 0;
  const salesCardHeading =
    selectedPeriod === "today"
      ? text.todayGrossSales
      : selectedPeriod === "7d"
        ? text.sevenDayGrossSales
        : text.monthGrossSales;

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <DashboardHeader business={business} />
      <ScrollView
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={isLoading || isRefreshing}
            onRefresh={() => { invalidateDashboardCache(); void loadDashboard(); }}
            tintColor={colors.primary}
          />
        }
      >
        {/* ================================================== */}
        {/* MILESTONE 1 — EXECUTIVE OVERVIEW                   */}
        {/* ================================================== */}

        <DashboardContextHeader
          business={business}
          greeting={welcomeGreeting}
          businessPosition={text.businessPosition}
          demoMode={fixtureMode}
          connectivityStatus={connectivityStatus}
          connectivityLabel={connectivityLabel}
        >
          <QuickOperationsCard
            title={text.operations}
            subtitle={text.operationsHint}
            available
            onPress={() => router.push("/(tabs)/inventory")}
          />
        </DashboardContextHeader>

        <PeriodSelector
          period={selectedPeriod}
          onChange={setSelectedPeriod}
          labels={{ today: text.today, sevenDays: text.last7Days, monthToDate: text.monthToDate }}
        />
        {/* BUSINESS DATA */}

        {isLoading && !data ? (
          <View style={styles.loadingCard}>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text style={styles.loadingText}>{text.loading}</Text>
          </View>
        ) : error && !data ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorTitle}>{text.error}</Text>
            <Text style={styles.errorDetail}>{error}</Text>

            <Pressable
              style={styles.retryButton}
              onPress={loadDashboard}
            >
              <Text style={styles.retryText}>{text.retry}</Text>
            </Pressable>
          </View>
        ) : data ? (
          <>
            {error ? (
              <Text style={styles.errorDetail}>{error}</Text>
            ) : null}

            {/* GROSS SALES — COMPACT BUSINESS PERFORMANCE CARD */}

            <View style={styles.salesHeroCard}>
              <View style={styles.salesHeroTopRow}>
                <Text style={styles.salesHeroEyebrow}>
                  {salesCardHeading}
                </Text>

                <View
                  style={[
                    styles.salesChangeBadge,
                    salesChange === null || salesChange === undefined
                      ? styles.salesChangeBadgeNeutral
                      : salesChange >= 0
                        ? styles.salesChangeBadgePositive
                        : styles.salesChangeBadgeNegative,
                  ]}
                >
                  <MaterialCommunityIcons
                    name={
                      salesChange === null || salesChange === undefined
                        ? "minus"
                        : salesChange >= 0
                          ? "trending-up"
                          : "trending-down"
                    }
                    size={13}
                    color={
                      salesChange === null || salesChange === undefined
                        ? colors.textSecondary
                        : salesChange >= 0
                          ? colors.success
                          : colors.danger
                    }
                  />
                  <Text
                    style={[
                      styles.salesChangeText,
                      salesChange === null || salesChange === undefined
                        ? styles.salesChangeTextNeutral
                        : salesChange >= 0
                          ? styles.salesChangeTextPositive
                          : styles.salesChangeTextNegative,
                    ]}
                  >
                    {salesChange === null || salesChange === undefined
                      ? text.noComparisonShort
                      : `${salesChange >= 0 ? "+" : ""}${salesChange.toFixed(1)}% ${text.previousPeriodShort}`}
                  </Text>
                </View>
              </View>

              <View style={styles.salesAmountTargetRow}>
                <Text
                  adjustsFontSizeToFit
                  numberOfLines={1}
                  style={[
                    styles.salesHeroAmount,
                    hasSalesTarget && styles.salesHeroAmountWithTarget,
                  ]}
                >
                  {formatCurrency(data.sales.gross.amount)}
                </Text>

                {hasSalesTarget ? (
                  <View style={styles.salesTargetSide}>
                    <Text style={styles.salesTargetLabel}>
                      {text.target} {formatCurrency(selectedSalesTarget as number)}
                    </Text>
                  </View>
                ) : null}
              </View>

              {salesTrendPoints.length > 0 && maxTrendSales > 0 ? (
                <SalesTrendChart
                  points={salesTrendPoints}
                  isDesktopLayout={isDesktopLayout}
                />
              ) : (
                <Text style={styles.salesChartEmpty}>
                  {text.noSalesInPeriod}
                </Text>
              )}

              <View style={styles.salesHeroFooter}>
                <View style={styles.salesHeroFooterItem}>
                  <MaterialCommunityIcons
                    name="receipt-text-outline"
                    size={16}
                    color={colors.primary}
                  />
                  <Text style={styles.salesHeroFooterText}>
                    {data.sales.settledInvoiceCount} {text.paidInvoicesShort}
                  </Text>
                </View>

                <View style={styles.salesHeroFooterDivider} />

                <View style={styles.salesHeroFooterItem}>
                  <MaterialCommunityIcons
                    name="clipboard-check-outline"
                    size={16}
                    color={colors.primary}
                  />
                  <Text style={styles.salesHeroFooterText}>
                    {data.sales.activeProductCount} {text.activeSkusShort}
                  </Text>
                </View>
              </View>
            </View>

            <AmountRealizedCard
              collection={data.collection}
              invoiceCounts={data.sales.invoiceCounts}
              title={text.collected}
              recordedPaidNote={text.paidVsSales}
              unavailableLabel={text.unavailable}
              realizationLabel={text.realization}
              paidLabel={text.paidInvoicesLabel}
              partialLabel={text.partialInvoicesLabel}
              unpaidLabel={text.unpaidInvoicesLabel}
              paymentMethodsUnavailableLabel={text.paymentMethodsUnavailable}
            />

            <OutstandingKhataCard
              outstanding={data.outstanding}
              invoiceCounts={data.sales.invoiceCounts}
              title={text.outstanding}
              pendingLabel={text.actionRequired}
              clearLabel={text.clear}
              countsLabel={(customerCount) => `${customerCount} ${text.pendingAccounts}`}
              reminderUnavailableLabel={reminderUnavailableLabel}
              reminderLabel={text.reminderLabel}
              reminderEnabled={reminderEnabled}
              reminderHint={reminderHint}
              reminderFeedback={reminderFeedback}
              onReminderPress={() => void handleReminderPress()}
              viewLedgersLabel={text.viewLedgers}
              onViewLedgers={() => router.push({ pathname: "/(tabs)/customers", params: { dataMode: __DEV__ ? "development" : "business" } })}
            />

            <GstTaxAccruedCard
              tax={data.tax}
              title={text.gst}
              splitUnavailableLabel={gstBreakdownBadge}
              centralLabel={text.centralGst}
              stateLabel={text.stateGst}
              integratedLabel={text.integratedGst}
              combinedStateLabel={text.combinedStateGst}
              notProvidedLabel={text.notProvided}
              splitNote={gstBreakdownNote}
              breakdownStatus={fixtureMode && hasFixtureGstSplit ? undefined : data.tax.breakdownStatus}
              breakdownCoverage={data.tax.breakdownCoverage}
              coverageSummary={gstCoverageSummary}
            />

            <RecentInvoicesCard
              invoices={data.invoices}
              totalCount={data.invoiceTotalCount}
              title={text.invoices}
              viewAllLabel={text.viewAll}
              emptyLabel={text.noInvoices}
              testDataLabel={text.syntheticInvoiceLabel}
              paymentStatusLabels={{ paid: text.settled, partial: text.partial, unpaid: text.unpaid, cancelled: text.cancelled }}
              onViewAll={() => router.push("/(tabs)/sales")}
              onOpenInvoice={(invoiceId) => router.push({ pathname: "/invoice-detail", params: { saleId: invoiceId } })}
            />
          </>
        ) : null}
      </ScrollView>
      {reminderDocument ? <View pointerEvents="none" accessibilityElementsHidden style={[styles.reminderImageCapture, { height: getInvoiceShareImageHeight(reminderDocument) }]}>
        <InvoiceShareImage ref={reminderImageRef} invoice={reminderDocument} />
      </View> : null}
      <Modal visible={Boolean(webReminderFile)} transparent animationType="fade" onRequestClose={() => setWebReminderFile(null)}>
        <View style={styles.reminderFallbackBackdrop}>
          <View style={[styles.reminderFallbackCard, { backgroundColor: colors.surface, borderColor: colors.border }]}>
            <Text style={[styles.reminderFallbackTitle, { color: colors.text }]}>Finish WhatsApp reminder</Text>
            <Text style={[styles.reminderFallbackText, { color: colors.textSecondary }]}>This browser cannot hand off the PNG and caption together. Download the invoice image, then attach it in WhatsApp and paste the caption below. Nothing has been sent.</Text>
            <Text selectable style={[styles.reminderFallbackCaption, { color: colors.text }]}>{webReminderFile?.message}</Text>
            <Pressable accessibilityRole="button" style={[styles.reminderFallbackAction, { backgroundColor: colors.primary }]} onPress={() => {
              if (!webReminderFile) return;
              const url = URL.createObjectURL(webReminderFile.file);
              const anchor = document.createElement("a");
              anchor.href = url;
              anchor.download = webReminderFile.file.name;
              anchor.click();
              URL.revokeObjectURL(url);
            }}><Text style={styles.reminderFallbackActionText}>Download invoice PNG</Text></Pressable>
            <Pressable accessibilityRole="button" style={[styles.reminderFallbackAction, { backgroundColor: colors.surfaceSecondary }]} onPress={async () => {
              if (!webReminderFile) return;
              try {
                await navigator.clipboard.writeText(webReminderFile.message);
                setReminderFeedback("Reminder caption copied. Attach the downloaded PNG in WhatsApp; no message was sent.");
                setWebReminderFile(null);
              } catch {
                setReminderFeedback("Select and copy the reminder caption above, then attach the downloaded PNG in WhatsApp. No message was sent.");
              }
            }}><Text style={[styles.reminderFallbackActionText, { color: colors.primary }]}>Copy reminder caption</Text></Pressable>
            <Pressable accessibilityRole="button" onPress={() => setWebReminderFile(null)} style={styles.reminderFallbackCancel}><Text style={{ color: colors.textSecondary }}>Close</Text></Pressable>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function createStyles(
  colors: ReturnType<typeof useTheme>["colors"],
  responsiveScale: number,
  isDesktopLayout: boolean
) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },

    content: {
      width: "100%",
      maxWidth: 448,
      alignSelf: "center",
      paddingHorizontal: 16,
      paddingTop: 12,
      paddingBottom: 30,
      gap: 16,
    },

    comparisonRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 9,
      backgroundColor: colors.surfaceSecondary,
      borderRadius: 10,
      padding: 10,
    },

    comparisonIcon: {
      width: 28,
      height: 28,
      borderRadius: 14,
      backgroundColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
    },

    comparisonCopy: {
      flex: 1,
      gap: 3,
    },

    comparisonValue: {
      color: colors.text,
      fontSize: 10,
      fontWeight: "800",
    },

    comparisonSubtext: {
      color: colors.textSecondary,
      fontSize: 9,
    },

    chartScrollContent: {
      alignItems: "flex-end",
      gap: 8,
      paddingVertical: 5,
      paddingHorizontal: 2,
    },

    chartColumn: {
      width: 42,
      alignItems: "center",
      justifyContent: "flex-end",
      gap: 6,
    },

    chartValue: {
      color: colors.textSecondary,
      fontSize: 8,
      minHeight: 12,
      textAlign: "center",
    },

    chartBarTrack: {
      height: 108,
      width: 22,
      justifyContent: "flex-end",
      alignItems: "center",
    },

    chartBar: {
      width: 18,
      borderRadius: 5,
      minHeight: 3,
    },

    chartDate: {
      color: colors.textSecondary,
      fontSize: 9,
      fontWeight: "700",
    },

    /* GROSS SALES HERO CARD */

    salesHeroCard: {
      backgroundColor: colors.surface,
      borderRadius: 17,
      borderWidth: 1,
      borderColor: colors.border,
      padding: isDesktopLayout ? 18 : 16,
      gap: isDesktopLayout ? 9 : 12,
      shadowColor: colors.text,
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.045,
      shadowRadius: 9,
      elevation: 1,
    },

    salesHeroTopRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 8,
    },

    salesHeroEyebrow: {
      color: colors.textSecondary,
      fontSize: 12 * responsiveScale,
      fontWeight: "500",
      letterSpacing: 0.35,
      flexShrink: 1,
    },

    salesChangeBadge: {
      flexDirection: "row",
      alignItems: "center",
      alignSelf: "flex-start",
      gap: 5,
      borderRadius: 20,
      paddingHorizontal: 9,
      paddingVertical: 5,
      maxWidth: "62%",
    },

    salesChangeBadgePositive: {
      backgroundColor: colors.successSoft,
    },

    salesChangeBadgeNegative: {
      backgroundColor: colors.dangerSoft,
    },

    salesChangeBadgeNeutral: {
      backgroundColor: colors.surfaceSecondary,
    },

    salesChangeText: {
      fontSize: 9 * responsiveScale,
      fontWeight: "600",
      flexShrink: 1,
    },

    salesChangeTextPositive: {
      color: colors.success,
    },

    salesChangeTextNegative: {
      color: colors.danger,
    },

    salesChangeTextNeutral: {
      color: colors.textSecondary,
    },

    salesHeroAmount: {
      color: colors.text,
      fontSize: 36 * responsiveScale,
      lineHeight: 43 * responsiveScale,
      fontWeight: "700",
      letterSpacing: -1.15,
      fontVariant: ["tabular-nums"],
    },

    salesAmountTargetRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
    },

    salesHeroAmountWithTarget: {
      flex: 1,
      fontSize: 32 * responsiveScale,
      lineHeight: 38 * responsiveScale,
      fontWeight: "700",
    },

    salesTargetSide: {
      alignItems: "flex-end",
      justifyContent: "center",
      maxWidth: "42%",
      gap: 4,
    },

    salesTargetLabel: {
      color: colors.textSecondary,
      fontSize: 10 * responsiveScale,
      fontWeight: "600",
      textAlign: "right",
    },

    salesSparklineArea: {
      width: "100%",
      paddingTop: 2,
      gap: 5,
    },

    salesSparklineDates: {
      flexDirection: "row",
      justifyContent: "space-between",
    },

    salesSparklineDate: {
      color: colors.muted,
      fontSize: 8,
      fontWeight: "600",
    },

    salesChartEmpty: {
      color: colors.muted,
      fontSize: 10,
      paddingVertical: 8,
    },

    salesHeroFooter: {
      minHeight: 39,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-around",
      backgroundColor: colors.surfaceSecondary,
      borderRadius: 10,
      paddingHorizontal: 8,
      paddingVertical: 8,
      gap: 6,
    },

    salesHeroFooterItem: {
      flex: 1,
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "center",
      gap: 6,
      minWidth: 0,
    },

    salesHeroFooterText: {
      color: colors.text,
      fontSize: 10 * responsiveScale,
      fontWeight: "700",
      flexShrink: 1,
    },

    salesHeroFooterDivider: {
      width: 3,
      height: 3,
      borderRadius: 2,
      backgroundColor: colors.muted,
    },

    /* LOADING AND ERROR */

    loadingCard: {
      backgroundColor: colors.surface,
      borderRadius: 15,
      padding: 28,
      alignItems: "center",
      gap: 12,
    },

    loadingText: {
      color: colors.textSecondary,
      fontSize: 12,
    },

    errorCard: {
      backgroundColor: colors.surface,
      borderRadius: 15,
      borderWidth: 1,
      borderColor: colors.danger,
      padding: 17,
      gap: 9,
    },

    errorTitle: {
      color: colors.danger,
      fontSize: 14,
      fontWeight: "800",
    },

    errorDetail: {
      color: colors.textSecondary,
      fontSize: 11,
      lineHeight: 16,
    },

    reminderImageCapture: { position: "absolute", left: -1200, top: 0, width: 1080 },
    reminderFallbackBackdrop: { flex: 1, justifyContent: "center", padding: 20, backgroundColor: "rgba(10,14,28,.58)" },
    reminderFallbackCard: { width: "100%", maxWidth: 520, alignSelf: "center", borderWidth: 1, borderRadius: 18, padding: 20, gap: 12 },
    reminderFallbackTitle: { fontSize: 18, fontWeight: "700" },
    reminderFallbackText: { fontSize: 13, lineHeight: 19 },
    reminderFallbackCaption: { maxHeight: 190, padding: 12, borderRadius: 10, backgroundColor: colors.background, fontSize: 13, lineHeight: 19 },
    reminderFallbackAction: { minHeight: 44, borderRadius: 10, alignItems: "center", justifyContent: "center", paddingHorizontal: 14 },
    reminderFallbackActionText: { color: colors.textOnPrimary, fontSize: 14, fontWeight: "700" },
    reminderFallbackCancel: { alignItems: "center", padding: 8 },

    retryButton: {
      alignSelf: "flex-start",
      backgroundColor: colors.primarySoft,
      borderRadius: 9,
      paddingHorizontal: 14,
      paddingVertical: 9,
      marginTop: 5,
    },

    retryText: {
      color: colors.primary,
      fontSize: 11,
      fontWeight: "800",
    },

    emptyContainer: {
      flex: 1,
      justifyContent: "center",
      alignItems: "center",
      padding: 25,
    },

    brand: {
      color: colors.text,
      fontSize: 26,
      fontWeight: "900",
      letterSpacing: 3,
    },

    emptyText: {
      color: colors.textSecondary,
      fontSize: 13,
      textAlign: "center",
      marginTop: 18,
    },
  });
}
