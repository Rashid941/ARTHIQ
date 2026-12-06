
import { useMemo, useState } from "react";
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";

import { useTheme } from "../../contexts/ThemeContext";
import { useGSTEconomics } from "../../hooks/useGSTEconomics";

import {
  calculateGSTEconomics,
} from "../../src/utils/gstCalculator";

import type { GSTSlab } from "../../src/utils/gstCalculator";

const GST_SLABS: GSTSlab[] = [0, 0.05, 0.12, 0.18, 0.28];

const formatCurrency = (value: number | null) => {
  if (value === null || !Number.isFinite(value)) return "N/A";

  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
};

const formatPercentage = (value: number | null) => {
  if (value === null || !Number.isFinite(value)) return "N/A";
  return `${value.toFixed(1)}%`;
};

export default function GSTCalculatorScreen() {
  const router = useRouter();
  const { colors } = useTheme();
  const [isMethodologyVisible, setIsMethodologyVisible] = useState(false);

  const {
    purchaseCost,
    sellingPriceMRP,
    gstRate,
    result,
    validation,
    calculationError,
    setPurchaseCost,
    setSellingPriceMRP,
    setGstRate,
    reset,
  } = useGSTEconomics();

  const styles = createStyles(colors);

  const comparisonRows = useMemo(() => {
    if (
      purchaseCost.trim() === "" ||
      sellingPriceMRP.trim() === "" ||
      !Number.isFinite(Number(purchaseCost)) ||
      !Number.isFinite(Number(sellingPriceMRP)) ||
      !validation.isValid
    ) {
      return null;
    }

    try {
      return GST_SLABS.map((slab) => ({
        slab,
        row: calculateGSTEconomics({
          purchaseCost: Number(purchaseCost),
          sellingPriceMRP: Number(sellingPriceMRP),
          gstRate: slab,
        }),
      }));
    } catch {
      return null;
    }
  }, [purchaseCost, sellingPriceMRP, validation.isValid]);

  const getFieldError = (field: "purchaseCost" | "sellingPriceMRP") => {
    if (
      field === "purchaseCost" && purchaseCost.trim() === ""
    ) {
      return null;
    }

    if (
      field === "sellingPriceMRP" && sellingPriceMRP.trim() === ""
    ) {
      return null;
    }

    return validation.errors.find((error) => error.field === field)?.message;
  };

  const hasInputs =
    purchaseCost.trim() !== "" &&
    sellingPriceMRP.trim() !== "";

  const isNegative = result?.isNegativeMargin ?? false;
  const isBreakEven = result?.isBreakEven ?? false;

  return (
    <SafeAreaView style={styles.container}>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === "ios" ? "padding" : undefined}
      >
        <ScrollView
          contentContainerStyle={styles.content}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          {/* HEADER */}

          <View style={styles.header}>
            <Pressable
              onPress={() => router.back()}
              style={styles.backButton}
            >
              <Text style={styles.backText}>‹ Back</Text>
            </Pressable>

            <Pressable onPress={reset}>
              <Text style={styles.resetText}>Reset</Text>
            </Pressable>
          </View>

          {/* TITLE AND METHODOLOGY INFO */}

          <View style={styles.titleSection}>
            <Text style={styles.eyebrow}>PRICING TOOLS</Text>

            <View style={styles.titleRow}>
              <Text style={styles.title}>GST Calculator</Text>

              <Pressable
                accessibilityRole="button"
                accessibilityLabel="View calculation methodology"
                accessibilityHint="Opens information about GST calculation assumptions and limitations"
                onPress={() => setIsMethodologyVisible(true)}
                style={styles.infoButton}
                hitSlop={8}
              >
                <Text style={styles.infoButtonText}>i</Text>
              </Pressable>
            </View>

            <Text style={styles.subtitle}>
              Understand your product's GST breakdown and pre-tax
              gross margin.
            </Text>
          </View>

          {/* INPUTS */}

          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Product economics</Text>
            <Text style={styles.sectionHint}>Enter amounts in INR</Text>
          </View>

          <View style={styles.card}>
            <Text style={styles.inputLabel}>Purchase Cost</Text>

            <View style={styles.inputContainer}>
              <Text style={styles.currencyPrefix}>₹</Text>
              <TextInput
                value={purchaseCost}
                onChangeText={setPurchaseCost}
                placeholder="e.g. 3500.00"
                placeholderTextColor={colors.muted}
                keyboardType="decimal-pad"
                style={styles.input}
              />
            </View>

            {getFieldError("purchaseCost") ? (
              <Text style={styles.errorText}>
                {getFieldError("purchaseCost")}
              </Text>
            ) : null}

            <Text style={styles.helperText}>
              Assumed purchase cost excluding recoverable input GST.
            </Text>

            <View style={styles.inputDivider} />

            <Text style={styles.inputLabel}>Selling Price (MRP)</Text>

            <View style={styles.inputContainer}>
              <Text style={styles.currencyPrefix}>₹</Text>
              <TextInput
                value={sellingPriceMRP}
                onChangeText={setSellingPriceMRP}
                placeholder="e.g. 4999.00"
                placeholderTextColor={colors.muted}
                keyboardType="decimal-pad"
                style={styles.input}
              />
            </View>

            {getFieldError("sellingPriceMRP") ? (
              <Text style={styles.errorText}>
                {getFieldError("sellingPriceMRP")}
              </Text>
            ) : null}

            <Text style={styles.helperText}>
              MRP is treated as GST-inclusive.
            </Text>
          </View>

          {/* GST SELECTOR */}

          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>GST slab</Text>
            <Text style={styles.sectionHint}>Select applicable rate</Text>
          </View>

          <View style={styles.slabContainer}>
            {GST_SLABS.map((slab) => {
              const selected = gstRate === slab;

              return (
                <Pressable
                  key={slab}
                  onPress={() => setGstRate(slab)}
                  style={[
                    styles.slabButton,
                    selected && styles.slabButtonSelected,
                  ]}
                >
                  <Text
                    style={[
                      styles.slabText,
                      selected && styles.slabTextSelected,
                    ]}
                  >
                    {Math.round(slab * 100)}%
                  </Text>
                </Pressable>
              );
            })}
          </View>

          {/* RESULTS */}

          <View style={styles.sectionHeader}>
            <Text style={styles.sectionTitle}>Calculation results</Text>
            <Text style={styles.sectionHint}>Live estimates</Text>
          </View>

          {!hasInputs ? (
            <View style={styles.emptyCard}>
              <Text style={styles.emptyTitle}>
                Enter product details
              </Text>
              <Text style={styles.emptyText}>
                Add purchase cost and selling MRP to see your GST
                breakdown and estimated margin.
              </Text>
            </View>
          ) : !validation.isValid ? (
            <View style={styles.errorCard}>
              <Text style={styles.errorTitle}>Check your inputs</Text>
              {validation.errors.map((error, index) => (
                <Text key={`${error.field}-${index}`} style={styles.errorText}>
                  • {error.message}
                </Text>
              ))}
            </View>
          ) : calculationError ? (
            <View style={styles.errorCard}>
              <Text style={styles.errorText}>{calculationError}</Text>
            </View>
          ) : result ? (
            <>
              <View style={styles.resultHero}>
                <Text style={styles.resultLabel}>
                  PRE-TAX GROSS MARGIN
                </Text>

                <Text
                  style={[
                    styles.resultAmount,
                    {
                      color: isNegative
                        ? colors.danger
                        : colors.success,
                    },
                  ]}
                >
                  {formatCurrency(result.preTaxGrossMargin)}
                </Text>

                <View
                  style={[
                    styles.statusBadge,
                    {
                      backgroundColor: isNegative
                        ? colors.danger + "18"
                        : isBreakEven
                          ? colors.warning + "18"
                          : colors.success + "18",
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.statusText,
                      {
                        color: isNegative
                          ? colors.danger
                          : isBreakEven
                            ? colors.warning
                            : colors.success,
                      },
                    ]}
                  >
                    {isNegative
                      ? "Below break-even"
                      : isBreakEven
                        ? "Break-even"
                        : "Positive margin"}
                  </Text>
                </View>

                <Text style={styles.resultDisclaimer}>
                  Not net profit. Excludes operating expenses and
                  other business costs.
                </Text>
              </View>

              <View style={styles.metricsGrid}>
                <View style={styles.metricCard}>
                  <Text style={styles.metricLabel}>Margin %</Text>
                  <Text style={styles.metricValue}>
                    {formatPercentage(result.marginPercentage)}
                  </Text>
                </View>

                <View style={styles.metricCard}>
                  <Text style={styles.metricLabel}>Markup %</Text>
                  <Text style={styles.metricValue}>
                    {formatPercentage(result.markupPercentage)}
                  </Text>
                </View>
              </View>

              {/* GST BREAKDOWN */}

              <View style={styles.card}>
                <Text style={styles.cardTitle}>GST breakdown</Text>

                <ResultRow
                  label="Selling MRP"
                  value={formatCurrency(Number(sellingPriceMRP))}
                  styles={styles}
                />

                <ResultRow
                  label="Taxable value"
                  value={formatCurrency(result.taxableValue)}
                  styles={styles}
                />

                <View style={styles.inputDivider} />

                <ResultRow
                  label={`Total GST (${Math.round(gstRate * 100)}%)`}
                  value={formatCurrency(result.totalGST)}
                  styles={styles}
                  strong
                />

                <ResultRow
                  label="CGST"
                  value={formatCurrency(result.cgst)}
                  styles={styles}
                />

                <ResultRow
                  label="SGST"
                  value={formatCurrency(result.sgst)}
                  styles={styles}
                />

                <View style={styles.inputDivider} />

                <ResultRow
                  label="Purchase cost"
                  value={formatCurrency(Number(purchaseCost))}
                  styles={styles}
                />

                <ResultRow
                  label="Pre-tax gross margin"
                  value={formatCurrency(result.preTaxGrossMargin)}
                  styles={styles}
                  strong
                />
              </View>

              {/* ALL GST SLAB COMPARISON */}

              {comparisonRows ? (
                <View style={styles.card}>
                  <Text style={styles.cardTitle}>
                    GST slab comparison
                  </Text>

                  <Text style={styles.comparisonSubtitle}>
                    Same purchase cost and MRP across all supported
                    slabs.
                  </Text>

                  <View style={styles.tableHeader}>
                    <Text style={[styles.tableHeading, styles.tableRate]}>
                      GST
                    </Text>
                    <Text style={[styles.tableHeading, styles.tableValue]}>
                      Taxable
                    </Text>
                    <Text style={[styles.tableHeading, styles.tableValue]}>
                      GST
                    </Text>
                    <Text style={[styles.tableHeading, styles.tableValue]}>
                      Margin
                    </Text>
                  </View>

                  {comparisonRows.map(({ slab, row }) => {
                    const selected = gstRate === slab;

                    return (
                      <View
                        key={slab}
                        style={[
                          styles.tableRow,
                          selected && styles.selectedTableRow,
                        ]}
                      >
                        <Text style={[styles.tableCell, styles.tableRate]}>
                          {Math.round(slab * 100)}%
                        </Text>

                        <Text style={[styles.tableCell, styles.tableValue]}>
                          {row.taxableValue.toFixed(2)}
                        </Text>

                        <Text style={[styles.tableCell, styles.tableValue]}>
                          {row.totalGST.toFixed(2)}
                        </Text>

                        <Text
                          style={[
                            styles.tableCell,
                            styles.tableValue,
                            {
                              color: row.isNegativeMargin
                                ? colors.danger
                                : colors.success,
                            },
                          ]}
                        >
                          {row.preTaxGrossMargin.toFixed(2)}
                        </Text>
                      </View>
                    );
                  })}
                </View>
              ) : null}
            </>
          ) : null}

          {/* FOOTER */}

          <View style={styles.footer}>
            <Text style={styles.footerText}>
              ARTHIQ · BUSINESS, MADE INTELLIGENT.
            </Text>
          </View>

          {/* CALCULATION METHODOLOGY MODAL */}

          <Modal
            visible={isMethodologyVisible}
            transparent
            animationType="fade"
            statusBarTranslucent
            onRequestClose={() => setIsMethodologyVisible(false)}
          >
            <Pressable
              style={styles.modalOverlay}
              onPress={() => setIsMethodologyVisible(false)}
            >
              <Pressable
                style={styles.modalSheet}
                onPress={(event) => event.stopPropagation()}
              >
                <View style={styles.modalHeader}>
                  <Text style={styles.modalTitle}>
                    Calculation methodology
                  </Text>

                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel="Close methodology information"
                    onPress={() => setIsMethodologyVisible(false)}
                    style={styles.modalCloseButton}
                    hitSlop={8}
                  >
                    <Text style={styles.modalCloseText}>×</Text>
                  </Pressable>
                </View>

                <Text style={styles.modalBody}>
                  MRP is assumed GST-inclusive. Taxable value is derived
                  by reversing the selected GST rate. Margin is calculated
                  against purchase cost before tax.
                </Text>

                <Text style={styles.modalBody}>
                  These are frontend-derived informational estimates,
                  not backend predictions, audited accounts or validated
                  causal model outputs. The selected GST rate must be
                  verified against the product's applicable HSN and GST
                  rules. Input tax credit eligibility is not determined
                  by this calculator.
                </Text>

                <Text style={styles.modalFooter}>
                  FRONTEND-DERIVED INFORMATIONAL ESTIMATES
                </Text>
              </Pressable>
            </Pressable>
          </Modal>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function ResultRow({
  label,
  value,
  styles,
  strong = false,
}: {
  label: string;
  value: string;
  styles: ReturnType<typeof createStyles>;
  strong?: boolean;
}) {
  return (
    <View style={styles.resultRow}>
      <Text
        style={[
          styles.rowLabel,
          strong && styles.rowLabelStrong,
        ]}
      >
        {label}
      </Text>

      <Text
        style={[
          styles.rowValue,
          strong && styles.rowValueStrong,
        ]}
      >
        {value}
      </Text>
    </View>
  );
}

function createStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background,
    },
    content: {
      paddingHorizontal: 21,
      paddingTop: 12,
      paddingBottom: 40,
    },
    header: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      marginBottom: 27,
    },
    backButton: {
      paddingVertical: 8,
      paddingRight: 15,
    },
    backText: {
      color: colors.primary,
      fontSize: 14,
      fontWeight: "700",
    },
    resetText: {
      color: colors.textSecondary,
      fontSize: 13,
      fontWeight: "600",
    },
    titleSection: {
      marginBottom: 24,
    },
    eyebrow: {
      color: colors.primary,
      fontSize: 10,
      fontWeight: "800",
      letterSpacing: 2,
      marginBottom: 9,
    },
    titleRow: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
    },
    title: {
      color: colors.text,
      fontSize: 29,
      fontWeight: "800",
      letterSpacing: -0.7,
    },
    infoButton: {
      width: 28,
      height: 28,
      borderRadius: 14,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
      alignItems: "center",
      justifyContent: "center",
    },
    infoButtonText: {
      color: colors.primary,
      fontSize: 16,
      fontWeight: "800",
      lineHeight: 20,
    },
    subtitle: {
      color: colors.textSecondary,
      fontSize: 13,
      lineHeight: 20,
      marginTop: 9,
    },
    sectionHeader: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      marginTop: 22,
      marginBottom: 12,
      gap: 8,
    },
    sectionTitle: {
      color: colors.text,
      fontSize: 16,
      fontWeight: "700",
    },
    sectionHint: {
      color: colors.muted,
      fontSize: 10,
    },
    card: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 16,
      padding: 17,
      marginBottom: 12,
    },
    inputLabel: {
      color: colors.text,
      fontSize: 12,
      fontWeight: "700",
      marginBottom: 9,
    },
    inputContainer: {
      flexDirection: "row",
      alignItems: "center",
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 10,
      paddingHorizontal: 13,
      backgroundColor: colors.surfaceSecondary,
    },
    currencyPrefix: {
      color: colors.textSecondary,
      fontSize: 17,
      fontWeight: "700",
      marginRight: 8,
    },
    input: {
      flex: 1,
      color: colors.text,
      fontSize: 16,
      paddingVertical: 13,
    },
    helperText: {
      color: colors.muted,
      fontSize: 10,
      lineHeight: 16,
      marginTop: 7,
    },
    errorText: {
      color: colors.danger,
      fontSize: 11,
      marginTop: 6,
    },
    inputDivider: {
      height: 1,
      backgroundColor: colors.border,
      marginVertical: 18,
    },
    slabContainer: {
      flexDirection: "row",
      gap: 7,
    },
    slabButton: {
      flex: 1,
      alignItems: "center",
      justifyContent: "center",
      paddingVertical: 13,
      borderRadius: 10,
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surface,
    },
    slabButtonSelected: {
      borderColor: colors.primary,
      backgroundColor: colors.primarySoft,
    },
    slabText: {
      color: colors.textSecondary,
      fontSize: 12,
      fontWeight: "700",
    },
    slabTextSelected: {
      color: colors.primary,
    },
    emptyCard: {
      padding: 22,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 15,
      backgroundColor: colors.surface,
    },
    emptyTitle: {
      color: colors.text,
      fontSize: 14,
      fontWeight: "700",
    },
    emptyText: {
      color: colors.textSecondary,
      fontSize: 12,
      lineHeight: 19,
      marginTop: 7,
    },
    errorCard: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.danger,
      borderRadius: 13,
      padding: 16,
    },
    errorTitle: {
      color: colors.danger,
      fontSize: 14,
      fontWeight: "700",
      marginBottom: 8,
    },
    resultHero: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 17,
      padding: 20,
      alignItems: "center",
      marginBottom: 12,
    },
    resultLabel: {
      color: colors.textSecondary,
      fontSize: 10,
      fontWeight: "800",
      letterSpacing: 1.3,
    },
    resultAmount: {
      fontSize: 32,
      fontWeight: "800",
      marginTop: 12,
    },
    statusBadge: {
      paddingHorizontal: 13,
      paddingVertical: 7,
      borderRadius: 20,
      marginTop: 11,
    },
    statusText: {
      fontSize: 11,
      fontWeight: "700",
    },
    resultDisclaimer: {
      color: colors.muted,
      fontSize: 10,
      textAlign: "center",
      lineHeight: 15,
      marginTop: 12,
    },
    metricsGrid: {
      flexDirection: "row",
      gap: 11,
      marginBottom: 12,
    },
    metricCard: {
      flex: 1,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 14,
      padding: 16,
    },
    metricLabel: {
      color: colors.textSecondary,
      fontSize: 11,
      fontWeight: "600",
    },
    metricValue: {
      color: colors.text,
      fontSize: 20,
      fontWeight: "800",
      marginTop: 10,
    },
    cardTitle: {
      color: colors.text,
      fontSize: 15,
      fontWeight: "700",
      marginBottom: 14,
    },
    resultRow: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "center",
      paddingVertical: 8,
      gap: 12,
    },
    rowLabel: {
      color: colors.textSecondary,
      fontSize: 12,
      flex: 1,
    },
    rowValue: {
      color: colors.text,
      fontSize: 12,
      fontWeight: "600",
    },
    rowLabelStrong: {
      color: colors.text,
      fontWeight: "700",
    },
    rowValueStrong: {
      fontWeight: "800",
    },
    comparisonSubtitle: {
      color: colors.textSecondary,
      fontSize: 11,
      lineHeight: 17,
      marginTop: -7,
      marginBottom: 14,
    },
    tableHeader: {
      flexDirection: "row",
      paddingBottom: 10,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    tableHeading: {
      color: colors.muted,
      fontSize: 10,
      fontWeight: "700",
    },
    tableRate: {
      width: "15%",
    },
    tableValue: {
      flex: 1,
      textAlign: "right",
    },
    tableRow: {
      flexDirection: "row",
      alignItems: "center",
      paddingVertical: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    selectedTableRow: {
      backgroundColor: colors.primarySoft,
      marginHorizontal: -8,
      paddingHorizontal: 8,
      borderRadius: 7,
    },
    tableCell: {
      color: colors.text,
      fontSize: 10,
      fontWeight: "600",
      fontVariant: ["tabular-nums"],
    },
    modalOverlay: {
      flex: 1,
      backgroundColor: "rgba(0, 0, 0, 0.48)",
      justifyContent: "center",
      alignItems: "center",
      padding: 22,
    },
    modalSheet: {
      width: "100%",
      maxWidth: 480,
      backgroundColor: colors.surface,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: colors.border,
      padding: 20,
      shadowColor: "#000000",
      shadowOffset: { width: 0, height: 8 },
      shadowOpacity: 0.2,
      shadowRadius: 18,
      elevation: 10,
    },
    modalHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 12,
      marginBottom: 15,
    },
    modalTitle: {
      flex: 1,
      color: colors.text,
      fontSize: 17,
      fontWeight: "800",
    },
    modalCloseButton: {
      width: 30,
      height: 30,
      borderRadius: 15,
      backgroundColor: colors.surfaceSecondary,
      alignItems: "center",
      justifyContent: "center",
    },
    modalCloseText: {
      color: colors.textSecondary,
      fontSize: 23,
      lineHeight: 26,
      fontWeight: "500",
    },
    modalBody: {
      color: colors.textSecondary,
      fontSize: 12,
      lineHeight: 19,
      marginBottom: 13,
    },
    modalFooter: {
      color: colors.muted,
      fontSize: 9,
      fontWeight: "800",
      letterSpacing: 0.7,
      lineHeight: 15,
      marginTop: 3,
    },
    footer: {
      alignItems: "center",
      marginTop: 25,
    },
    footerText: {
      color: colors.muted,
      fontSize: 9,
      letterSpacing: 0.7,
    },
  });
}
