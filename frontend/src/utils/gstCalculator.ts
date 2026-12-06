
/**
 * ARTHIQ GST Pricing & Economics Calculator
 *
 * Framework-independent financial calculation engine.
 *
 * Currency convention:
 * - Inputs are rupee amounts with at most 2 decimal places.
 * - Internal monetary calculations use integer paise and rational arithmetic.
 * - Rounding is half away from zero.
 *
 * GST convention:
 * - MRP is GST-inclusive.
 * - Taxable value = MRP / (1 + GST rate).
 * - Total GST = MRP - unrounded taxable value.
 * - CGST receives the lower half of total GST paise.
 * - SGST receives the remaining paise.
 *
 * Margin:
 * - Pre-tax gross margin = unrounded taxable value - purchase cost.
 * - This is not net profit.
 */

export type GSTSlab = 0 | 0.05 | 0.12 | 0.18 | 0.28;

export interface PricingCalculationInput {
  purchaseCost: number;
  sellingPriceMRP: number;
  gstRate: GSTSlab;
}

export interface PricingCalculationResult {
  taxableValue: number;
  totalGST: number;
  cgst: number;
  sgst: number;
  preTaxGrossMargin: number;
  marginPercentage: number | null;
  markupPercentage: number | null;
  isNegativeMargin: boolean;
  isBreakEven: boolean;
  raw: {
    taxableValue: number;
    totalGST: number;
    cgst: number;
    sgst: number;
    preTaxGrossMargin: number;
    marginPercentage: number | null;
    markupPercentage: number | null;
  };
}

export interface ValidationIssue {
  field: "purchaseCost" | "sellingPriceMRP" | "gstRate";
  message: string;
}

export interface ValidationResult {
  isValid: boolean;
  errors: ValidationIssue[];
}

const GST_PERCENT: Record<GSTSlab, bigint> = {
  0: 0n,
  0.05: 5n,
  0.12: 12n,
  0.18: 18n,
  0.28: 28n,
};

const VALID_SLABS: GSTSlab[] = [0, 0.05, 0.12, 0.18, 0.28];

interface DecimalFraction {
  numerator: bigint;
  denominator: bigint;
}

/**
 * Converts a finite JS number's decimal string representation into
 * an exact rational fraction. This avoids using binary floating-point
 * for financial rounding.
 */
function toDecimalFraction(value: number): DecimalFraction {
  if (!Number.isFinite(value)) {
    throw new Error("Value must be a finite number.");
  }

  const source = value.toString().toLowerCase();
  const match = source.match(
    /^([+-]?)(\d+)(?:\.(\d*))?(?:e([+-]?\d+))?$/
  );

  if (!match) {
    throw new Error("Invalid decimal number.");
  }

  const sign = match[1] === "-" ? -1n : 1n;
  const whole = match[2];
  const fraction = match[3] ?? "";
  const exponent = Number(match[4] ?? 0);

  const digits = BigInt(`${whole}${fraction}`);
  const scale = fraction.length - exponent;

  if (scale >= 0) {
    return {
      numerator: sign * digits,
      denominator: 10n ** BigInt(scale),
    };
  }

  return {
    numerator: sign * digits * 10n ** BigInt(-scale),
    denominator: 1n,
  };
}

/**
 * Rounds an exact rational value to an integer.
 * Midpoints are rounded away from zero.
 */
function roundRational(
  numerator: bigint,
  denominator: bigint
): bigint {
  if (denominator <= 0n) {
    throw new Error("Denominator must be positive.");
  }

  const negative = numerator < 0n;
  const absolute = negative ? -numerator : numerator;

  let quotient = absolute / denominator;
  const remainder = absolute % denominator;

  if (remainder * 2n >= denominator) {
    quotient += 1n;
  }

  return negative ? -quotient : quotient;
}

/**
 * Converts a rupee amount to exact integer paise.
 * More than 2 meaningful decimal places are rejected.
 */
