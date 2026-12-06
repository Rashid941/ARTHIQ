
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
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";

import { useAuth } from "../../contexts/AuthContext";
import { useTheme } from "../../contexts/ThemeContext";
import { useLanguage } from "../../contexts/LanguageContext";
import { apiRequest } from "../../services/api";
import { getStoredAccessToken } from "../../services/session";

type Product = {
    id?: string;
    product_id?: string;
    _id?: string;
    name: string;
    sku?: string;
    barcode?: string;
    category?: string;
    description?: string;
    unit?: string;
    purchase_price: number;
    selling_price: number;
    tax_rate?: number;
    is_active?: boolean;
};

type ProductListResponse = {
    total: number;
    page: number;
    page_size: number;
    total_pages: number;
    products: Product[];
};

type ProductForm = {
    name: string;
    sku: string;
    barcode: string;
    category: string;
    description: string;
    unit: string;
    purchase_price: string;
    selling_price: string;
    tax_rate: string;
};

const PAGE_SIZE = 10;

const EMPTY_FORM: ProductForm = {
    name: "",
    sku: "",
    barcode: "",
    category: "",
    description: "",
    unit: "pcs",
    purchase_price: "",
    selling_price: "",
    tax_rate: "0",
};

const copy = {
    en: {
        title: "Products",
        subtitle: "Manage your business catalogue",
        add: "Add Product",
        search: "Search product name or SKU",
        category: "Filter by category",
        apply: "Apply Filters",
        clear: "Clear",
        loading: "Loading products...",
        retry: "Retry",
        empty: "No products found",
        emptyHint: "Add your first product to start managing your catalogue.",
        noBusiness: "No business profile is linked to this account.",
        total: "Total products",
        selling: "Selling price",
        purchase: "Purchase price",
        edit: "Edit",
        delete: "Delete",
        addTitle: "Add New Product",
        editTitle: "Edit Product",
        name: "Product name *",
        sku: "SKU",
        barcode: "Barcode",
        categoryLabel: "Category",
        description: "Description",
        unit: "Unit",
        purchasePrice: "Purchase price (₹) *",
        sellingPrice: "Selling price (₹) *",
        tax: "GST rate (%)",
        save: "Save Product",
        saving: "Saving...",
        cancel: "Cancel",
        required: "Product name and valid prices are required.",
        invalidPrice: "Prices and GST rate must be valid non-negative numbers.",
        deleteTitle: "Delete this product?",
        deleteHint: "This will deactivate the product. Historical sales records are not deleted.",
        confirmDelete: "Delete Product",
        deleting: "Deleting...",
        previous: "Previous",
        next: "Next",
        page: "Page",
        of: "of",
        loadError: "Unable to load products.",
        saveError: "Unable to save product.",
        deleteError: "Unable to delete product.",
        successAdd: "Product added successfully.",
        successEdit: "Product updated successfully.",
        successDelete: "Product deleted successfully.",
        close: "Close",
        active: "Active",
        inactive: "Inactive",
        refresh: "Pull down to refresh",
    },
    hinglish: {
        title: "Products",
        subtitle: "Apne business ke products manage karo",
        add: "Product Add Karo",
        search: "Product name ya SKU search karo",
        category: "Category filter",
        apply: "Filter Lagao",
        clear: "Clear",
        loading: "Products load ho rahe hain...",
        retry: "Dobara Try Karo",
        empty: "Koi product nahi mila",
        emptyHint: "Catalogue manage karne ke liye pehla product add karo.",
        noBusiness: "Is account se koi business profile linked nahi hai.",
        total: "Total products",
        selling: "Selling price",
        purchase: "Purchase price",
        edit: "Edit",
        delete: "Delete",
        addTitle: "Naya Product Add Karo",
        editTitle: "Product Edit Karo",
        name: "Product name *",
        sku: "SKU",
        barcode: "Barcode",
        categoryLabel: "Category",
        description: "Description",
        unit: "Unit",
        purchasePrice: "Purchase price (₹) *",
        sellingPrice: "Selling price (₹) *",
        tax: "GST rate (%)",
        save: "Product Save Karo",
        saving: "Save ho raha hai...",
        cancel: "Cancel",
        required: "Product name aur valid prices required hain.",
        invalidPrice: "Prices aur GST rate valid non-negative numbers hone chahiye.",
        deleteTitle: "Product delete karna hai?",
        deleteHint: "Product deactivate hoga. Purane sales records delete nahi honge.",
        confirmDelete: "Product Delete Karo",
        deleting: "Delete ho raha hai...",
        previous: "Previous",
        next: "Next",
        page: "Page",
        of: "of",
        loadError: "Products load nahi ho paaye.",
        saveError: "Product save nahi ho paaya.",
        deleteError: "Product delete nahi ho paaya.",
        successAdd: "Product successfully add ho gaya.",
        successEdit: "Product successfully update ho gaya.",
        successDelete: "Product successfully delete ho gaya.",
        close: "Close",
        active: "Active",
        inactive: "Inactive",
        refresh: "Refresh karne ke liye neeche kheecho",
    },
    hi: {
        title: "उत्पाद",
        subtitle: "अपने व्यवसाय के उत्पाद प्रबंधित करें",
        add: "उत्पाद जोड़ें",
        search: "उत्पाद का नाम या SKU खोजें",
        category: "श्रेणी से फ़िल्टर करें",
        apply: "फ़िल्टर लागू करें",
        clear: "साफ़ करें",
        loading: "उत्पाद लोड हो रहे हैं...",
        retry: "पुनः प्रयास करें",
        empty: "कोई उत्पाद नहीं मिला",
        emptyHint: "अपनी सूची प्रबंधित करने के लिए पहला उत्पाद जोड़ें।",
        noBusiness: "इस खाते से कोई व्यवसाय प्रोफ़ाइल जुड़ी नहीं है।",
        total: "कुल उत्पाद",
        selling: "विक्रय मूल्य",
        purchase: "खरीद मूल्य",
        edit: "संपादित करें",
        delete: "हटाएँ",
        addTitle: "नया उत्पाद जोड़ें",
        editTitle: "उत्पाद संपादित करें",
        name: "उत्पाद का नाम *",
        sku: "SKU",
        barcode: "बारकोड",
        categoryLabel: "श्रेणी",
        description: "विवरण",
        unit: "इकाई",
        purchasePrice: "खरीद मूल्य (₹) *",
        sellingPrice: "विक्रय मूल्य (₹) *",
        tax: "GST दर (%)",
        save: "उत्पाद सहेजें",
        saving: "सहेजा जा रहा है...",
        cancel: "रद्द करें",
        required: "उत्पाद का नाम और सही मूल्य आवश्यक हैं।",
        invalidPrice: "मूल्य और GST दर शून्य से कम नहीं हो सकते।",
        deleteTitle: "यह उत्पाद हटाएँ?",
        deleteHint: "उत्पाद निष्क्रिय होगा। पुराने बिक्री रिकॉर्ड नहीं हटेंगे।",
        confirmDelete: "उत्पाद हटाएँ",
        deleting: "हटाया जा रहा है...",
        previous: "पिछला",
        next: "अगला",
        page: "पृष्ठ",
        of: "में से",
        loadError: "उत्पाद लोड नहीं हो पाए।",
        saveError: "उत्पाद सहेजा नहीं जा सका।",
        deleteError: "उत्पाद हटाया नहीं जा सका।",
        successAdd: "उत्पाद सफलतापूर्वक जोड़ा गया।",
        successEdit: "उत्पाद सफलतापूर्वक अपडेट हुआ।",
        successDelete: "उत्पाद सफलतापूर्वक हटाया गया।",
        close: "बंद करें",
        active: "सक्रिय",
        inactive: "निष्क्रिय",
        refresh: "रिफ्रेश करने के लिए नीचे खींचें",
    },
};

