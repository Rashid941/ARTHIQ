
import {
  calculateGSTEconomics,
  calculateAllGSTComparisonMatrix,
  validatePricingInputs,
  roundCurrency,
  roundPercentage,
} from "../gstCalculator";

import type {
  GSTSlab,
  PricingCalculationInput,
} from "../gstCalculator";

describe("ARTHIQ GST Pricing & Economics Calculator", () => {
  describe("Part 1: Standard Benchmark SKU", () => {
    const cost = 22;
    const mrp = 28;

    test("0% GST", () => {
      const result = calculateGSTEconomics({
        purchaseCost: cost,
        sellingPriceMRP: mrp,
        gstRate: 0,
      });

      expect(result.taxableValue).toBe(28);
      expect(result.totalGST).toBe(0);
      expect(result.cgst).toBe(0);
      expect(result.sgst).toBe(0);
      expect(result.preTaxGrossMargin).toBe(6);
      expect(result.marginPercentage).toBe(21.4);
      expect(result.markupPercentage).toBe(27.3);
      expect(result.isNegativeMargin).toBe(false);
      expect(result.isBreakEven).toBe(false);
    });

    test("5% GST — lower-half CGST allocation", () => {
      const result = calculateGSTEconomics({
        purchaseCost: cost,
        sellingPriceMRP: mrp,
        gstRate: 0.05,
      });

      expect(result.taxableValue).toBe(26.67);
      expect(result.totalGST).toBe(1.33);
      expect(result.cgst).toBe(0.66);
      expect(result.sgst).toBe(0.67);
      expect(result.cgst + result.sgst).toBe(result.totalGST);
      expect(result.preTaxGrossMargin).toBe(4.67);
      expect(result.marginPercentage).toBe(17.5);
      expect(result.markupPercentage).toBe(21.2);
    });

    test("12% GST", () => {
      const result = calculateGSTEconomics({
        purchaseCost: cost,
        sellingPriceMRP: mrp,
        gstRate: 0.12,
      });

      expect(result.taxableValue).toBe(25);
      expect(result.totalGST).toBe(3);
      expect(result.cgst).toBe(1.5);
      expect(result.sgst).toBe(1.5);
      expect(result.preTaxGrossMargin).toBe(3);
      expect(result.marginPercentage).toBe(12);
      expect(result.markupPercentage).toBe(13.6);
    });

    test("18% GST — lower-half CGST allocation", () => {
      const result = calculateGSTEconomics({
        purchaseCost: cost,
        sellingPriceMRP: mrp,
        gstRate: 0.18,
      });

      expect(result.taxableValue).toBe(23.73);
      expect(result.totalGST).toBe(4.27);
      expect(result.cgst).toBe(2.13);
      expect(result.sgst).toBe(2.14);
      expect(result.cgst + result.sgst).toBe(result.totalGST);
      expect(result.preTaxGrossMargin).toBe(1.73);
      expect(result.marginPercentage).toBe(7.3);
      expect(result.markupPercentage).toBe(7.9);
    });

    test("28% GST — negative margin benchmark", () => {
      const result = calculateGSTEconomics({
        purchaseCost: cost,
        sellingPriceMRP: mrp,
        gstRate: 0.28,
      });

      expect(result.taxableValue).toBe(21.88);
      expect(result.totalGST).toBe(6.13);
      expect(result.cgst).toBe(3.06);
      expect(result.sgst).toBe(3.07);
      expect(result.cgst + result.sgst).toBe(result.totalGST);
      expect(result.preTaxGrossMargin).toBe(-0.13);
      expect(result.marginPercentage).toBe(-0.6);
      expect(result.markupPercentage).toBe(-0.6);
      expect(result.isNegativeMargin).toBe(true);
    });
  });

  describe("Part 2: High-Value SKU", () => {
    test("₹3,500 cost and ₹4,999 MRP across all GST slabs", () => {
      const matrix = calculateAllGSTComparisonMatrix(3500, 4999);

      expect(matrix["0%"].taxableValue).toBe(4999);
      expect(matrix["0%"].totalGST).toBe(0);
      expect(matrix["0%"].preTaxGrossMargin).toBe(1499);

      expect(matrix["5%"].taxableValue).toBe(4760.95);
      expect(matrix["5%"].totalGST).toBe(238.05);
      expect(matrix["5%"].cgst).toBe(119.02);
      expect(matrix["5%"].sgst).toBe(119.03);
      expect(matrix["5%"].preTaxGrossMargin).toBe(1260.95);

      expect(matrix["12%"].taxableValue).toBe(4463.39);
      expect(matrix["12%"].totalGST).toBe(535.61);
      expect(matrix["12%"].cgst).toBe(267.80);
      expect(matrix["12%"].sgst).toBe(267.81);
      expect(matrix["12%"].preTaxGrossMargin).toBe(963.39);

      expect(matrix["18%"].taxableValue).toBe(4236.44);
      expect(matrix["18%"].totalGST).toBe(762.56);
      expect(matrix["18%"].cgst).toBe(381.28);
      expect(matrix["18%"].sgst).toBe(381.28);
      expect(matrix["18%"].preTaxGrossMargin).toBe(736.44);

      expect(matrix["28%"].taxableValue).toBe(3905.47);
      expect(matrix["28%"].totalGST).toBe(1093.53);
      expect(matrix["28%"].cgst).toBe(546.76);
      expect(matrix["28%"].sgst).toBe(546.77);
      expect(matrix["28%"].preTaxGrossMargin).toBe(405.47);

      Object.values(matrix).forEach((result) => {
        expect(
          Math.round((result.cgst + result.sgst) * 100)
        ).toBe(Math.round(result.totalGST * 100));
      });
    });
  });

  describe("Part 3: Break-Even Thresholds", () => {
    const cost = 3500;

    const scenarios: Array<{
      slab: GSTSlab;
      label: string;
      below: number;
      exact: number;
      above: number;
    }> = [
      { slab: 0, label: "0%", below: 3499.99, exact: 3500, above: 3500.01 },
      { slab: 0.05, label: "5%", below: 3674.99, exact: 3675, above: 3675.01 },
      { slab: 0.12, label: "12%", below: 3919.99, exact: 3920, above: 3920.01 },
      { slab: 0.18, label: "18%", below: 4129.99, exact: 4130, above: 4130.01 },
      { slab: 0.28, label: "28%", below: 4479.99, exact: 4480, above: 4480.01 },
    ];

    scenarios.forEach(({ slab, label, below, exact, above }) => {
      test(`${label}: one paisa below break-even`, () => {
        const result = calculateGSTEconomics({
          purchaseCost: cost,
          sellingPriceMRP: below,
          gstRate: slab,
        });

        expect(result.preTaxGrossMargin).toBe(-0.01);
        expect(result.isNegativeMargin).toBe(true);
        expect(result.isBreakEven).toBe(false);
      });

      test(`${label}: exact break-even`, () => {
        const result = calculateGSTEconomics({
          purchaseCost: cost,
          sellingPriceMRP: exact,
          gstRate: slab,
        });

        expect(result.preTaxGrossMargin).toBe(0);
        expect(result.isNegativeMargin).toBe(false);
        expect(result.isBreakEven).toBe(true);
      });

      test(`${label}: one paisa above break-even`, () => {
        const result = calculateGSTEconomics({
          purchaseCost: cost,
          sellingPriceMRP: above,
          gstRate: slab,
        });

        expect(result.preTaxGrossMargin).toBe(0.01);
        expect(result.isNegativeMargin).toBe(false);
        expect(result.isBreakEven).toBe(false);
      });
    });
  });

  describe("Part 4: Decimal Paise and Micro Values", () => {
    test("Decimal paise input at 18%", () => {
      const result = calculateGSTEconomics({
        purchaseCost: 3500.25,
        sellingPriceMRP: 4999.99,
        gstRate: 0.18,
      });

      expect(result.taxableValue).toBe(4237.28);
      expect(result.totalGST).toBe(762.71);
      expect(result.cgst).toBe(381.35);
      expect(result.sgst).toBe(381.36);
      expect(result.preTaxGrossMargin).toBe(737.03);
      expect(result.marginPercentage).toBe(17.4);
      expect(result.markupPercentage).toBe(21.1);
    });

    test("One-paisa negative margin at 0%", () => {
      const result = calculateGSTEconomics({
        purchaseCost: 3500.50,
        sellingPriceMRP: 3500.49,
        gstRate: 0,
      });

      expect(result.preTaxGrossMargin).toBe(-0.01);
      expect(result.isNegativeMargin).toBe(true);
    });

    test("Micro-value boundary at 5%", () => {
      const result = calculateGSTEconomics({
        purchaseCost: 0.01,
        sellingPriceMRP: 0.02,
        gstRate: 0.05,
      });

      expect(result.taxableValue).toBe(0.02);
      expect(result.totalGST).toBe(0);
      expect(result.cgst).toBe(0);
      expect(result.sgst).toBe(0);
      expect(result.preTaxGrossMargin).toBe(0.01);
      expect(result.marginPercentage).toBe(47.5);
      expect(result.markupPercentage).toBe(90.5);
    });

    test("Rejects more than two meaningful currency decimals", () => {
      const result = validatePricingInputs(10.001, 20, 0.05);
      expect(result.isValid).toBe(false);
      expect(result.errors.some((e) => e.field === "purchaseCost")).toBe(true);
    });
  });

  describe("Part 5: Zero Values and Percentage Safety", () => {
    test("Zero purchase cost returns null markup", () => {
      const result = calculateGSTEconomics({
        purchaseCost: 0,
        sellingPriceMRP: 28,
        gstRate: 0.05,
      });

      expect(result.taxableValue).toBe(26.67);
      expect(result.preTaxGrossMargin).toBe(26.67);
      expect(result.marginPercentage).toBe(100);
      expect(result.markupPercentage).toBeNull();
    });

    test("Zero MRP returns null margin percentage", () => {
      const result = calculateGSTEconomics({
        purchaseCost: 22,
        sellingPriceMRP: 0,
        gstRate: 0.18,
      });

      expect(result.taxableValue).toBe(0);
      expect(result.totalGST).toBe(0);
      expect(result.preTaxGrossMargin).toBe(-22);
      expect(result.marginPercentage).toBeNull();
      expect(result.markupPercentage).toBe(-100);
      expect(result.isNegativeMargin).toBe(true);
    });

    test("Zero cost and zero MRP are both safe", () => {
      const result = calculateGSTEconomics({
        purchaseCost: 0,
        sellingPriceMRP: 0,
        gstRate: 0,
      });

      expect(result.marginPercentage).toBeNull();
      expect(result.markupPercentage).toBeNull();
      expect(result.isBreakEven).toBe(true);
      expect(result.isNegativeMargin).toBe(false);
    });
  });

  describe("Part 6: CGST / SGST Reconciliation", () => {
    test("CGST always receives lower half of odd GST paise", () => {
      const inputs: PricingCalculationInput[] = [
        { purchaseCost: 100, sellingPriceMRP: 105.15, gstRate: 0.05 },
        { purchaseCost: 100, sellingPriceMRP: 112.33, gstRate: 0.12 },
        { purchaseCost: 100, sellingPriceMRP: 118.77, gstRate: 0.18 },
        { purchaseCost: 100, sellingPriceMRP: 128.99, gstRate: 0.28 },
      ];

      inputs.forEach((input) => {
        const result = calculateGSTEconomics(input);
        const totalPaise = Math.round(result.totalGST * 100);
        const cgstPaise = Math.round(result.cgst * 100);
        const sgstPaise = Math.round(result.sgst * 100);

        expect(cgstPaise).toBe(Math.floor(totalPaise / 2));
        expect(sgstPaise).toBe(totalPaise - cgstPaise);
        expect(cgstPaise + sgstPaise).toBe(totalPaise);
      });
    });
  });

  describe("Part 7: Validation and Rounding", () => {
    test("Rejects negative purchase cost", () => {
      expect(validatePricingInputs(-22, 28, 0.18).isValid).toBe(false);
    });

    test("Rejects negative selling price", () => {
      expect(validatePricingInputs(22, -28, 0.18).isValid).toBe(false);
    });

    test("Rejects unsupported GST slab", () => {
      expect(validatePricingInputs(22, 28, 0.25).isValid).toBe(false);
    });

    test("Rejects NaN and Infinity", () => {
      expect(validatePricingInputs(NaN, 28, 0.18).isValid).toBe(false);
      expect(validatePricingInputs(22, Infinity, 0.18).isValid).toBe(false);
    });

    test("Calculation throws for invalid GST slab", () => {
      expect(() =>
        calculateGSTEconomics({
          purchaseCost: 10,
          sellingPriceMRP: 20,
          gstRate: 0.25 as GSTSlab,
        })
      ).toThrow();
    });

    test("Currency rounding uses decimal half-away-from-zero", () => {
      expect(roundCurrency(1.005)).toBe(1.01);
      expect(roundCurrency(-1.005)).toBe(-1.01);
    });

    test("Percentage rounding to one decimal place", () => {
      expect(roundPercentage(21.42857)).toBe(21.4);
      expect(roundPercentage(-0.65)).toBe(-0.7);
    });
  });
});
