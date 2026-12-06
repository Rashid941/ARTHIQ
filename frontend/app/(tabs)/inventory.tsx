
import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";
import { router } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";

import { useAuth } from "../../contexts/AuthContext";
import { useTheme } from "../../contexts/ThemeContext";
import { apiRequest } from "../../services/api";
import { getStoredAccessToken } from "../../services/session";

type Balance = {
  id: string;
  business_id: string;
  product_id: string;
  product_name: string;
  quantity: number;
  minimum_stock: number;
  updated_at: string;
};

type Movement = {
  id: string;
  product_id: string;
  movement_type:
    | "opening"
    | "stock_in"
    | "stock_out"
    | "adjustment_in"
    | "adjustment_out";
  quantity: number;
  quantity_before: number;
  quantity_after: number;
  notes?: string | null;
  created_at: string;
};

type Product = {
  id: string;
  name: string;
  sku?: string | null;
  category?: string | null;
  purchase_price?: number | null;
  selling_price?: number | null;
  tax_rate?: number | null;
};

type Paginated<T> = {
  total: number;
  page: number;
  page_size: number;
  total_pages: number;
};

type BalanceResponse = Paginated<Balance> & {
  balances: Balance[];
};

type LowStockResponse = Paginated<Balance> & {
  products: (Balance & {
    stock_status: "low_stock" | "out_of_stock";
  })[];
};

type MovementResponse = Paginated<Movement> & {
  movements: Movement[];
};

type ProductResponse = Paginated<Product> & {
  products: Product[];
};

type Operation =
  | "opening-stock"
  | "stock-in"
  | "stock-out"
  | "adjustment"
  | "minimum-stock";

const PAGE_SIZE = 20;

const ENDPOINT = (businessId: string) =>
  `/api/inventory/businesses/${businessId}`;

const emptyOperationForm = {
  product_id: "",
  quantity: "",
  notes: "",
  adjustment_type: "increase" as "increase" | "decrease",
  reason: "",
  minimum_stock: "",
};