function getProductId(product: Product): string {
    return String(product.id || product.product_id || product._id || "");
}

function parseNonNegativeNumber(value: string): number | null {
    if (!value.trim()) return null;

    const parsed = Number(value);

    if (!Number.isFinite(parsed) || parsed < 0) return null;

    return parsed;
}

function formatCurrency(value: number | undefined): string {
    return new Intl.NumberFormat("en-IN", {
        style: "currency",
        currency: "INR",
        maximumFractionDigits: 2,
    }).format(Number(value || 0));
}

export default function ProductsScreen() {
    const router = useRouter();
    const { user } = useAuth();
    const { colors } = useTheme();
    const { language } = useLanguage();

    const text = copy[language];
    const business = user?.businesses?.[0];
    const businessId = business?.business_id;

    const [products, setProducts] = useState<Product[]>([]);
    const [total, setTotal] = useState(0);
    const [page, setPage] = useState(1);
    const [totalPages, setTotalPages] = useState(1);

    const [searchInput, setSearchInput] = useState("");
    const [categoryInput, setCategoryInput] = useState("");
    const [activeSearch, setActiveSearch] = useState("");
    const [activeCategory, setActiveCategory] = useState("");

    const [loading, setLoading] = useState(true);
    const [refreshing, setRefreshing] = useState(false);
    const [error, setError] = useState("");

    const [formVisible, setFormVisible] = useState(false);
    const [editingProduct, setEditingProduct] = useState<Product | null>(null);
    const [form, setForm] = useState<ProductForm>(EMPTY_FORM);
    const [formError, setFormError] = useState("");
    const [saving, setSaving] = useState(false);

    const [deletingProduct, setDeletingProduct] = useState<Product | null>(null);
    const [deleting, setDeleting] = useState(false);

    const styles = useMemo(() => createStyles(colors), [colors]);

    const loadProducts = useCallback(async (showLoader = true) => {
        if (!businessId) {
            setProducts([]);
            setTotal(0);
            setLoading(false);
            setRefreshing(false);
            return;
        }

        try {
            if (showLoader) setLoading(true);
            setError("");

            const token = await getStoredAccessToken();

            if (!token) {
                throw new Error("Authentication session not found. Please sign in again.");
            }

            const params = [
                `page=${page}`,
                `page_size=${PAGE_SIZE}`,
            ];

            if (activeSearch.trim()) {
                params.push(`search=${encodeURIComponent(activeSearch.trim())}`);
            }

            if (activeCategory.trim()) {
                params.push(`category=${encodeURIComponent(activeCategory.trim())}`);
            }

            const path =
                `/api/products/businesses/${encodeURIComponent(businessId)}` +
                `?${params.join("&")}`;

            const response = await apiRequest<ProductListResponse>(
                path,
                {},
                token
            );

            setProducts(Array.isArray(response.products) ? response.products : []);
            setTotal(Number(response.total || 0));
            setTotalPages(Math.max(1, Number(response.total_pages || 1)));
        } catch (err) {
            setError(err instanceof Error ? err.message : text.loadError);
        } finally {
            setLoading(false);
            setRefreshing(false);
        }
    }, [businessId, page, activeSearch, activeCategory, text.loadError]);

    useEffect(() => {
        loadProducts();
    }, [loadProducts]);

    const onRefresh = () => {
        setRefreshing(true);
        loadProducts(false);
    };

    const applyFilters = () => {
        setPage(1);
        setActiveSearch(searchInput.trim());
        setActiveCategory(categoryInput.trim());
    };

    const clearFilters = () => {
        setSearchInput("");
        setCategoryInput("");
        setActiveSearch("");
        setActiveCategory("");
        setPage(1);
    };

    const openAddForm = () => {
        setEditingProduct(null);
        setForm(EMPTY_FORM);
        setFormError("");
        setFormVisible(true);
    };

    const openEditForm = (product: Product) => {
        setEditingProduct(product);
        setForm({
            name: product.name || "",
            sku: product.sku || "",
            barcode: product.barcode || "",
            category: product.category || "",
            description: product.description || "",
            unit: product.unit || "pcs",
            purchase_price: String(product.purchase_price ?? ""),
            selling_price: String(product.selling_price ?? ""),
            tax_rate: String(product.tax_rate ?? 0),
        });
        setFormError("");
        setFormVisible(true);
    };

    const updateField = (field: keyof ProductForm, value: string) => {
        setForm((previous) => ({ ...previous, [field]: value }));
    };

    const saveProduct = async () => {
        if (!businessId) return;

        const name = form.name.trim();
        const purchasePrice = parseNonNegativeNumber(form.purchase_price);
        const sellingPrice = parseNonNegativeNumber(form.selling_price);
        const taxRate = parseNonNegativeNumber(form.tax_rate || "0");

        if (!name || purchasePrice === null || sellingPrice === null) {
            setFormError(text.required);
            return;
        }

        if (taxRate === null) {
            setFormError(text.invalidPrice);
            return;
        }

        const payload = {
            name,
            sku: form.sku.trim(),
            barcode: form.barcode.trim(),
            category: form.category.trim(),
            description: form.description.trim(),
            unit: form.unit.trim() || "pcs",
            purchase_price: purchasePrice,
            selling_price: sellingPrice,
            tax_rate: taxRate,
        };

        try {
            setSaving(true);
            setFormError("");

            const token = await getStoredAccessToken();

            if (!token) {
                throw new Error("Authentication session not found. Please sign in again.");
            }

            if (editingProduct) {
                const productId = getProductId(editingProduct);

                if (!productId) {
                    throw new Error("Product ID is missing. Cannot update this product.");
                }

                await apiRequest(
                    `/api/products/businesses/${encodeURIComponent(businessId)}/${encodeURIComponent(productId)}`,
                    {
                        method: "PATCH",
                        body: JSON.stringify(payload),
                    },
                    token
                );
            } else {
                await apiRequest(
                    `/api/products/businesses/${encodeURIComponent(businessId)}`,
                    {
                        method: "POST",
                        body: JSON.stringify(payload),
                    },
                    token
                );
            }

            setFormVisible(false);
            setEditingProduct(null);
            setForm(EMPTY_FORM);

            if (!editingProduct && page !== 1) {
                setPage(1);
            } else {
                await loadProducts(false);
            }
        } catch (err) {
            setFormError(err instanceof Error ? err.message : text.saveError);
        } finally {
            setSaving(false);
        }
    };

    const confirmDelete = async () => {
        if (!businessId || !deletingProduct) return;

        const productId = getProductId(deletingProduct);

        if (!productId) {
            setError("Product ID is missing. Cannot delete this product.");
            setDeletingProduct(null);
            return;
        }

        try {
            setDeleting(true);

            const token = await getStoredAccessToken();

            if (!token) {
                throw new Error("Authentication session not found. Please sign in again.");
            }

            await apiRequest(
                `/api/products/businesses/${encodeURIComponent(businessId)}/${encodeURIComponent(productId)}`,
                { method: "DELETE" },
                token
            );

            setDeletingProduct(null);

            if (products.length === 1 && page > 1) {
                setPage((current) => current - 1);
            } else {
                await loadProducts(false);
            }
        } catch (err) {
            setError(err instanceof Error ? err.message : text.deleteError);
            setDeletingProduct(null);
        } finally {
            setDeleting(false);
        }
    };

    const goBack = () => {
        if (router.canGoBack()) router.back();
        else router.replace("/(tabs)");
    };

    const renderField = (
        label: string,
        field: keyof ProductForm,
        options?: {
            keyboardType?: "default" | "decimal-pad" | "number-pad";
            multiline?: boolean;
            placeholder?: string;
        }
    ) => (
        <View style={styles.fieldGroup}>
            <Text style={styles.fieldLabel}>{label}</Text>
            <TextInput
                value={form[field]}
                onChangeText={(value) => updateField(field, value)}
                placeholder={options?.placeholder || label}
                placeholderTextColor={colors.muted}
                keyboardType={options?.keyboardType || "default"}
                multiline={options?.multiline}
                textAlignVertical={options?.multiline ? "top" : "center"}
                style={[
                    styles.input,
                    options?.multiline ? styles.multilineInput : undefined,
                ]}
                editable={!saving}
                autoCapitalize={field === "sku" || field === "barcode" ? "characters" : "sentences"}
            />
        </View>
    );

    return (
        <SafeAreaView style={styles.safeArea} edges={["top", "left", "right"]}>
            <View style={styles.header}>
                <Pressable onPress={goBack} style={styles.backButton}>
                    <Text style={styles.backText}>‹</Text>
                </Pressable>

                <View style={styles.headerText}>
                    <Text style={styles.headerTitle}>{text.title}</Text>
                    <Text style={styles.headerSubtitle}>
                        {business?.business_name || text.subtitle}
                    </Text>
                </View>

                <Pressable onPress={openAddForm} style={styles.addButton}>
                    <Text style={styles.addButtonText}>＋</Text>
                </Pressable>
            </View>

            {!businessId ? (
                <View style={styles.centerState}>
                    <Text style={styles.emptyTitle}>{text.noBusiness}</Text>
                </View>
            ) : (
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
                    <View style={styles.summaryCard}>
                        <Text style={styles.summaryLabel}>{text.total}</Text>
                        <Text style={styles.summaryValue}>{total}</Text>
                    </View>

                    <View style={styles.filterCard}>
                        <TextInput
                            value={searchInput}
                            onChangeText={setSearchInput}
                            placeholder={text.search}
                            placeholderTextColor={colors.muted}
                            style={styles.filterInput}
                            returnKeyType="search"
                            onSubmitEditing={applyFilters}
                        />

                        <TextInput
                            value={categoryInput}
                            onChangeText={setCategoryInput}
                            placeholder={text.category}
                            placeholderTextColor={colors.muted}
                            style={styles.filterInput}
                            returnKeyType="search"
                            onSubmitEditing={applyFilters}
                        />

                        <View style={styles.filterActions}>
                            <Pressable style={styles.filterButton} onPress={applyFilters}>
                                <Text style={styles.filterButtonText}>{text.apply}</Text>
                            </Pressable>
                            <Pressable style={styles.clearButton} onPress={clearFilters}>
                                <Text style={styles.clearButtonText}>{text.clear}</Text>
                            </Pressable>
                        </View>
                    </View>

                    {loading ? (
                        <View style={styles.centerState}>
                            <ActivityIndicator size="large" color={colors.primary} />
                            <Text style={styles.stateText}>{text.loading}</Text>
                        </View>
                    ) : error ? (
                        <View style={styles.errorCard}>
                            <Text style={styles.errorText}>{error}</Text>
                            <Pressable style={styles.retryButton} onPress={() => loadProducts()}>
                                <Text style={styles.retryText}>{text.retry}</Text>
                            </Pressable>
                        </View>
                    ) : products.length === 0 ? (
                        <View style={styles.emptyCard}>
                            <Text style={styles.emptyIcon}>▤</Text>
                            <Text style={styles.emptyTitle}>{text.empty}</Text>
                            <Text style={styles.emptyHint}>{text.emptyHint}</Text>
                            <Pressable style={styles.primaryButton} onPress={openAddForm}>
                                <Text style={styles.primaryButtonText}>{text.add}</Text>
                            </Pressable>
                        </View>
                    ) : (
                        <>
                            {products.map((product, index) => {
                                const id = getProductId(product) || `${product.name}-${index}`;
                                const isActive = product.is_active !== false;

                                return (
                                    <View key={id} style={styles.productCard}>
                                        <View style={styles.productTop}>
                                            <View style={styles.productTitleArea}>
                                                <Text style={styles.productName}>{product.name}</Text>
                                                <Text style={styles.productMeta}>
                                                    {product.sku ? `SKU: ${product.sku}` : "SKU: —"}
                                                    {product.category ? `  ·  ${product.category}` : ""}
                                                </Text>
                                            </View>

                                            <View
                                                style={[
                                                    styles.statusBadge,
                                                    isActive ? styles.activeBadge : styles.inactiveBadge,
                                                ]}
                                            >
                                                <Text
                                                    style={[
                                                        styles.statusText,
                                                        { color: isActive ? colors.success : colors.textSecondary },
                                                    ]}
                                                >
                                                    {isActive ? text.active : text.inactive}
                                                </Text>
                                            </View>
                                        </View>

                                        <View style={styles.priceRow}>
                                            <View style={styles.priceBlock}>
                                                <Text style={styles.priceLabel}>{text.purchase}</Text>
                                                <Text style={styles.priceValue}>
                                                    {formatCurrency(product.purchase_price)}
                                                </Text>
                                            </View>
                                            <View style={styles.priceBlock}>
                                                <Text style={styles.priceLabel}>{text.selling}</Text>
                                                <Text style={styles.sellingPrice}>
                                                    {formatCurrency(product.selling_price)}
                                                </Text>
                                            </View>
                                        </View>

                                        <View style={styles.productFooter}>
                                            <Text style={styles.taxText}>
                                                GST: {Number(product.tax_rate || 0)}%
                                            </Text>

                                            <View style={styles.productActions}>
                                                <Pressable
                                                    style={styles.editButton}
                                                    onPress={() => openEditForm(product)}
                                                >
                                                    <Text style={styles.editButtonText}>{text.edit}</Text>
                                                </Pressable>
                                                <Pressable
                                                    style={styles.deleteButton}
                                                    onPress={() => setDeletingProduct(product)}
                                                >
                                                    <Text style={styles.deleteButtonText}>{text.delete}</Text>
                                                </Pressable>
                                            </View>
                                        </View>
                                    </View>
                                );
                            })}

                            <View style={styles.pagination}>
                                <Pressable
                                    disabled={page <= 1}
                                    onPress={() => setPage((current) => Math.max(1, current - 1))}
                                    style={[styles.pageButton, page <= 1 && styles.disabledButton]}
                                >
                                    <Text style={styles.pageButtonText}>{text.previous}</Text>
                                </Pressable>

                                <Text style={styles.pageText}>
                                    {text.page} {page} {text.of} {totalPages}
                                </Text>

                                <Pressable
                                    disabled={page >= totalPages}
                                    onPress={() => setPage((current) => Math.min(totalPages, current + 1))}
                                    style={[
                                        styles.pageButton,
                                        page >= totalPages && styles.disabledButton,
                                    ]}
                                >
                                    <Text style={styles.pageButtonText}>{text.next}</Text>
                                </Pressable>
                            </View>
                        </>
                    )}
                </ScrollView>
            )}

            {/* ADD / EDIT PRODUCT MODAL */}
            <Modal
                visible={formVisible}
                animationType="slide"
                transparent
                onRequestClose={() => {
                    if (!saving) {
                        setFormVisible(false);
                    }
                }}
            >
                <KeyboardAvoidingView
                    style={styles.modalBackdrop}
                    behavior={Platform.OS === "ios" ? "padding" : undefined}
                >
                    <View style={styles.formModal}>
                        <View style={styles.modalHeader}>
                            <Text style={styles.modalTitle}>
                                {editingProduct ? text.editTitle : text.addTitle}
                            </Text>
                            <Pressable
                                onPress={() => !saving && setFormVisible(false)}
                                disabled={saving}
                            >
                                <Text style={styles.modalClose}>×</Text>
                            </Pressable>
                        </View>

                        <ScrollView
                            keyboardShouldPersistTaps="handled"
                            contentContainerStyle={styles.formContent}
                        >
                            {renderField(text.name, "name")}
                            {renderField(text.sku, "sku")}
                            {renderField(text.barcode, "barcode", {
                                keyboardType: "number-pad",
                            })}
                            {renderField(text.categoryLabel, "category")}
                            {renderField(text.description, "description", {
                                multiline: true,
                            })}
                            {renderField(text.unit, "unit")}
                            {renderField(text.purchasePrice, "purchase_price", {
                                keyboardType: "decimal-pad",
                            })}
                            {renderField(text.sellingPrice, "selling_price", {
                                keyboardType: "decimal-pad",
                            })}
                            {renderField(text.tax, "tax_rate", {
                                keyboardType: "decimal-pad",
                            })}

                            {formError ? (
                                <Text style={styles.formError}>{formError}</Text>
                            ) : null}

                            <View style={styles.modalActions}>
                                <Pressable
                                    style={styles.cancelButton}
                                    onPress={() => setFormVisible(false)}
                                    disabled={saving}
                                >
                                    <Text style={styles.cancelButtonText}>{text.cancel}</Text>
                                </Pressable>

                                <Pressable
                                    style={[styles.primaryButton, saving && styles.disabledButton]}
                                    onPress={saveProduct}
                                    disabled={saving}
                                >
                                    {saving ? (
                                        <ActivityIndicator color="#FFFFFF" />
                                    ) : (
                                        <Text style={styles.primaryButtonText}>{text.save}</Text>
                                    )}
                                </Pressable>
                            </View>
                        </ScrollView>
                    </View>
                </KeyboardAvoidingView>
            </Modal>

            {/* DELETE CONFIRMATION */}
            <Modal
                visible={!!deletingProduct}
                transparent
                animationType="fade"
                onRequestClose={() => {
                    if (!deleting) {
                        setDeletingProduct(null);
                    }
                }}
            >
                <View style={styles.confirmBackdrop}>
                    <View style={styles.confirmCard}>
                        <Text style={styles.modalTitle}>{text.deleteTitle}</Text>
                        <Text style={styles.confirmProductName}>
                            {deletingProduct?.name}
                        </Text>
                        <Text style={styles.confirmHint}>{text.deleteHint}</Text>

                        <View style={styles.modalActions}>
                            <Pressable
                                style={styles.cancelButton}
                                onPress={() => setDeletingProduct(null)}
                                disabled={deleting}
                            >
                                <Text style={styles.cancelButtonText}>{text.cancel}</Text>
                            </Pressable>

                            <Pressable
                                style={[styles.dangerAction, deleting && styles.disabledButton]}
                                onPress={confirmDelete}
                                disabled={deleting}
                            >
                                {deleting ? (
                                    <ActivityIndicator color="#FFFFFF" />
                                ) : (
                                    <Text style={styles.dangerActionText}>{text.confirmDelete}</Text>
                                )}
                            </Pressable>
                        </View>
                    </View>
                </View>
            </Modal>
        </SafeAreaView>
    );
}