function rupeesToPaise(value: number): bigint {
  const fraction = toDecimalFraction(value);
  const scaledNumerator = fraction.numerator * 100n;

  if (scaledNumerator % fraction.denominator !== 0n) {
    throw new Error("Currency values must have at most 2 decimal places.");
  }

  const paise = scaledNumerator / fraction.denominator;

  if (paise < 0n) {
    throw new Error("Negative financial values are not allowed.");
  }

  if (!Number.isSafeInteger(Number(paise))) {
    throw new Error("Currency amount exceeds the supported safe range.");
  }

  return paise;
}

function paiseToRupees(paise: bigint): number {
  return Number(paise) / 100;
}

function rationalPaiseToRupees(
  numerator: bigint,
  denominator: bigint
): number {
  const roundedPaise = roundRational(numerator, denominator);
  return paiseToRupeesForOutput(roundedPaise);
}

function paiseToRupeesForOutput(paise: bigint): number {
  if (!Number.isSafeInteger(Number(paise))) {
    throw new Error("Calculated amount exceeds the supported safe range.");
  }

  return Number(paise) / 100;
}

function percentageFromRatio(
  numerator: bigint,
  denominator: bigint
): number | null {
  if (denominator <= 0n) {
    return null;
  }

  // Percentage to one decimal place:
  // (numerator / denominator) * 100 * 10
  const tenths = roundRational(numerator * 1000n, denominator);
  return Number(tenths) / 10;
}

/**
 * Rounds a rupee amount to 2 decimal places.
 * Uses the decimal representation of the input number.
 */
export function roundCurrency(amount: number): number {
  const fraction = toDecimalFraction(amount);
  const roundedPaise = roundRational(
    fraction.numerator * 100n,
    fraction.denominator
  );

  return paiseToRupeesForOutput(roundedPaise);
}

/**
 * Rounds a percentage to one decimal place.
 */
export function roundPercentage(percent: number): number {
  const fraction = toDecimalFraction(percent);
  const tenths = roundRational(
    fraction.numerator * 10n,
    fraction.denominator
  );

  return Number(tenths) / 10;
}

/**
 * Validates financial inputs before calculation.
 */
export function validatePricingInputs(
  purchaseCost: unknown,
  sellingPriceMRP: unknown,
  gstRate: unknown
): ValidationResult {
  const errors: ValidationIssue[] = [];

  if (
    typeof purchaseCost !== "number" ||
    !Number.isFinite(purchaseCost)
  ) {
    errors.push({
      field: "purchaseCost",
      message: "Purchase cost must be a valid finite number.",
    });
  } else if (purchaseCost < 0) {
    errors.push({
      field: "purchaseCost",
      message: "Purchase cost cannot be negative.",
    });
  } else {
    try {
      rupeesToPaise(purchaseCost);
    } catch (error) {
      errors.push({
        field: "purchaseCost",
        message:
          error instanceof Error
            ? error.message
            : "Invalid purchase cost.",
      });
    }
  }

  if (
    typeof sellingPriceMRP !== "number" ||
    !Number.isFinite(sellingPriceMRP)
  ) {
    errors.push({
      field: "sellingPriceMRP",
      message: "Selling price must be a valid finite number.",
    });
  } else if (sellingPriceMRP < 0) {
    errors.push({
      field: "sellingPriceMRP",
      message: "Selling price cannot be negative.",
    });
  } else {
    try {
      rupeesToPaise(sellingPriceMRP);
    } catch (error) {
      errors.push({
        field: "sellingPriceMRP",
        message:
          error instanceof Error
            ? error.message
            : "Invalid selling price.",
      });
    }
  }

  if (
    typeof gstRate !== "number" ||
    !VALID_SLABS.includes(gstRate as GSTSlab)
  ) {
    errors.push({
      field: "gstRate",
      message: "GST slab must be 0%, 5%, 12%, 18%, or 28%.",
    });
  }

  return {
    isValid: errors.length === 0,
    errors,
  };
}

/**
 * Calculates unit economics for one GST slab.
 */
