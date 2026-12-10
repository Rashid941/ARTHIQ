import { filterProducts, findProductByBarcode } from "../productSearch";
import {
  getBarcodeFormatLabel,
  normalizeScannedBarcode,
  summarizeBarcodeDecode,
} from "../barcode";

const products = [
  { id: "1", name: "Cotton Shirt", sku: "SHIRT-01", barcode: "8901234567890" },
  { id: "2", name: "Linen Kurta", sku: "KURTA-02", barcode: null },
];

describe("product search", () => {
  it("searches product name, SKU and barcode without case sensitivity", () => {
    expect(filterProducts(products, "cotton").map((product) => product.id)).toEqual(["1"]);
    expect(filterProducts(products, "kurta-02").map((product) => product.id)).toEqual(["2"]);
    expect(filterProducts(products, "8901234567890").map((product) => product.id)).toEqual(["1"]);
  });

  it("matches a scanned barcode exactly and trims surrounding whitespace", () => {
    expect(findProductByBarcode(products, " 8901234567890 ")?.id).toBe("1");
    expect(findProductByBarcode(products, "890123456789")).toBeUndefined();
    expect(findProductByBarcode(products, "")).toBeUndefined();
  });

  it("compares case-sensitive barcode data without changing leading zeroes", () => {
    const records = [
      { id: "lower", name: "Lower", barcode: "Code128-aB01" },
      { id: "upper", name: "Upper", barcode: "Code128-Ab01" },
    ];
    expect(findProductByBarcode(records, "Code128-aB01")?.id).toBe("lower");
    expect(findProductByBarcode(records, "Code128-AB01")).toBeUndefined();
    expect(normalizeScannedBarcode(" 00123AB ")).toBe("00123AB");
  });

  it("rejects empty, overlong, and control-character barcode payloads", () => {
    expect(normalizeScannedBarcode("  ")).toBeNull();
    expect(normalizeScannedBarcode("x".repeat(101))).toBeNull();
    expect(normalizeScannedBarcode("123\n456")).toBeNull();
    expect(getBarcodeFormatLabel("code128")).toBe("CODE128");
    expect(getBarcodeFormatLabel("unknown")).toBe("OTHER");
  });

  it("returns format-only metadata without retaining the decoded value", () => {
    const summary = summarizeBarcodeDecode("code128", "  Device-ID-123  ");
    expect(summary).toEqual({ format: "CODE128", length: 13, decoded: true });
    expect(Object.keys(summary)).toEqual(["format", "length", "decoded"]);
    expect(summarizeBarcodeDecode("code128", "123\n456")).toEqual({
      format: "CODE128",
      length: null,
      decoded: false,
    });
  });
});