function createStyles(colors: ReturnType<typeof useTheme>["colors"]) {
    return StyleSheet.create({
        safeArea: {
            flex: 1,
            backgroundColor: colors.background,
        },
        header: {
            flexDirection: "row",
            alignItems: "center",
            paddingHorizontal: 18,
            paddingVertical: 13,
            borderBottomWidth: 1,
            borderBottomColor: colors.border,
            backgroundColor: colors.surface,
        },
        backButton: {
            width: 40,
            height: 40,
            borderRadius: 12,
            backgroundColor: colors.surfaceSecondary,
            alignItems: "center",
            justifyContent: "center",
            marginRight: 12,
        },
        backText: {
            fontSize: 30,
            lineHeight: 34,
            color: colors.text,
            marginTop: -3,
        },
        headerText: { flex: 1 },
        headerTitle: {
            fontSize: 20,
            fontWeight: "800",
            color: colors.text,
        },
        headerSubtitle: {
            fontSize: 12,
            color: colors.textSecondary,
            marginTop: 3,
        },
        addButton: {
            width: 42,
            height: 42,
            borderRadius: 13,
            alignItems: "center",
            justifyContent: "center",
            backgroundColor: colors.primary,
        },
        addButtonText: {
            color: "#FFFFFF",
            fontSize: 26,
            lineHeight: 30,
            fontWeight: "500",
        },
        content: {
            padding: 16,
            paddingBottom: 40,
        },
        summaryCard: {
            backgroundColor: colors.surface,
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: 16,
            padding: 17,
            marginBottom: 14,
        },
        summaryLabel: {
            color: colors.textSecondary,
            fontSize: 13,
            fontWeight: "600",
        },
        summaryValue: {
            color: colors.text,
            fontSize: 28,
            fontWeight: "800",
            marginTop: 5,
        },
        filterCard: {
            backgroundColor: colors.surface,
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: 16,
            padding: 13,
            marginBottom: 16,
            gap: 10,
        },
        filterInput: {
            minHeight: 45,
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: 11,
            paddingHorizontal: 12,
            color: colors.text,
            backgroundColor: colors.background,
            fontSize: 14,
        },
        filterActions: {
            flexDirection: "row",
            gap: 9,
        },
        filterButton: {
            flex: 1,
            backgroundColor: colors.primary,
            borderRadius: 10,
            paddingVertical: 12,
            alignItems: "center",
        },
        filterButtonText: {
            color: "#FFFFFF",
            fontWeight: "700",
            fontSize: 13,
        },
        clearButton: {
            paddingHorizontal: 18,
            borderRadius: 10,
            backgroundColor: colors.surfaceSecondary,
            justifyContent: "center",
            alignItems: "center",
        },
        clearButtonText: {
            color: colors.text,
            fontWeight: "700",
            fontSize: 13,
        },
        productCard: {
            backgroundColor: colors.surface,
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: 16,
            padding: 15,
            marginBottom: 12,
        },
        productTop: {
            flexDirection: "row",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 10,
        },
        productTitleArea: { flex: 1 },
        productName: {
            color: colors.text,
            fontSize: 16,
            fontWeight: "800",
        },
        productMeta: {
            color: colors.textSecondary,
            fontSize: 12,
            marginTop: 5,
        },
        statusBadge: {
            paddingHorizontal: 9,
            paddingVertical: 5,
            borderRadius: 20,
        },
        activeBadge: { backgroundColor: colors.primarySoft },
        inactiveBadge: { backgroundColor: colors.surfaceSecondary },
        statusText: {
            fontSize: 10,
            fontWeight: "800",
        },
        priceRow: {
            flexDirection: "row",
            gap: 12,
            marginTop: 18,
            paddingTop: 13,
            borderTopWidth: 1,
            borderTopColor: colors.border,
        },
        priceBlock: { flex: 1 },
        priceLabel: {
            color: colors.textSecondary,
            fontSize: 11,
            fontWeight: "600",
        },
        priceValue: {
            color: colors.text,
            fontSize: 15,
            fontWeight: "700",
            marginTop: 5,
        },
        sellingPrice: {
            color: colors.success,
            fontSize: 15,
            fontWeight: "800",
            marginTop: 5,
        },
        productFooter: {
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
            marginTop: 15,
        },
        taxText: {
            color: colors.textSecondary,
            fontSize: 12,
        },
        productActions: {
            flexDirection: "row",
            gap: 8,
        },
        editButton: {
            paddingHorizontal: 13,
            paddingVertical: 8,
            borderRadius: 9,
            backgroundColor: colors.primarySoft,
        },
        editButtonText: {
            color: colors.primary,
            fontSize: 12,
            fontWeight: "800",
        },
        deleteButton: {
            paddingHorizontal: 13,
            paddingVertical: 8,
            borderRadius: 9,
            backgroundColor: colors.surfaceSecondary,
        },
        deleteButtonText: {
            color: colors.danger,
            fontSize: 12,
            fontWeight: "800",
        },
        centerState: {
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            padding: 30,
            minHeight: 220,
        },
        stateText: {
            color: colors.textSecondary,
            marginTop: 12,
            fontSize: 13,
        },
        errorCard: {
            padding: 18,
            borderRadius: 14,
            backgroundColor: colors.surface,
            borderWidth: 1,
            borderColor: colors.danger,
            alignItems: "center",
        },
        errorText: {
            color: colors.danger,
            fontSize: 13,
            textAlign: "center",
        },
        retryButton: {
            marginTop: 14,
            backgroundColor: colors.primary,
            paddingHorizontal: 20,
            paddingVertical: 10,
            borderRadius: 9,
        },
        retryText: {
            color: "#FFFFFF",
            fontWeight: "700",
        },
        emptyCard: {
            alignItems: "center",
            backgroundColor: colors.surface,
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: 16,
            padding: 28,
            marginTop: 3,
        },
        emptyIcon: {
            color: colors.primary,
            fontSize: 36,
            marginBottom: 10,
        },
        emptyTitle: {
            color: colors.text,
            fontSize: 17,
            fontWeight: "800",
            textAlign: "center",
        },
        emptyHint: {
            color: colors.textSecondary,
            fontSize: 13,
            textAlign: "center",
            lineHeight: 20,
            marginTop: 8,
            marginBottom: 17,
        },
        primaryButton: {
            backgroundColor: colors.primary,
            borderRadius: 10,
            paddingHorizontal: 18,
            paddingVertical: 12,
            alignItems: "center",
            justifyContent: "center",
        },
        primaryButtonText: {
            color: "#FFFFFF",
            fontWeight: "800",
            fontSize: 13,
        },
        pagination: {
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "space-between",
            marginTop: 8,
            marginBottom: 20,
        },
        pageButton: {
            backgroundColor: colors.surface,
            borderWidth: 1,
            borderColor: colors.border,
            borderRadius: 9,
            paddingHorizontal: 13,
            paddingVertical: 10,
        },
        pageButtonText: {
            color: colors.text,
            fontWeight: "700",
            fontSize: 12,
        },
        pageText: {
            color: colors.textSecondary,
            fontSize: 12,
            fontWeight: "600",
        },
        disabledButton: { opacity: 0.45 },
        modalBackdrop: {
            flex: 1,
            justifyContent: "flex-end",
            backgroundColor: "rgba(0,0,0,0.55)",
        },
        formModal: {
            maxHeight: "92%",
            backgroundColor: colors.background,
            borderTopLeftRadius: 22,
            borderTopRightRadius: 22,
            paddingTop: 18,
        },
        modalHeader: {
            flexDirection: "row",
            justifyContent: "space-between",
            alignItems: "center",
            paddingHorizontal: 20,
            paddingBottom: 14,
            borderBottomWidth: 1,
            borderBottomColor: colors.border,
        },
        modalTitle: {
            color: colors.text,
            fontSize: 18,
            fontWeight: "800",
            flex: 1,
        },
        modalClose: {
            color: colors.textSecondary,
            fontSize: 30,
            lineHeight: 32,
            paddingHorizontal: 5,
        },
        formContent: {
            paddingHorizontal: 20,
            paddingTop: 15,
            paddingBottom: 30,
        },
        fieldGroup: { marginBottom: 13 },
        fieldLabel: {
            color: colors.text,
            fontSize: 12,
            fontWeight: "700",
            marginBottom: 7,
        },
        input: {
            minHeight: 46,
            borderRadius: 10,
            borderWidth: 1,
            borderColor: colors.border,
            backgroundColor: colors.surface,
            paddingHorizontal: 12,
            color: colors.text,
            fontSize: 14,
        },
        multilineInput: {
            minHeight: 78,
            paddingTop: 12,
        },
        formError: {
            color: colors.danger,
            fontSize: 12,
            marginTop: 5,
            marginBottom: 10,
            lineHeight: 18,
        },
        modalActions: {
            flexDirection: "row",
            gap: 10,
            marginTop: 12,
        },
        cancelButton: {
            flex: 1,
            alignItems: "center",
            justifyContent: "center",
            paddingVertical: 13,
            borderRadius: 10,
            backgroundColor: colors.surfaceSecondary,
        },
        cancelButtonText: {
            color: colors.text,
            fontSize: 13,
            fontWeight: "700",
        },
        confirmBackdrop: {
            flex: 1,
            justifyContent: "center",
            padding: 22,
            backgroundColor: "rgba(0,0,0,0.58)",
        },
        confirmCard: {
            backgroundColor: colors.surface,
            borderRadius: 18,
            padding: 20,
        },
        confirmProductName: {
            color: colors.text,
            fontWeight: "800",
            fontSize: 15,
            marginTop: 13,
        },
        confirmHint: {
            color: colors.textSecondary,
            fontSize: 13,
            lineHeight: 20,
            marginTop: 8,
        },
        dangerAction: {
            flex: 1,
            backgroundColor: colors.danger,
            alignItems: "center",
            justifyContent: "center",
            paddingVertical: 13,
            borderRadius: 10,
        },
        dangerActionText: {
            color: "#FFFFFF",
            fontSize: 13,
            fontWeight: "800",
        },
    });
}
