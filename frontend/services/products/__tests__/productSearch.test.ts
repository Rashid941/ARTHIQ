import { filterProducts, findProductByBarcode } from "../productSearch";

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
});