export function calculateGSTEconomics(
  input: PricingCalculationInput
): PricingCalculationResult {
  const validation = validatePricingInputs(
    input.purchaseCost,
    input.sellingPriceMRP,
    input.gstRate
  );

  if (!validation.isValid) {
    throw new Error(
      validation.errors.map((issue) => issue.message).join(" ")
    );
  }

  const purchaseCostPaise = rupeesToPaise(input.purchaseCost);
  const mrpPaise = rupeesToPaise(input.sellingPriceMRP);

  const ratePercent = GST_PERCENT[input.gstRate];
  const denominator = 100n + ratePercent;

  // Exact reverse-tax extraction in paise.
  const taxableNumerator = mrpPaise * 100n;
  const taxableDenominator = denominator;

  // Exact GST amount in paise before rounding.
  const gstNumerator = mrpPaise * ratePercent;
  const gstDenominator = denominator;

  const taxablePaise = roundRational(
    taxableNumerator,
    taxableDenominator
  );

  const totalGSTPaise = roundRational(
    gstNumerator,
    gstDenominator
  );

  // Consistent lower-half CGST allocation.
  // SGST receives any remaining odd paisa.
  const cgstPaise = totalGSTPaise / 2n;
  const sgstPaise = totalGSTPaise - cgstPaise;

  // Exact pre-tax margin numerator, still in rational paise.
  const marginNumerator =
    taxableNumerator -
    purchaseCostPaise * taxableDenominator;

  const marginDenominator = taxableDenominator;

  const marginPaise = roundRational(
    marginNumerator,
    marginDenominator
  );

  const marginPercentage =
    taxableNumerator > 0n
      ? percentageFromRatio(
          marginNumerator,
          taxableNumerator
        )
      : null;

  const markupPercentage =
    purchaseCostPaise > 0n
      ? percentageFromRatio(
          marginNumerator,
          purchaseCostPaise * marginDenominator
        )
      : null;

  const rawTaxableValue =
    Number(taxableNumerator) /
    Number(taxableDenominator) /
    100;

  const rawTotalGST =
    Number(gstNumerator) /
    Number(gstDenominator) /
    100;

  const rawMargin =
    Number(marginNumerator) /
    Number(marginDenominator) /
    100;

  const rawMarginPercentage =
    taxableNumerator > 0n
      ? (Number(marginNumerator) /
          Number(taxableNumerator)) *
        100
      : null;

  const rawMarkupPercentage =
    purchaseCostPaise > 0n
      ? (Number(marginNumerator) /
          Number(purchaseCostPaise * marginDenominator)) *
        100
      : null;

  return {
    taxableValue: paiseToRupees(taxablePaise),
    totalGST: paiseToRupees(totalGSTPaise),
    cgst: paiseToRupees(cgstPaise),
    sgst: paiseToRupees(sgstPaise),
    preTaxGrossMargin: paiseToRupees(marginPaise),
    marginPercentage,
    markupPercentage,

    // Flags use exact unrounded margin, not display-rounded margin.
    isNegativeMargin: marginNumerator < 0n,
    isBreakEven: marginNumerator === 0n,

    raw: {
      taxableValue: rawTaxableValue,
      totalGST: rawTotalGST,
      cgst: paiseToRupees(cgstPaise),
      sgst: paiseToRupees(sgstPaise),
      preTaxGrossMargin: rawMargin,
      marginPercentage: rawMarginPercentage,
      markupPercentage: rawMarkupPercentage,
    },
  };
}

/**
 * Calculates economics across all standard GST slabs.
 */
export function calculateAllGSTComparisonMatrix(
  purchaseCost: number,
  sellingPriceMRP: number
): Record<
  "0%" | "5%" | "12%" | "18%" | "28%",
  PricingCalculationResult
> {
  return {
    "0%": calculateGSTEconomics({
      purchaseCost,
      sellingPriceMRP,
      gstRate: 0,
    }),
    "5%": calculateGSTEconomics({
      purchaseCost,
      sellingPriceMRP,
      gstRate: 0.05,
    }),
    "12%": calculateGSTEconomics({
      purchaseCost,
      sellingPriceMRP,
      gstRate: 0.12,
    }),
    "18%": calculateGSTEconomics({
      purchaseCost,
      sellingPriceMRP,
      gstRate: 0.18,
    }),
    "28%": calculateGSTEconomics({
      purchaseCost,
      sellingPriceMRP,
      gstRate: 0.28,
    }),
  };
}
