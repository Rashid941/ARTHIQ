
import { useCallback, useMemo, useState } from "react";

import {
  calculateGSTEconomics,
  validatePricingInputs,
} from "../src/utils/gstCalculator";

import type {
  GSTSlab,
  PricingCalculationResult,
  ValidationResult,
} from "../src/utils/gstCalculator";

export interface UseGSTEconomicsReturn {
  purchaseCost: string;
  sellingPriceMRP: string;
  gstRate: GSTSlab;

  result: PricingCalculationResult | null;
  validation: ValidationResult;
  calculationError: string | null;

  isValid: boolean;

  setPurchaseCost: (value: string) => void;
  setSellingPriceMRP: (value: string) => void;
  setGstRate: (value: GSTSlab) => void;

  reset: () => void;
}

const DEFAULT_GST_RATE: GSTSlab = 0.18;

export function useGSTEconomics(): UseGSTEconomicsReturn {
  const [purchaseCost, setPurchaseCostState] = useState("");
  const [sellingPriceMRP, setSellingPriceMRPState] = useState("");

  const [gstRate, setGstRateState] =
    useState<GSTSlab>(DEFAULT_GST_RATE);

  const purchaseCostValue = useMemo(
    () =>
      purchaseCost.trim() === ""
        ? undefined
        : Number(purchaseCost),
    [purchaseCost]
  );

  const sellingPriceValue = useMemo(
    () =>
      sellingPriceMRP.trim() === ""
        ? undefined
        : Number(sellingPriceMRP),
    [sellingPriceMRP]
  );

  const validation = useMemo(
    () =>
      validatePricingInputs(
        purchaseCostValue,
        sellingPriceValue,
        gstRate
      ),
    [purchaseCostValue, sellingPriceValue, gstRate]
  );

  const calculation = useMemo(() => {
    if (!validation.isValid) {
      return {
        result: null,
        error: null,
      };
    }

    try {
      const result = calculateGSTEconomics({
        purchaseCost: purchaseCostValue as number,
        sellingPriceMRP: sellingPriceValue as number,
        gstRate,
      });

      return {
        result,
        error: null,
      };
    } catch (error) {
      return {
        result: null,
        error:
          error instanceof Error
            ? error.message
            : "Unable to calculate GST economics.",
      };
    }
  }, [
    validation.isValid,
    purchaseCostValue,
    sellingPriceValue,
    gstRate,
  ]);

  const setPurchaseCost = useCallback((value: string) => {
    setPurchaseCostState(value);
  }, []);

  const setSellingPriceMRP = useCallback((value: string) => {
    setSellingPriceMRPState(value);
  }, []);

  const setGstRate = useCallback((value: GSTSlab) => {
    setGstRateState(value);
  }, []);

  const reset = useCallback(() => {
    setPurchaseCostState("");
    setSellingPriceMRPState("");
    setGstRateState(DEFAULT_GST_RATE);
  }, []);

  return {
    purchaseCost,
    sellingPriceMRP,
    gstRate,

    result: calculation.result,
    validation,
    calculationError: calculation.error,

    isValid: validation.isValid && calculation.result !== null,

    setPurchaseCost,
    setSellingPriceMRP,
    setGstRate,

    reset,
  };
}
