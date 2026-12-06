export type ProductSearchRecord = {
  name: string;
  sku?: string | null;
  barcode?: string | null;
};

export function filterProducts<T extends ProductSearchRecord>(products: T[], query: string): T[] {
  const normalizedQuery = query.trim().toLocaleLowerCase();
  if (!normalizedQuery) return products;
  return products.filter((product) =>
    [product.name, product.sku, product.barcode].some((value) =>
      value?.toLocaleLowerCase().includes(normalizedQuery),
    ),
  );
}

export function findProductByBarcode<T extends ProductSearchRecord>(products: T[], barcode: string): T | undefined {
  const normalizedBarcode = barcode.trim().toLocaleLowerCase();
  if (!normalizedBarcode) return undefined;
  return products.find((product) => product.barcode?.trim().toLocaleLowerCase() === normalizedBarcode);
}
