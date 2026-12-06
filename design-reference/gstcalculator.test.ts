/**
 * Production Jest Test Suite for ARTHIQ GST Pricing & Economics Calculator
 *
 * CRITICAL EXECUTION NOTICE:
 * These tests must be executed in the actual React Native Expo workspace
 * (e.g. `npm test` or `npx jest gstCalculator.test.ts`) before claiming they pass.
 *
 * Test Coverage:
 * 1. Standard Benchmark SKU (₹22 Cost, ₹28 MRP) across all 5 GST slabs (0%, 5%, 12%, 18%, 28%)
 * 2. High-Value SKU (₹3,500 Cost, ₹4,999 MRP) across all 5 GST slabs
 * 3. Break-even & Negative-Margin Sensitivity Thresholds (M < threshold, M = threshold, M > threshold)
 * 4. Boundary Cases: Zero Purchase Cost, Zero Selling MRP, Extreme Small Currency (₹0.01 / ₹0.02)
 * 5. Deterministic Tax Split & Statutory Reconciliation (CGST + SGST === Total GST exactly)
 * 6. Malformed and Negative Input Validation
 * 7. Division-by-Zero Safety (N/A percentage output verification)
 */

import {
  calculateGSTEconomics,
  calculateAllGSTComparisonMatrix,
  validatePricingInputs,
  roundCurrency,
  roundPercentage,
  GSTSlab,
} from './gstCalculator';