export default function InventoryScreen() {
  const { user } = useAuth();
  const { colors, isDark, toggleTheme } = useTheme();

  const business = user?.businesses?.[0];
  const businessId = business?.business_id;

  const styles = useMemo(() => createStyles(colors), [colors]);

  const [balances, setBalances] = useState<Balance[]>([]);
  const [allBalances, setAllBalances] = useState<Balance[]>([]);
  const [lowStock, setLowStock] = useState<LowStockResponse["products"]>([]);
  const [movements, setMovements] = useState<Movement[]>([]);
  const [products, setProducts] = useState<Product[]>([]);

  const [totalBalances, setTotalBalances] = useState(0);
  const [totalLowStock, setTotalLowStock] = useState(0);
  const [totalMovements, setTotalMovements] = useState(0);

  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState<
    "balances" | "low-stock" | "movements"
  >("balances");

  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState("");

  const [operation, setOperation] = useState<Operation | null>(null);
  const [form, setForm] = useState(emptyOperationForm);
  const [selectedProductName, setSelectedProductName] = useState("");
  const [showProductPicker, setShowProductPicker] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState("");

  const [movementFilter, setMovementFilter] = useState("");
  const [selectedCategory, setSelectedCategory] = useState("All");
  const [stockStatusFilter, setStockStatusFilter] = useState<"all" | "low" | "out" | "healthy">("all");

  const getToken = useCallback(async () => {
    const token = await getStoredAccessToken();

    if (!token) {
      throw new Error("Your session has expired. Please sign in again.");
    }

    return token;
  }, []);

  const loadProducts = useCallback(async (token: string) => {
    if (!businessId) return;

    const firstPage = await apiRequest<ProductResponse>(
      `/api/products/businesses/${businessId}?page=1&page_size=100`,
      {},
      token
    );

    let allProducts = [...(firstPage.products || [])];
    const pages = Math.max(1, firstPage.total_pages || 1);

    for (let currentPage = 2; currentPage <= pages; currentPage += 1) {
      const response = await apiRequest<ProductResponse>(
        `/api/products/businesses/${businessId}?page=${currentPage}&page_size=100`,
        {},
        token
      );
      allProducts = allProducts.concat(response.products || []);
    }

    setProducts(allProducts);
  }, [businessId]);

  const loadInventory = useCallback(async (
    requestedPage = page,
    showLoader = true
  ) => {
    if (!businessId) {
      setError("No business is linked to this account.");
      setLoading(false);
      return;
    }

    if (showLoader) setLoading(true);
    setError("");

    try {
      const token = await getToken();

      const searchQuery = search.trim()
        ? `&search=${encodeURIComponent(search.trim())}`
        : "";

      const balanceResponse = await apiRequest<BalanceResponse>(
        `${ENDPOINT(businessId)}/balances?page=${requestedPage}&page_size=${PAGE_SIZE}${searchQuery}`,
        {},
        token
      );

      const lowResponse = await apiRequest<LowStockResponse>(
        `${ENDPOINT(businessId)}/low-stock?page=1&page_size=100`,
        {},
        token
      );

      const movementQuery = movementFilter
        ? `&movement_type=${encodeURIComponent(movementFilter)}`
        : "";

      const movementResponse = await apiRequest<MovementResponse>(
        `${ENDPOINT(businessId)}/movements?page=1&page_size=10${movementQuery}`,
        {},
        token
      );

      setBalances(balanceResponse.balances || []);
      setTotalBalances(balanceResponse.total || 0);
      setTotalPages(Math.max(1, balanceResponse.total_pages || 1));

      if (!search.trim()) {
        const firstAllBalances = await apiRequest<BalanceResponse>(
          `${ENDPOINT(businessId)}/balances?page=1&page_size=100`,
          {},
          token
        );
        let completeBalances = [...(firstAllBalances.balances || [])];
        const balancePages = Math.max(1, firstAllBalances.total_pages || 1);
        for (let currentPage = 2; currentPage <= balancePages; currentPage += 1) {
          const nextPage = await apiRequest<BalanceResponse>(
            `${ENDPOINT(businessId)}/balances?page=${currentPage}&page_size=100`,
            {},
            token
          );
          completeBalances = completeBalances.concat(nextPage.balances || []);
        }
        setAllBalances(completeBalances);
      }

      setLowStock(lowResponse.products || []);
      setTotalLowStock(lowResponse.total || 0);

      setMovements(movementResponse.movements || []);
      setTotalMovements(movementResponse.total || 0);

      await loadProducts(token);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load inventory."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [
    businessId,
    getToken,
    loadProducts,
    movementFilter,
    page,
    search,
  ]);

  useEffect(() => {
    loadInventory(page);
  }, [loadInventory, page]);

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    loadInventory(page, false);
  }, [loadInventory, page]);

  const openOperation = (nextOperation: Operation, balance?: Balance) => {
    setForm({
      ...emptyOperationForm,
      product_id: balance?.product_id || "",
      minimum_stock:
        balance ? String(balance.minimum_stock) : "",
    });

    setSelectedProductName(balance?.product_name || "");
    setFormError("");
    setOperation(nextOperation);
  };

  const closeOperation = () => {
    if (saving) return;

    setOperation(null);
    setForm(emptyOperationForm);
    setSelectedProductName("");
    setFormError("");
  };

  const updateForm = (
    key: keyof typeof emptyOperationForm,
    value: string
  ) => {
    setForm((previous) => ({
      ...previous,
      [key]: value,
    }));
  };

  const submitOperation = async () => {
    if (!businessId || !operation) return;

    setFormError("");

    if (!form.product_id) {
      setFormError("Please select a product.");
      return;
    }

    const token = await getToken().catch((err) => {
      setFormError(err.message);
      return null;
    });

    if (!token) return;

    const quantity = Number(form.quantity);
    const minimumStock = Number(form.minimum_stock);

    if (operation === "minimum-stock") {
      if (
        form.minimum_stock.trim() === "" ||
        !Number.isFinite(minimumStock) ||
        minimumStock < 0
      ) {
        setFormError("Enter a valid minimum stock level.");
        return;
      }
    } else if (
      !form.quantity.trim() ||
      !Number.isFinite(quantity) ||
      quantity <= 0 ||
      quantity > 1_000_000_000
    ) {
      setFormError("Enter a valid quantity greater than zero.");
      return;
    }

    if (
      operation === "adjustment" &&
      form.reason.trim().length < 3
    ) {
      setFormError("Adjustment reason must contain at least 3 characters.");
      return;
    }

    setSaving(true);

    try {
      let path = "";
      let method = "POST";
      let payload: Record<string, unknown> = {};

      if (operation === "opening-stock") {
        path = `${ENDPOINT(businessId)}/opening-stock`;
        payload = {
          product_id: form.product_id,
          quantity,
          notes: form.notes.trim() || null,
        };
      } else if (operation === "stock-in") {
        path = `${ENDPOINT(businessId)}/stock-in`;
        payload = {
          product_id: form.product_id,
          quantity,
          notes: form.notes.trim() || null,
        };
      } else if (operation === "stock-out") {
        path = `${ENDPOINT(businessId)}/stock-out`;
        payload = {
          product_id: form.product_id,
          quantity,
          notes: form.notes.trim() || null,
        };
      } else if (operation === "adjustment") {
        path = `${ENDPOINT(businessId)}/adjustment`;
        payload = {
          product_id: form.product_id,
          adjustment_type: form.adjustment_type,
          quantity,
          reason: form.reason.trim(),
        };
      } else {
        path =
          `${ENDPOINT(businessId)}/products/${form.product_id}/minimum-stock`;
        method = "PATCH";
        payload = {
          minimum_stock: minimumStock,
        };
      }

      await apiRequest(
        path,
        {
          method,
          body: JSON.stringify(payload),
        },
        token
      );

      setOperation(null);
      setForm(emptyOperationForm);
      setSelectedProductName("");

      await loadInventory(page, false);
    } catch (err) {
      setFormError(
        err instanceof Error
          ? err.message
          : "The inventory operation failed."
      );
    } finally {
      setSaving(false);
    }
  };

  const getMovementLabel = (type: Movement["movement_type"]) => {
    const labels: Record<Movement["movement_type"], string> = {
      opening: "Opening Stock",
      stock_in: "Stock In",
      stock_out: "Stock Out",
      adjustment_in: "Adjustment In",
      adjustment_out: "Adjustment Out",
    };

    return labels[type] || type;
  };

  const getProductName = (productId: string) => {
    const product = products.find((item) => item.id === productId);
    const balance = balances.find((item) => item.product_id === productId);

    return product?.name || balance?.product_name || "Product";
  };

  const outOfStockCount = allBalances.filter((item) => item.quantity <= 0).length;
  const lowStockCount = allBalances.filter(
    (item) => item.quantity > 0 && item.minimum_stock > 0 && item.quantity <= item.minimum_stock
  ).length;
  const productById = useMemo(
    () => new Map(products.map((product) => [product.id, product])),
    [products]
  );
  const categories = useMemo(() => {
    const values = products
      .map((product) => product.category?.trim())
      .filter((value): value is string => Boolean(value));
    return ["All", ...Array.from(new Set(values)).sort((a, b) => a.localeCompare(b))];
  }, [products]);
  const filteredBalances = useMemo(() => balances.filter((item) => {
    const product = productById.get(item.product_id);
    const categoryMatches = selectedCategory === "All" || product?.category === selectedCategory;
    const isOut = item.quantity <= 0;
    const isLow = !isOut && item.minimum_stock > 0 && item.quantity <= item.minimum_stock;
    const statusMatches = stockStatusFilter === "all"
      || (stockStatusFilter === "out" && isOut)
      || (stockStatusFilter === "low" && isLow)
      || (stockStatusFilter === "healthy" && !isOut && !isLow);
    return categoryMatches && statusMatches;
  }), [balances, productById, selectedCategory, stockStatusFilter]);
  const valuation = useMemo(() => {
    let value = 0;
    let pricedItems = 0;
    let unpricedItems = 0;
    allBalances.forEach((balance) => {
      const product = productById.get(balance.product_id);
      const cost = product?.purchase_price;
      if (typeof cost === "number" && Number.isFinite(cost) && cost >= 0) {
        value += balance.quantity * cost;
        pricedItems += 1;
      } else {
        unpricedItems += 1;
      }
    });
    return { value, pricedItems, unpricedItems };
  }, [allBalances, productById]);
  const formatCurrency = (value: number) =>
    new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value);

  const formatDate = (value: string) => {
    const date = new Date(value);

    if (Number.isNaN(date.getTime())) return "—";

    return date.toLocaleString();
  };

  const renderMetric = (
    label: string,
    value: number,
    tone: "normal" | "warning" | "danger"
  ) => (
    <View style={styles.metricCard}>
      <Text style={styles.metricLabel}>{label}</Text>
      <Text
        style={[
          styles.metricValue,
          tone === "warning" && { color: colors.warning },
          tone === "danger" && { color: colors.danger },
        ]}
      >
        {value}
      </Text>
    </View>
  );

  return (
    <SafeAreaView style={styles.container} edges={["top"]}>
      <ScrollView
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={colors.primary}
          />
        }
      >
        {/* ARTHIQ HEADER */}
        <View style={styles.header}>
          <Pressable
            onPress={() => router.back()}
            style={styles.backButton}
            accessibilityRole="button"
            accessibilityLabel="Go back"
          >
            <Text style={styles.backText}>‹ Back</Text>
          </Pressable>

          <View style={styles.headerRight}>
            <View style={styles.brandContainer}>
              <Text style={styles.headerBrand}>ARTHIQ</Text>
              <Text style={styles.headerBrandSub}>BUSINESS INTELLIGENCE</Text>
            </View>

            <Pressable
              style={styles.headerIconButton}
              onPress={toggleTheme}
              accessibilityRole="button"
              accessibilityLabel={isDark ? "Switch to light theme" : "Switch to dark theme"}
            >
              <Text style={styles.headerIconText}>{isDark ? "☀" : "☾"}</Text>
            </Pressable>

            <Pressable
              style={styles.headerIconButton}
              onPress={() => router.push("/(tabs)/settings")}
              accessibilityRole="button"
              accessibilityLabel="Open settings"
            >
              <Text style={styles.headerIconText}>⚙</Text>
            </Pressable>
          </View>
        </View>

        {/* BUSINESS IDENTITY */}
        <View style={styles.businessIdentityCard}>
          <View style={styles.businessIdentityTop}>
            <View style={styles.businessIdentityInfo}>
              <View style={styles.businessNameRow}>
                <View style={styles.connectionDot} />
                <Text style={styles.businessIdentityName} numberOfLines={1}>
                  {business?.business_name || "Business not linked"}
                </Text>
              </View>
              <Text style={styles.businessIdentityMeta}>
                {business?.business_type || "Business profile"}
                {business?.role ? ` · ${business.role}` : ""}
              </Text>
            </View>

            <View style={styles.connectionBadge}>
              <Text style={styles.connectionBadgeText}>ACCOUNT</Text>
            </View>
          </View>

          <View style={styles.businessIdentityDivider} />
          <Text style={styles.businessOwnerText}>
            Account owner · {user?.owner_name || "Owner"}
          </Text>
        </View>

        <View style={styles.titleSection}>
          <Text style={styles.eyebrow}>BUSINESS OPERATIONS</Text>
          <Text style={styles.title}>Inventory</Text>
          <Text style={styles.subtitle}>
            Monitor stock levels and record inventory movements.
          </Text>
        </View>

        {error ? (
          <View style={styles.errorCard}>
            <Text style={styles.errorText}>{error}</Text>
            <Pressable onPress={() => loadInventory(page)}>
              <Text style={styles.retryText}>Retry</Text>
            </Pressable>
          </View>
        ) : null}

        <View style={styles.metricsGrid}>
          {renderMetric("Tracked Products", totalBalances, "normal")}
          {renderMetric("Low Stock", lowStockCount, "warning")}
          {renderMetric("Out of Stock", outOfStockCount, "danger")}
        </View>

        <View style={styles.valuationCard}>
          <View style={styles.valuationTop}>
            <View style={{ flex: 1 }}>
              <Text style={styles.valuationLabel}>INVENTORY COST VALUE</Text>
              <Text style={styles.valuationValue}>{formatCurrency(valuation.value)}</Text>
              <Text style={styles.valuationNote}>
                Based on available stock × product purchase price
              </Text>
            </View>
            <View style={styles.valuationIcon}><Text style={styles.valuationIconText}>₹</Text></View>
          </View>
          {valuation.unpricedItems > 0 ? (
            <Text style={styles.valuationWarning}>
              Partial estimate · {valuation.unpricedItems} product(s) missing purchase cost
            </Text>
          ) : (
            <Text style={styles.valuationComplete}>
              {valuation.pricedItems} tracked product(s) included · informational estimate
            </Text>
          )}
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Stock Operations</Text>
        </View>

        <View style={styles.operationsGrid}>
          <OperationButton
            label="Opening Stock"
            hint="Set initial quantity"
            onPress={() => openOperation("opening-stock")}
            styles={styles}
          />
          <OperationButton
            label="Stock In"
            hint="Add received stock"
            onPress={() => openOperation("stock-in")}
            styles={styles}
          />
          <OperationButton
            label="Stock Out"
            hint="Remove stock"
            onPress={() => openOperation("stock-out")}
            styles={styles}
          />
          <OperationButton
            label="Adjustment"
            hint="Correct stock count"
            onPress={() => openOperation("adjustment")}
            styles={styles}
          />
        </View>

        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Inventory Records</Text>
          <Text style={styles.sectionHint}>
            {totalBalances} tracked
          </Text>
        </View>

        <View style={styles.tabs}>
          {(
            [
              ["balances", "Balances"],
              ["low-stock", "Low Stock"],
              ["movements", "Movements"],
            ] as const
          ).map(([key, label]) => (
            <Pressable
              key={key}
              onPress={() => setActiveTab(key)}
              style={[
                styles.tab,
                activeTab === key && styles.activeTab,
              ]}
            >
              <Text
                style={[
                  styles.tabText,
                  activeTab === key && styles.activeTabText,
                ]}
              >
                {label}
              </Text>
            </Pressable>
          ))}
        </View>

        {activeTab === "balances" ? (
          <>
            <Text style={styles.filterHeading}>CATEGORY</Text>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.categoryFilterRow}>
              {categories.map((category) => (
                <Pressable
                  key={category}
                  onPress={() => setSelectedCategory(category)}
                  style={[styles.categoryChip, selectedCategory === category && styles.categoryChipActive]}
                >
                  <Text style={[styles.categoryChipText, selectedCategory === category && styles.categoryChipTextActive]}>
                    {category}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>

            <Text style={styles.filterHeading}>STOCK STATUS</Text>
            <View style={styles.stockStatusRow}>
              {([
                ["all", "All"], ["low", `Low · ${lowStockCount}`],
                ["out", `Out · ${outOfStockCount}`], ["healthy", "Healthy"],
              ] as const).map(([value, label]) => (
                <Pressable
                  key={value}
                  onPress={() => setStockStatusFilter(value)}
                  style={[styles.statusFilterChip, stockStatusFilter === value && styles.statusFilterChipActive]}
                >
                  <Text style={[styles.statusFilterText, stockStatusFilter === value && styles.statusFilterTextActive]}>{label}</Text>
                </Pressable>
              ))}
            </View>

            <TextInput
              style={styles.searchInput}
              value={search}
              onChangeText={(value) => {
                setSearch(value);
                setPage(1);
              }}
              placeholder="Search product name..."
              placeholderTextColor={colors.muted}
              returnKeyType="search"
            />

            {loading ? (
              <ActivityIndicator
                color={colors.primary}
                style={styles.loader}
              />
            ) : filteredBalances.length === 0 ? (
              <EmptyState
                title="No matching inventory"
                message="Try another category or stock-status filter, or record opening stock for a product."
                styles={styles}
              />
            ) : (
              filteredBalances.map((item) => {
                const product = productById.get(item.product_id);
                const purchasePrice = product?.purchase_price;
                const sellingPrice = product?.selling_price;
                const hasPurchasePrice = typeof purchasePrice === "number" && Number.isFinite(purchasePrice) && purchasePrice >= 0;
                const hasSellingPrice = typeof sellingPrice === "number" && Number.isFinite(sellingPrice) && sellingPrice >= 0;
                const taxRate = product?.tax_rate;
                const isOut = item.quantity <= 0;
                const isLow =
                  !isOut &&
                  item.minimum_stock > 0 &&
                  item.quantity <= item.minimum_stock;

                return (
                  <View key={item.id} style={styles.balanceCard}>
                    <View style={styles.balanceTop}>
                      <View style={styles.productInfo}>
                        <Text style={styles.productName}>
                          {item.product_name}
                        </Text>
                        <Text style={styles.productMeta}>
                          Updated {formatDate(item.updated_at)}
                        </Text>
                      </View>

                      <View
                        style={[
                          styles.statusPill,
                          isOut && styles.dangerPill,
                          isLow && styles.warningPill,
                        ]}
                      >
                        <Text
                          style={[
                            styles.statusText,
                            isOut && { color: colors.danger },
                            isLow && { color: colors.warning },
                          ]}
                        >
                          {isOut
                            ? "Out of stock"
                            : isLow
                            ? "Low stock"
                            : "In stock"}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.quantityRow}>
                      <View>
                        <Text style={styles.smallLabel}>Available</Text>
                        <Text style={styles.quantityValue}>
                          {item.quantity}
                        </Text>
                      </View>

                      <View>
                        <Text style={styles.smallLabel}>Minimum level</Text>
                        <Text style={styles.quantitySecondary}>
                          {item.minimum_stock}
                        </Text>
                      </View>
                    </View>

                    <View style={styles.productCommercialRow}>
                      <View style={styles.commercialCell}>
                        <Text style={styles.smallLabel}>Purchase</Text>
                        <Text style={styles.commercialValue}>{hasPurchasePrice ? formatCurrency(purchasePrice) : "Not set"}</Text>
                      </View>
                      <View style={styles.commercialCell}>
                        <Text style={styles.smallLabel}>Selling</Text>
                        <Text style={styles.commercialValue}>{hasSellingPrice ? formatCurrency(sellingPrice) : "Not set"}</Text>
                      </View>
                      <View style={styles.commercialCell}>
                        <Text style={styles.smallLabel}>GST</Text>
                        <Text style={styles.commercialValue}>{typeof taxRate === "number" && Number.isFinite(taxRate) ? `${taxRate}%` : "—"}</Text>
                      </View>
                    </View>
                    <View style={styles.productCardMetaRow}>
                      <Text style={styles.productCardMetaText}>{product?.sku ? `SKU: ${product.sku}` : "SKU not assigned"}</Text>
                      <Text style={styles.productCardMetaText}>{product?.category || "Uncategorised"}</Text>
                    </View>

                    <View style={styles.cardActions}>
                      <Pressable
                        style={styles.smallAction}
                        onPress={() => openOperation("stock-in", item)}
                      >
                        <Text style={styles.smallActionText}>+ Stock In</Text>
                      </Pressable>

                      <Pressable
                        style={styles.smallAction}
                        onPress={() => openOperation("stock-out", item)}
                      >
                        <Text style={styles.smallActionText}>− Stock Out</Text>
                      </Pressable>

                      <Pressable
                        style={styles.smallAction}
                        onPress={() => openOperation("minimum-stock", item)}
                      >
                        <Text style={styles.smallActionText}>Set Minimum</Text>
                      </Pressable>
                    </View>
                  </View>
                );
              })
            )}

            <View style={styles.pagination}>
              <Pressable
                disabled={page <= 1}
                onPress={() => setPage((value) => Math.max(1, value - 1))}
                style={[styles.pageButton, page <= 1 && styles.disabled]}
              >
                <Text style={styles.pageButtonText}>Previous</Text>
              </Pressable>

              <Text style={styles.pageLabel}>
                Page {page} of {totalPages}
              </Text>

              <Pressable
                disabled={page >= totalPages}
                onPress={() =>
                  setPage((value) => Math.min(totalPages, value + 1))
                }
                style={[
                  styles.pageButton,
                  page >= totalPages && styles.disabled,
                ]}
              >
                <Text style={styles.pageButtonText}>Next</Text>
              </Pressable>
            </View>
          </>
        ) : null}

        {activeTab === "low-stock" ? (
          loading ? (
            <ActivityIndicator
              color={colors.primary}
              style={styles.loader}
            />
          ) : lowStock.length === 0 ? (
            <EmptyState
              title="No low-stock alerts"
              message="Products with a configured minimum stock level will appear here when their quantity reaches that level."
              styles={styles}
            />
          ) : (
            lowStock.map((item) => (
              <View key={item.id} style={styles.balanceCard}>
                <View style={styles.balanceTop}>
                  <View style={styles.productInfo}>
                    <Text style={styles.productName}>
                      {item.product_name}
                    </Text>
                    <Text style={styles.productMeta}>
                      Minimum level: {item.minimum_stock}
                    </Text>
                  </View>

                  <Text
                    style={[
                      styles.statusText,
                      {
                        color:
                          item.stock_status === "out_of_stock"
                            ? colors.danger
                            : colors.warning,
                      },
                    ]}
                  >
                    {item.stock_status === "out_of_stock"
                      ? "Out of stock"
                      : "Low stock"}
                  </Text>
                </View>

                <Text style={styles.lowStockQuantity}>
                  {item.quantity} units remaining
                </Text>

                <Pressable
                  style={styles.smallAction}
                  onPress={() => openOperation("stock-in", item)}
                >
                  <Text style={styles.smallActionText}>Add Stock</Text>
                </Pressable>
              </View>
            ))
          )
        ) : null}

        {activeTab === "movements" ? (
          <>
            <Text style={styles.sectionHint}>
              Latest 10 movements · {totalMovements} total records
            </Text>

            <View style={styles.filterRow}>
              {[
                ["", "All"],
                ["opening", "Opening"],
                ["stock_in", "Stock In"],
                ["stock_out", "Stock Out"],
                ["adjustment_in", "Adjustment In"],
                ["adjustment_out", "Adjustment Out"],
              ].map(([value, label]) => (
                <Pressable
                  key={value}
                  style={[
                    styles.filterChip,
                    movementFilter === value && styles.filterChipActive,
                  ]}
                  onPress={() => setMovementFilter(value)}
                >
                  <Text
                    style={[
                      styles.filterChipText,
                      movementFilter === value &&
                        styles.filterChipTextActive,
                    ]}
                  >
                    {label}
                  </Text>
                </Pressable>
              ))}
            </View>

            {movements.length === 0 ? (
              <EmptyState
                title="No movements found"
                message="Stock operations will be recorded here."
                styles={styles}
              />
            ) : (
              movements.map((item) => (
                <View key={item.id} style={styles.movementCard}>
                  <View style={styles.balanceTop}>
                    <View style={styles.productInfo}>
                      <Text style={styles.productName}>
                        {getProductName(item.product_id)}
                      </Text>
                      <Text style={styles.productMeta}>
                        {getMovementLabel(item.movement_type)}
                      </Text>
                    </View>

                    <Text
                      style={[
                        styles.movementQuantity,
                        {
                          color:
                            item.movement_type === "stock_out" ||
                            item.movement_type === "adjustment_out"
                              ? colors.danger
                              : colors.success,
                        },
                      ]}
                    >
                      {item.movement_type === "stock_out" ||
                      item.movement_type === "adjustment_out"
                        ? "−"
                        : "+"}
                      {item.quantity}
                    </Text>
                  </View>

                  <Text style={styles.movementDetail}>
                    {item.quantity_before} → {item.quantity_after}
                  </Text>

                  {item.notes ? (
                    <Text style={styles.productMeta}>{item.notes}</Text>
                  ) : null}

                  <Text style={styles.productMeta}>
                    {formatDate(item.created_at)}
                  </Text>
                </View>
              ))
            )}
          </>
        ) : null}

        <View style={styles.footer}>
          <Text style={styles.footerText}>
            ARTHIQ · BUSINESS, MADE INTELLIGENT.
          </Text>
        </View>
      </ScrollView>

      <Modal
        visible={operation !== null}
        transparent
        animationType="slide"
        onRequestClose={closeOperation}
      >
        <KeyboardAvoidingView
          style={styles.modalBackdrop}
          behavior={Platform.OS === "ios" ? "padding" : undefined}
        >
          <View style={styles.modalCard}>
            <ScrollView keyboardShouldPersistTaps="handled">
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>
                  {operation === "opening-stock"
                    ? "Record Opening Stock"
                    : operation === "stock-in"
                    ? "Add Stock"
                    : operation === "stock-out"
                    ? "Remove Stock"
                    : operation === "adjustment"
                    ? "Adjust Stock"
                    : "Set Minimum Stock"}
                </Text>

                <Pressable onPress={closeOperation}>
                  <Text style={styles.closeText}>✕</Text>
                </Pressable>
              </View>

              <Text style={styles.inputLabel}>Product</Text>

              <Pressable
                style={styles.selectInput}
                onPress={() => setShowProductPicker(true)}
              >
                <Text
                  style={[
                    styles.selectText,
                    !selectedProductName && { color: colors.muted },
                  ]}
                >
                  {selectedProductName || "Select a product"}
                </Text>
                <Text style={styles.selectArrow}>⌄</Text>
              </Pressable>

              {operation === "adjustment" ? (
                <>
                  <Text style={styles.inputLabel}>Adjustment Type</Text>

                  <View style={styles.segmentRow}>
                    {(["increase", "decrease"] as const).map((value) => (
                      <Pressable
                        key={value}
                        onPress={() =>
                          updateForm("adjustment_type", value)
                        }
                        style={[
                          styles.segment,
                          form.adjustment_type === value &&
                            styles.segmentActive,
                        ]}
                      >
                        <Text
                          style={[
                            styles.segmentText,
                            form.adjustment_type === value &&
                              styles.segmentTextActive,
                          ]}
                        >
                          {value === "increase" ? "Increase" : "Decrease"}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                </>
              ) : null}

              {operation === "minimum-stock" ? (
                <>
                  <Text style={styles.inputLabel}>Minimum Stock Level</Text>
                  <TextInput
                    style={styles.textInput}
                    value={form.minimum_stock}
                    onChangeText={(value) =>
                      updateForm("minimum_stock", value)
                    }
                    keyboardType="decimal-pad"
                    placeholder="Enter minimum quantity"
                    placeholderTextColor={colors.muted}
                  />
                </>
              ) : (
                <>
                  <Text style={styles.inputLabel}>Quantity</Text>
                  <TextInput
                    style={styles.textInput}
                    value={form.quantity}
                    onChangeText={(value) => updateForm("quantity", value)}
                    keyboardType="decimal-pad"
                    placeholder="Enter quantity"
                    placeholderTextColor={colors.muted}
                  />
                </>
              )}

              {operation === "adjustment" ? (
                <>
                  <Text style={styles.inputLabel}>Reason</Text>
                  <TextInput
                    style={[styles.textInput, styles.multilineInput]}
                    value={form.reason}
                    onChangeText={(value) => updateForm("reason", value)}
                    placeholder="Explain why stock is being adjusted"
                    placeholderTextColor={colors.muted}
                    multiline
                  />
                </>
              ) : operation !== "minimum-stock" ? (
                <>
                  <Text style={styles.inputLabel}>Notes (Optional)</Text>
                  <TextInput
                    style={[styles.textInput, styles.multilineInput]}
                    value={form.notes}
                    onChangeText={(value) => updateForm("notes", value)}
                    placeholder="Add a note"
                    placeholderTextColor={colors.muted}
                    multiline
                  />
                </>
              ) : null}

              {formError ? (
                <Text style={styles.formError}>{formError}</Text>
              ) : null}

              <View style={styles.modalActions}>
                <Pressable
                  style={styles.cancelButton}
                  onPress={closeOperation}
                  disabled={saving}
                >
                  <Text style={styles.cancelText}>Cancel</Text>
                </Pressable>

                <Pressable
                  style={[
                    styles.saveButton,
                    saving && styles.disabled,
                  ]}
                  onPress={submitOperation}
                  disabled={saving}
                >
                  {saving ? (
                    <ActivityIndicator color="#FFFFFF" />
                  ) : (
                    <Text style={styles.saveText}>Save Operation</Text>
                  )}
                </Pressable>
              </View>
            </ScrollView>
          </View>
        </KeyboardAvoidingView>
      </Modal>

      <Modal
        visible={showProductPicker}
        transparent
        animationType="fade"
        onRequestClose={() => setShowProductPicker(false)}
      >
        <View style={styles.modalBackdrop}>
          <View style={styles.pickerCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Select Product</Text>
              <Pressable onPress={() => setShowProductPicker(false)}>
                <Text style={styles.closeText}>✕</Text>
              </Pressable>
            </View>

            <ScrollView style={styles.pickerList}>
              {products.length === 0 ? (
                <Text style={styles.emptyMessage}>
                  No active products found. Add a product first.
                </Text>
              ) : (
                products.map((product) => (
                  <Pressable
                    key={product.id}
                    style={styles.pickerItem}
                    onPress={() => {
                      setForm((previous) => ({
                        ...previous,
                        product_id: product.id,
                      }));
                      setSelectedProductName(product.name);
                      setShowProductPicker(false);
                    }}
                  >
                    <Text style={styles.productName}>{product.name}</Text>
                    {product.sku ? (
                      <Text style={styles.productMeta}>
                        SKU: {product.sku}
                      </Text>
                    ) : null}
                  </Pressable>
                ))
              )}
            </ScrollView>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function OperationButton({
  label,
  hint,
  onPress,
  styles,
}: {
  label: string;
  hint: string;
  onPress: () => void;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <Pressable style={styles.operationCard} onPress={onPress}>
      <Text style={styles.operationTitle}>{label}</Text>
      <Text style={styles.operationHint}>{hint}</Text>
    </Pressable>
  );
}

function EmptyState({
  title,
  message,
  styles,
}: {
  title: string;
  message: string;
  styles: ReturnType<typeof createStyles>;
}) {
  return (
    <View style={styles.emptyCard}>
      <Text style={styles.emptyTitle}>{title}</Text>
      <Text style={styles.emptyMessage}>{message}</Text>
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
      paddingHorizontal: 20,
      paddingTop: 12,
      paddingBottom: 40,
    },
    header: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 14,
      paddingBottom: 12,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    headerRight: {
      flexDirection: "row",
      alignItems: "center",
      gap: 8,
    },
    brandContainer: {
      alignItems: "flex-end",
      marginRight: 3,
    },
    headerBrandSub: {
      color: colors.muted,
      fontSize: 7,
      fontWeight: "700",
      letterSpacing: 1,
      marginTop: 2,
    },
    headerIconButton: {
      width: 36,
      height: 36,
      alignItems: "center",
      justifyContent: "center",
      borderRadius: 11,
      backgroundColor: colors.surfaceSecondary,
      borderWidth: 1,
      borderColor: colors.border,
    },
    headerIconText: {
      color: colors.text,
      fontSize: 18,
      fontWeight: "700",
    },
    businessIdentityCard: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 13,
      paddingHorizontal: 13,
      paddingVertical: 11,
      marginBottom: 22,
    },
    businessIdentityTop: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      gap: 10,
    },
    businessIdentityInfo: {
      flex: 1,
      minWidth: 0,
    },
    businessNameRow: {
      flexDirection: "row",
      alignItems: "center",
      gap: 7,
    },
    connectionDot: {
      width: 8,
      height: 8,
      borderRadius: 4,
      backgroundColor: colors.success,
    },
    businessIdentityName: {
      color: colors.text,
      fontSize: 13,
      fontWeight: "800",
      flexShrink: 1,
    },
    businessIdentityMeta: {
      color: colors.textSecondary,
      fontSize: 10,
      marginTop: 5,
      marginLeft: 15,
      textTransform: "capitalize",
    },
    connectionBadge: {
      backgroundColor: colors.primarySoft,
      paddingHorizontal: 9,
      paddingVertical: 5,
      borderRadius: 8,
    },
    connectionBadgeText: {
      color: colors.primary,
      fontSize: 8,
      fontWeight: "800",
      letterSpacing: 0.7,
    },
    businessIdentityDivider: {
      height: 1,
      backgroundColor: colors.border,
      marginTop: 10,
      marginBottom: 8,
    },
    businessOwnerText: {
      color: colors.muted,
      fontSize: 9,
      fontWeight: "600",
    },
    backButton: {
      paddingVertical: 8,
      paddingRight: 12,
    },
    backText: {
      color: colors.primary,
      fontSize: 14,
      fontWeight: "700",
    },
    headerBrand: {
      color: colors.text,
      fontSize: 17,
      fontWeight: "800",
      letterSpacing: 3,
    },
    titleSection: {
      marginBottom: 22,
    },
    eyebrow: {
      color: colors.primary,
      fontSize: 10,
      fontWeight: "800",
      letterSpacing: 2,
      marginBottom: 8,
    },
    title: {
      color: colors.text,
      fontSize: 29,
      fontWeight: "800",
    },
    subtitle: {
      color: colors.textSecondary,
      fontSize: 13,
      lineHeight: 20,
      marginTop: 8,
    },
    metricsGrid: {
      flexDirection: "row",
      gap: 9,
      marginBottom: 12,
    },
    metricCard: {
      flex: 1,
      minWidth: 0,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 13,
      padding: 12,
    },
    metricLabel: {
      color: colors.textSecondary,
      fontSize: 10,
      fontWeight: "600",
    },
    metricValue: {
      color: colors.text,
      fontSize: 23,
      fontWeight: "800",
      marginTop: 8,
    },
    valuationCard: {
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 14,
      padding: 15,
      marginBottom: 8,
    },
    valuationTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
    valuationLabel: { color: colors.textSecondary, fontSize: 9, fontWeight: "800", letterSpacing: 1.2 },
    valuationValue: { color: colors.text, fontSize: 25, fontWeight: "900", marginTop: 6 },
    valuationNote: { color: colors.textSecondary, fontSize: 10, marginTop: 4 },
    valuationIcon: { width: 42, height: 42, borderRadius: 13, backgroundColor: colors.primarySoft, alignItems: "center", justifyContent: "center" },
    valuationIconText: { color: colors.primary, fontSize: 22, fontWeight: "900" },
    valuationWarning: { color: colors.warning, fontSize: 10, fontWeight: "700", marginTop: 10 },
    valuationComplete: { color: colors.success, fontSize: 10, fontWeight: "600", marginTop: 10 },
    filterHeading: { color: colors.textSecondary, fontSize: 9, fontWeight: "800", letterSpacing: 1.1, marginBottom: 8, marginTop: 3 },
    categoryFilterRow: { gap: 7, paddingBottom: 12 },
    categoryChip: { paddingHorizontal: 13, paddingVertical: 8, borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
    categoryChipActive: { backgroundColor: colors.primary, borderColor: colors.primary },
    categoryChipText: { color: colors.textSecondary, fontSize: 10, fontWeight: "700" },
    categoryChipTextActive: { color: "#FFFFFF" },
    stockStatusRow: { flexDirection: "row", flexWrap: "wrap", gap: 7, marginBottom: 12 },
    statusFilterChip: { borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, borderRadius: 20, paddingHorizontal: 11, paddingVertical: 7 },
    statusFilterChipActive: { borderColor: colors.primary, backgroundColor: colors.primarySoft },
    statusFilterText: { color: colors.textSecondary, fontSize: 10, fontWeight: "700" },
    statusFilterTextActive: { color: colors.primary },
    productCommercialRow: { flexDirection: "row", gap: 8, borderTopWidth: 1, borderTopColor: colors.border, marginTop: 13, paddingTop: 11 },
    commercialCell: { flex: 1, minWidth: 0 },
    commercialValue: { color: colors.text, fontSize: 12, fontWeight: "800", marginTop: 4 },
    productCardMetaRow: { flexDirection: "row", justifyContent: "space-between", gap: 8, marginTop: 9 },
    productCardMetaText: { color: colors.textSecondary, fontSize: 9, flexShrink: 1 },
    sectionHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginTop: 20,
      marginBottom: 12,
    },
    sectionTitle: {
      color: colors.text,
      fontSize: 16,
      fontWeight: "700",
    },
    sectionHint: {
      color: colors.textSecondary,
      fontSize: 11,
    },
    operationsGrid: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 9,
    },
    operationCard: {
      width: "48%",
      flexGrow: 1,
      backgroundColor: colors.surface,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 13,
      padding: 14,
    },
    operationTitle: {
      color: colors.text,
      fontSize: 13,
      fontWeight: "700",
    },
    operationHint: {
      color: colors.textSecondary,
      fontSize: 11,
      marginTop: 6,
    },
    tabs: {
      flexDirection: "row",
      backgroundColor: colors.surfaceSecondary,
      borderRadius: 11,
      padding: 4,
      gap: 3,
      marginBottom: 13,
    },
    tab: {
      flex: 1,
      paddingVertical: 10,
      borderRadius: 8,
      alignItems: "center",
    },
    activeTab: {
      backgroundColor: colors.surface,
    },
    tabText: {
      color: colors.textSecondary,
      fontSize: 11,
      fontWeight: "600",
    },
    activeTabText: {
      color: colors.primary,
      fontWeight: "800",
    },
    searchInput: {
      backgroundColor: colors.surface,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 11,
      color: colors.text,
      paddingHorizontal: 14,
      paddingVertical: 12,
      fontSize: 13,
      marginBottom: 12,
    },
    balanceCard: {
      backgroundColor: colors.surface,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 14,
      padding: 15,
      marginBottom: 10,
    },
    balanceTop: {
      flexDirection: "row",
      justifyContent: "space-between",
      alignItems: "flex-start",
      gap: 10,
    },
    productInfo: {
      flex: 1,
    },
    productName: {
      color: colors.text,
      fontSize: 14,
      fontWeight: "700",
    },
    productMeta: {
      color: colors.textSecondary,
      fontSize: 10,
      marginTop: 5,
    },
    statusPill: {
      backgroundColor: colors.success + "18",
      borderRadius: 20,
      paddingHorizontal: 9,
      paddingVertical: 5,
    },
    warningPill: {
      backgroundColor: colors.warning + "18",
    },
    dangerPill: {
      backgroundColor: colors.danger + "18",
    },
    statusText: {
      color: colors.success,
      fontSize: 10,
      fontWeight: "700",
    },
    quantityRow: {
      flexDirection: "row",
      gap: 45,
      borderTopWidth: 1,
      borderTopColor: colors.border,
      marginTop: 14,
      paddingTop: 12,
    },
    smallLabel: {
      color: colors.textSecondary,
      fontSize: 10,
    },
    quantityValue: {
      color: colors.text,
      fontSize: 22,
      fontWeight: "800",
      marginTop: 4,
    },
    quantitySecondary: {
      color: colors.text,
      fontSize: 17,
      fontWeight: "700",
      marginTop: 6,
    },
    cardActions: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 7,
      marginTop: 14,
    },
    smallAction: {
      borderWidth: 1,
      borderColor: colors.border,
      backgroundColor: colors.surfaceSecondary,
      borderRadius: 8,
      paddingHorizontal: 10,
      paddingVertical: 8,
      alignSelf: "flex-start",
      marginTop: 10,
    },
    smallActionText: {
      color: colors.primary,
      fontSize: 10,
      fontWeight: "700",
    },
    pagination: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginTop: 12,
    },
    pageButton: {
      backgroundColor: colors.surface,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 9,
      paddingHorizontal: 12,
      paddingVertical: 9,
    },
    pageButtonText: {
      color: colors.primary,
      fontSize: 11,
      fontWeight: "700",
    },
    pageLabel: {
      color: colors.textSecondary,
      fontSize: 11,
    },
    disabled: {
      opacity: 0.4,
    },
    lowStockQuantity: {
      color: colors.text,
      fontSize: 18,
      fontWeight: "800",
      marginTop: 12,
    },
    movementCard: {
      backgroundColor: colors.surface,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 13,
      padding: 14,
      marginTop: 10,
    },
    movementQuantity: {
      fontSize: 16,
      fontWeight: "800",
    },
    movementDetail: {
      color: colors.text,
      fontSize: 12,
      fontWeight: "700",
      marginTop: 12,
    },
    filterRow: {
      flexDirection: "row",
      flexWrap: "wrap",
      gap: 7,
      marginTop: 12,
      marginBottom: 5,
    },
    filterChip: {
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 20,
      paddingHorizontal: 10,
      paddingVertical: 7,
    },
    filterChipActive: {
      backgroundColor: colors.primarySoft,
      borderColor: colors.primary,
    },
    filterChipText: {
      color: colors.textSecondary,
      fontSize: 10,
      fontWeight: "600",
    },
    filterChipTextActive: {
      color: colors.primary,
    },
    emptyCard: {
      backgroundColor: colors.surface,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 13,
      padding: 20,
      marginTop: 8,
    },
    emptyTitle: {
      color: colors.text,
      fontSize: 14,
      fontWeight: "700",
    },
    emptyMessage: {
      color: colors.textSecondary,
      fontSize: 12,
      lineHeight: 19,
      marginTop: 7,
    },
    loader: {
      marginVertical: 25,
    },
    errorCard: {
      backgroundColor: colors.danger + "15",
      borderColor: colors.danger,
      borderWidth: 1,
      borderRadius: 12,
      padding: 14,
      marginBottom: 12,
    },
    errorText: {
      color: colors.danger,
      fontSize: 12,
    },
    retryText: {
      color: colors.primary,
      fontWeight: "700",
      marginTop: 10,
    },
    modalBackdrop: {
      flex: 1,
      backgroundColor: "rgba(0,0,0,0.55)",
      justifyContent: "center",
      padding: 18,
    },
    modalCard: {
      maxHeight: "88%",
      backgroundColor: colors.surface,
      borderRadius: 18,
      padding: 18,
    },
    modalHeader: {
      flexDirection: "row",
      alignItems: "center",
      justifyContent: "space-between",
      marginBottom: 20,
    },
    modalTitle: {
      color: colors.text,
      fontSize: 18,
      fontWeight: "800",
      flex: 1,
    },
    closeText: {
      color: colors.textSecondary,
      fontSize: 19,
      padding: 5,
    },
    inputLabel: {
      color: colors.text,
      fontSize: 12,
      fontWeight: "700",
      marginTop: 13,
      marginBottom: 8,
    },
    textInput: {
      color: colors.text,
      backgroundColor: colors.surfaceSecondary,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 10,
      paddingHorizontal: 13,
      paddingVertical: 12,
      fontSize: 13,
    },
    multilineInput: {
      minHeight: 75,
      textAlignVertical: "top",
    },
    selectInput: {
      backgroundColor: colors.surfaceSecondary,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 10,
      paddingHorizontal: 13,
      paddingVertical: 14,
      flexDirection: "row",
      justifyContent: "space-between",
    },
    selectText: {
      color: colors.text,
      fontSize: 13,
    },
    selectArrow: {
      color: colors.textSecondary,
    },
    segmentRow: {
      flexDirection: "row",
      gap: 8,
    },
    segment: {
      flex: 1,
      borderWidth: 1,
      borderColor: colors.border,
      borderRadius: 9,
      paddingVertical: 11,
      alignItems: "center",
    },
    segmentActive: {
      backgroundColor: colors.primarySoft,
      borderColor: colors.primary,
    },
    segmentText: {
      color: colors.textSecondary,
      fontSize: 12,
      fontWeight: "600",
    },
    segmentTextActive: {
      color: colors.primary,
      fontWeight: "800",
    },
    formError: {
      color: colors.danger,
      fontSize: 12,
      marginTop: 14,
      lineHeight: 18,
    },
    modalActions: {
      flexDirection: "row",
      gap: 9,
      marginTop: 22,
    },
    cancelButton: {
      flex: 1,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 10,
      paddingVertical: 13,
      alignItems: "center",
    },
    cancelText: {
      color: colors.text,
      fontSize: 12,
      fontWeight: "700",
    },
    saveButton: {
      flex: 1.5,
      backgroundColor: colors.primary,
      borderRadius: 10,
      paddingVertical: 13,
      alignItems: "center",
    },
    saveText: {
      color: "#FFFFFF",
      fontSize: 12,
      fontWeight: "800",
    },
    pickerCard: {
      maxHeight: "75%",
      backgroundColor: colors.surface,
      borderRadius: 16,
      padding: 17,
    },
    pickerList: {
      maxHeight: 420,
    },
    pickerItem: {
      paddingVertical: 13,
      borderBottomWidth: 1,
      borderBottomColor: colors.border,
    },
    footer: {
      alignItems: "center",
      marginTop: 35,
      paddingTop: 18,
      borderTopWidth: 1,
      borderTopColor: colors.border,
    },
    footerText: {
      color: colors.muted,
      fontSize: 9,
      letterSpacing: 1,
    },
  });
}
