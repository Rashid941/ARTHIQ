export const PRODUCT_BARCODE_TYPES = [
  "aztec",
  "ean13",
  "ean8",
  "qr",
  "pdf417",
  "upc_e",
  "datamatrix",
  "code39",
  "code93",
  "itf14",
  "codabar",
  "code128",
  "upc_a",
] as const;

export function normalizeScannedBarcode(value: string): string | null {
  const barcode = value.trim();
  if (
    !barcode
    || barcode.length > 100
    || /[\u0000-\u001f\u007f]/.test(barcode)
  ) {
    return null;
  }
  return barcode;
}

export function getBarcodeFormatLabel(type: string): string {
  return PRODUCT_BARCODE_TYPES.includes(type as (typeof PRODUCT_BARCODE_TYPES)[number])
    ? type.toUpperCase()
    : "OTHER";
}

export function summarizeBarcodeDecode(type: string, value: string) {
  const barcode = normalizeScannedBarcode(value);
  return {
    format: getBarcodeFormatLabel(type),
    length: barcode?.length ?? null,
    decoded: barcode !== null,
  };
}