describe('ARTHIQ GST Pricing & Economics Calculator Engine', () => {

  describe('Part 1: Standard Benchmark SKU (Cost: ₹22.00, MRP: ₹28.00)', () => {
    const cost = 22.00;
    const mrp = 28.00;

    test('0% GST Slab Benchmark', () => {
      const result = calculateGSTEconomics({ purchaseCost: cost, sellingPriceMRP: mrp, gstRate: 0 });

      expect(result.taxableValue).toBe(28.00);
      expect(result.totalGST).toBe(0.00);
      expect(result.cgst).toBe(0.00);
      expect(result.sgst).toBe(0.00);
      expect(result.cgst + result.sgst).toBe(result.totalGST);
      expect(result.preTaxGrossMargin).toBe(6.00);
      expect(result.marginPercentage).toBe(21.4);
      expect(result.markupPercentage).toBe(27.3);
      expect(result.isNegativeMargin).toBe(false);
      expect(result.isBreakEven).toBe(false);
    });

    test('5% GST Slab Benchmark', () => {
      const result = calculateGSTEconomics({ purchaseCost: cost, sellingPriceMRP: mrp, gstRate: 0.05 });

      expect(result.taxableValue).toBe(26.67);
      expect(result.totalGST).toBe(1.33);
      expect(result.cgst).toBe(0.67);
      expect(result.sgst).toBe(0.66);
      expect(result.cgst + result.sgst).toBe(1.33);
      expect(result.preTaxGrossMargin).toBe(4.67);
      expect(result.marginPercentage).toBe(17.5);
      expect(result.markupPercentage).toBe(21.2);
      expect(result.isNegativeMargin).toBe(false);
    });

    test('12% GST Slab Benchmark', () => {
      const result = calculateGSTEconomics({ purchaseCost: cost, sellingPriceMRP: mrp, gstRate: 0.12 });

      expect(result.taxableValue).toBe(25.00);
      expect(result.totalGST).toBe(3.00);
      expect(result.cgst).toBe(1.50);
      expect(result.sgst).toBe(1.50);
      expect(result.cgst + result.sgst).toBe(3.00);
      expect(result.preTaxGrossMargin).toBe(3.00);
      expect(result.marginPercentage).toBe(12.0);
      expect(result.markupPercentage).toBe(13.6);
      expect(result.isNegativeMargin).toBe(false);
    });

    test('18% GST Slab Benchmark', () => {
      const result = calculateGSTEconomics({ purchaseCost: cost, sellingPriceMRP: mrp, gstRate: 0.18 });

      expect(result.taxableValue).toBe(23.73);
      expect(result.totalGST).toBe(4.27);
      expect(result.cgst).toBe(2.14);
      expect(result.sgst).toBe(2.13);
      expect(result.cgst + result.sgst).toBe(4.27);
      expect(result.preTaxGrossMargin).toBe(1.73);
      expect(result.marginPercentage).toBe(7.3);
      expect(result.markupPercentage).toBe(7.9);
      expect(result.isNegativeMargin).toBe(false);
    });

    test('28% GST Slab Benchmark with 1-Paisa Allocation & Inversion', () => {
      const result = calculateGSTEconomics({ purchaseCost: cost, sellingPriceMRP: mrp, gstRate: 0.28 });

      expect(result.taxableValue).toBe(21.88);
      expect(result.totalGST).toBe(6.13);
      expect(result.cgst).toBe(3.06);
      expect(result.sgst).toBe(3.07);
      expect(result.cgst + result.sgst).toBe(6.13);
      expect(result.preTaxGrossMargin).toBe(-0.13);
      expect(result.marginPercentage).toBe(-0.6);
      expect(result.markupPercentage).toBe(-0.6);
      expect(result.isNegativeMargin).toBe(true);
    });
  });

  describe('Part 2: TEST 1 — High-Value SKU (Cost: ₹3,500.00, MRP: ₹4,999.00)', () => {
    const cost = 3500.00;
    const mrp = 4999.00;

    test('High-Value SKU across all 5 slabs matches deterministic accounting expectations', () => {
      const matrix = calculateAllGSTComparisonMatrix(cost, mrp);

      // 0% Slab
      expect(matrix['0%'].taxableValue).toBe(4999.00);
      expect(matrix['0%'].totalGST).toBe(0.00);
      expect(matrix['0%'].cgst).toBe(0.00);
      expect(matrix['0%'].sgst).toBe(0.00);
      expect(matrix['0%'].preTaxGrossMargin).toBe(1499.00);

      // 5% Slab
      expect(matrix['5%'].taxableValue).toBe(4760.95);
      expect(matrix['5%'].totalGST).toBe(238.05);
      expect(matrix['5%'].cgst).toBe(119.02);
      expect(matrix['5%'].sgst).toBe(119.03);
      expect(matrix['5%'].cgst + matrix['5%'].sgst).toBe(238.05);
      expect(matrix['5%'].preTaxGrossMargin).toBe(1260.95);

      // 12% Slab
      expect(matrix['12%'].taxableValue).toBe(4463.39);
      expect(matrix['12%'].totalGST).toBe(535.61);
      expect(matrix['12%'].cgst).toBe(267.80);
      expect(matrix['12%'].sgst).toBe(267.81);
      expect(matrix['12%'].cgst + matrix['12%'].sgst).toBe(535.61);
      expect(matrix['12%'].preTaxGrossMargin).toBe(963.39);

      // 18% Slab
      expect(matrix['18%'].taxableValue).toBe(4236.44);
      expect(matrix['18%'].totalGST).toBe(762.56);
      expect(matrix['18%'].cgst).toBe(381.28);
      expect(matrix['18%'].sgst).toBe(381.28);
      expect(matrix['18%'].cgst + matrix['18%'].sgst).toBe(762.56);
      expect(matrix['18%'].preTaxGrossMargin).toBe(736.44);

      // 28% Slab
      expect(matrix['28%'].taxableValue).toBe(3905.47);
      expect(matrix['28%'].totalGST).toBe(1093.53);
      expect(matrix['28%'].cgst).toBe(546.77);
      expect(matrix['28%'].sgst).toBe(546.76);
      expect(matrix['28%'].cgst + matrix['28%'].sgst).toBe(1093.53);
      expect(matrix['28%'].preTaxGrossMargin).toBe(405.47);
    });
  });

  describe('Part 3: TEST 2 — Break-Even and Negative-Margin Thresholds (Cost: ₹3,500)', () => {
    const cost = 3500.00;

    const thresholdScenarios: Array<{
      slab: GSTSlab;
      label: string;
      belowMRP: number;
      breakevenMRP: number;
      aboveMRP: number;
    }> = [
      { slab: 0, label: '0%', belowMRP: 3499.99, breakevenMRP: 3500.00, aboveMRP: 3500.01 },
      { slab: 0.05, label: '5%', belowMRP: 3674.99, breakevenMRP: 3675.00, aboveMRP: 3675.01 },
      { slab: 0.12, label: '12%', belowMRP: 3919.99, breakevenMRP: 3920.00, aboveMRP: 3920.01 },
      { slab: 0.18, label: '18%', belowMRP: 4129.99, breakevenMRP: 4130.00, aboveMRP: 4130.01 },
      { slab: 0.28, label: '28%', belowMRP: 4479.99, breakevenMRP: 4480.00, aboveMRP: 4480.01 },
    ];

    thresholdScenarios.forEach(({ slab, label, belowMRP, breakevenMRP, aboveMRP }) => {
      test(`${label} Slab sensitivity: below threshold (-₹0.01) triggers negative margin`, () => {
        const result = calculateGSTEconomics({ purchaseCost: cost, sellingPriceMRP: belowMRP, gstRate: slab });
        expect(result.preTaxGrossMargin).toBe(-0.01);
        expect(result.isNegativeMargin).toBe(true);
        expect(result.isBreakEven).toBe(false);
      });

      test(`${label} Slab sensitivity: exactly at threshold triggers break-even (₹0.00)`, () => {
        const result = calculateGSTEconomics({ purchaseCost: cost, sellingPriceMRP: breakevenMRP, gstRate: slab });
        expect(result.preTaxGrossMargin).toBe(0.00);
        expect(result.isNegativeMargin).toBe(false);
        expect(result.isBreakEven).toBe(true);
      });

      test(`${label} Slab sensitivity: above threshold (+₹0.01) triggers positive margin`, () => {
        const result = calculateGSTEconomics({ purchaseCost: cost, sellingPriceMRP: aboveMRP, gstRate: slab });
        expect(result.preTaxGrossMargin).toBe(0.01);
        expect(result.isNegativeMargin).toBe(false);
        expect(result.isBreakEven).toBe(false);
      });
    });
  });

  describe('Part 4: TEST 3 — Decimal Paise Precision & Micro-Value Boundaries', () => {
    test('Two-decimal input with paise precision (Cost: ₹3,500.25, MRP: ₹4,999.99 at 18%)', () => {
      const result = calculateGSTEconomics({
        purchaseCost: 3500.25,
        sellingPriceMRP: 4999.99,
        gstRate: 0.18,
      });

      expect(result.taxableValue).toBe(4237.28);
      expect(result.totalGST).toBe(762.71);
      expect(result.cgst).toBe(381.36);
      expect(result.sgst).toBe(381.35);
      expect(result.cgst + result.sgst).toBe(762.71);
      expect(result.preTaxGrossMargin).toBe(737.03);
      expect(result.marginPercentage).toBe(17.4);
      expect(result.markupPercentage).toBe(21.1);
    });

    test('Fractional 1-paisa inversion at 0% GST (Cost: ₹3,500.50, MRP: ₹3,500.49)', () => {
      const result = calculateGSTEconomics({
        purchaseCost: 3500.50,
        sellingPriceMRP: 3500.49,
        gstRate: 0,
      });

      expect(result.preTaxGrossMargin).toBe(-0.01);
      expect(result.isNegativeMargin).toBe(true);
    });

    test('Micro-cent boundary condition (Cost: ₹0.01, MRP: ₹0.02 at 5% GST)', () => {
      const result = calculateGSTEconomics({
        purchaseCost: 0.01,
        sellingPriceMRP: 0.02,
        gstRate: 0.05,
      });

      expect(result.taxableValue).toBe(0.02);
      expect(result.totalGST).toBe(0.00);
      expect(result.cgst).toBe(0.00);
      expect(result.sgst).toBe(0.00);
      expect(result.preTaxGrossMargin).toBe(0.01);
      expect(result.marginPercentage).toBe(47.6);
      expect(result.markupPercentage).toBe(90.5);
    });
  });

  describe('Part 5: Division-by-Zero Safety & N/A Protections', () => {
    test('Zero Purchase Cost suppresses division-by-zero markup and yields null', () => {
      const result = calculateGSTEconomics({
        purchaseCost: 0.00,
        sellingPriceMRP: 28.00,
        gstRate: 0.05,
      });

      expect(result.taxableValue).toBe(26.67);
      expect(result.preTaxGrossMargin).toBe(26.67);
      expect(result.marginPercentage).toBe(100.0);
      // Markup is (26.67 / 0) -> safely null instead of Infinity
      expect(result.markupPercentage).toBeNull();
      expect(Number.isNaN(result.markupPercentage)).toBe(false);
    });

    test('Zero Selling MRP suppresses division-by-zero margin and yields null', () => {
      const result = calculateGSTEconomics({
        purchaseCost: 22.00,
        sellingPriceMRP: 0.00,
        gstRate: 0.18,
      });

      expect(result.taxableValue).toBe(0.00);
      expect(result.totalGST).toBe(0.00);
      expect(result.preTaxGrossMargin).toBe(-22.00);
      // Margin % on zero taxable value -> safely null instead of NaN or -Infinity
      expect(result.marginPercentage).toBeNull();
      expect(result.markupPercentage).toBe(-100.0);
      expect(result.isNegativeMargin).toBe(true);
    });
  });

  describe('Part 6: Statutory Reconciliation & 1-Paisa Allocation Proof', () => {
    test('CGST + SGST always strictly equals Total GST for arbitrary odd-paisa totals', () => {
      const testCases: PricingCalculationInput[] = [
        { purchaseCost: 100, sellingPriceMRP: 105.15, gstRate: 0.05 },
        { purchaseCost: 100, sellingPriceMRP: 112.33, gstRate: 0.12 },
        { purchaseCost: 100, sellingPriceMRP: 118.77, gstRate: 0.18 },
        { purchaseCost: 100, sellingPriceMRP: 128.99, gstRate: 0.28 },
      ];

      testCases.forEach((input) => {
        const res = calculateGSTEconomics(input);
        expect(roundCurrency(res.cgst + res.sgst)).toBe(res.totalGST);
      });
    });
  });

  describe('Part 7: Malformed and Negative Input Validation', () => {
    test('validatePricingInputs rejects negative and malformed values', () => {
      const invalidCase1 = validatePricingInputs(-22, 28, 0.18);
      expect(invalidCase1.isValid).toBe(false);
      expect(invalidCase1.errors.some((e) => e.field === 'purchaseCost')).toBe(true);

      const invalidCase2 = validatePricingInputs(22, -28, 0.18);
      expect(invalidCase2.isValid).toBe(false);
      expect(invalidCase2.errors.some((e) => e.field === 'sellingPriceMRP')).toBe(true);

      const invalidCase3 = validatePricingInputs(22, 28, 0.25); // Invalid slab (25%)
      expect(invalidCase3.isValid).toBe(false);
      expect(invalidCase3.errors.some((e) => e.field === 'gstRate')).toBe(true);

      const invalidCase4 = validatePricingInputs(NaN, 28, 0.18);
      expect(invalidCase4.isValid).toBe(false);
    });

    test('calculateGSTEconomics throws error on negative numbers', () => {
      expect(() => {
        calculateGSTEconomics({ purchaseCost: -10, sellingPriceMRP: 20, gstRate: 0.05 });
      }).toThrow('Negative financial values are not allowed in calculations.');
    });
  });
});
