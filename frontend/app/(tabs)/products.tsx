
import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
    ActivityIndicator,
    KeyboardAvoidingView,
    Linking,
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
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { CameraView, useCameraPermissions } from "expo-camera";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";

import { useAuth } from "../../contexts/AuthContext";
import { useTheme } from "../../contexts/ThemeContext";
import { useLanguage } from "../../contexts/LanguageContext";
import { apiRequest } from "../../services/api";
import { getStoredAccessToken } from "../../services/session";
import {
    normalizeScannedBarcode,
    PRODUCT_BARCODE_TYPES,
    summarizeBarcodeDecode,
} from "../../services/products/barcode";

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

type BarcodeLookupResult = {
    barcode: string;
    product: Product | null;
};

type BarcodeFormatResult = {
    format: string;
    length: number | null;
    decoded: boolean;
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
        search: "Search product name, SKU or barcode",
        scanBarcode: "Scan barcode",
        scanBarcodeIntoField: "Scan into barcode field",
        barcodeLookupTitle: "Barcode lookup",
        cameraPermissionTitle: "Camera access needed",
        cameraPermissionHint: "Allow camera access to scan product barcodes. ARTHIQ only looks up the current business catalogue.",
        allowCamera: "Allow camera",
        openAppSettings: "Open app settings",
        cameraUnsupported: "Camera scanning is unavailable here. Enter the barcode manually.",
        cameraRequestError: "Camera permission could not be requested. You can enter the barcode manually.",
        torchOn: "Turn on torch",
        torchOff: "Turn off torch",
        manualBarcodeInput: "Enter barcode manually",
        useBarcode: "Use barcode",
        lookupBarcode: "Find product",
        lookingUpBarcode: "Looking up...",
        invalidBarcode: "Enter a barcode with 1 to 100 printable characters.",
        barcodeLookupError: "Unable to look up this barcode.",
        barcodeFound: "Product found",
        barcodeNotFound: "No product matches this barcode.",
        registerBarcodeProduct: "Register product",
        editBarcodeProduct: "Edit product",
        scanAgain: "Scan again",
        decodeOnly: "Check format only",
        decodeOnlyHint: "This developer check shows barcode type and length only. It does not search, save, or display the value.",
        barcodeFormat: "Detected format",
        barcodeLength: "Decoded length",
        barcodeRead: "Barcode decoded; value hidden and not saved.",
        barcodeUnreadable: "No supported barcode was decoded. Try again or enter it manually.",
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
        search: "Product name, SKU ya barcode search karo",
        scanBarcode: "Barcode scan karo",
        scanBarcodeIntoField: "Barcode field mein scan karo",
        barcodeLookupTitle: "Barcode dhoondo",
        cameraPermissionTitle: "Camera permission chahiye",
        cameraPermissionHint: "Product barcode scan karne ke liye camera allow karo. ARTHIQ sirf current business catalog mein lookup karta hai.",
        allowCamera: "Camera allow karo",
        openAppSettings: "App settings kholo",
        cameraUnsupported: "Yahan camera scan available nahi. Barcode manually enter karo.",
        cameraRequestError: "Camera permission request nahi ho paayi. Barcode manually enter kar sakte ho.",
        torchOn: "Torch on karo",
        torchOff: "Torch off karo",
        manualBarcodeInput: "Barcode manually enter karo",
        useBarcode: "Barcode use karo",
        lookupBarcode: "Product dhoondo",
        lookingUpBarcode: "Lookup ho raha hai...",
        invalidBarcode: "1 se 100 printable characters wala barcode enter karo.",
        barcodeLookupError: "Barcode lookup nahi ho paaya.",
        barcodeFound: "Product mil gaya",
        barcodeNotFound: "Is barcode ka product nahi mila.",
        registerBarcodeProduct: "Product register karo",
        editBarcodeProduct: "Product edit karo",
        scanAgain: "Dobara scan karo",
        decodeOnly: "Sirf format check",
        decodeOnlyHint: "Developer check sirf barcode type aur length dikhata hai. Value search, save ya display nahi hoti.",
        barcodeFormat: "Detected format",
        barcodeLength: "Decoded length",
        barcodeRead: "Barcode decode hua; value hidden hai aur save nahi hui.",
        barcodeUnreadable: "Supported barcode decode nahi hua. Dobara try karo ya manually enter karo.",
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
        search: "उत्पाद का नाम, SKU या बारकोड खोजें",
        scanBarcode: "बारकोड स्कैन करें",
        scanBarcodeIntoField: "बारकोड फ़ील्ड में स्कैन करें",
        barcodeLookupTitle: "बारकोड खोजें",
        cameraPermissionTitle: "कैमरा अनुमति आवश्यक",
        cameraPermissionHint: "उत्पाद बारकोड स्कैन करने के लिए कैमरा अनुमति दें। ARTHIQ केवल वर्तमान व्यवसाय की सूची खोजता है।",
        allowCamera: "कैमरा अनुमति दें",
        openAppSettings: "ऐप सेटिंग खोलें",
        cameraUnsupported: "यहाँ कैमरा स्कैन उपलब्ध नहीं है। बारकोड स्वयं दर्ज करें।",
        cameraRequestError: "कैमरा अनुमति नहीं मांगी जा सकी। बारकोड स्वयं दर्ज कर सकते हैं।",
        torchOn: "टॉर्च चालू करें",
        torchOff: "टॉर्च बंद करें",
        manualBarcodeInput: "बारकोड स्वयं दर्ज करें",
        useBarcode: "बारकोड उपयोग करें",
        lookupBarcode: "उत्पाद खोजें",
        lookingUpBarcode: "खोज रहे हैं...",
        invalidBarcode: "1 से 100 प्रिंट करने योग्य वर्णों वाला बारकोड दर्ज करें।",
        barcodeLookupError: "बारकोड खोजा नहीं जा सका।",
        barcodeFound: "उत्पाद मिला",
        barcodeNotFound: "इस बारकोड का उत्पाद नहीं मिला।",
        registerBarcodeProduct: "उत्पाद पंजीकृत करें",
        editBarcodeProduct: "उत्पाद संपादित करें",
        scanAgain: "फिर स्कैन करें",
        decodeOnly: "केवल प्रारूप जांचें",
        decodeOnlyHint: "यह डेवलपर जांच केवल बारकोड प्रकार और लंबाई दिखाती है। मान खोजा, सेव या प्रदर्शित नहीं होता।",
        barcodeFormat: "पहचाना गया प्रारूप",
        barcodeLength: "डिकोड की गई लंबाई",
        barcodeRead: "बारकोड डिकोड हुआ; मान छिपा है और सेव नहीं हुआ।",
        barcodeUnreadable: "समर्थित बारकोड डिकोड नहीं हुआ। फिर प्रयास करें या स्वयं दर्ज करें।",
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
    const [scannerOpen, setScannerOpen] = useState(false);
    const [scannerPurpose, setScannerPurpose] = useState<"lookup" | "form" | "decode-only">("lookup");
    const [cameraPermission, requestCameraPermission] = useCameraPermissions();
    const barcodeHandled = useRef(false);
    const [barcodeInput, setBarcodeInput] = useState("");
    const [barcodeLookupError, setBarcodeLookupError] = useState("");
    const [barcodeLookupBusy, setBarcodeLookupBusy] = useState(false);
    const [torchEnabled, setTorchEnabled] = useState(false);
    const [barcodeResult, setBarcodeResult] = useState<BarcodeLookupResult | null>(null);
    const [barcodeFormatResult, setBarcodeFormatResult] = useState<BarcodeFormatResult | null>(null);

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

    const openAddForm = (barcode = "") => {
        setEditingProduct(null);
        setForm({ ...EMPTY_FORM, barcode });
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

    const openBarcodeScanner = (purpose: "lookup" | "form" | "decode-only") => {
        barcodeHandled.current = false;
        setTorchEnabled(false);
        setScannerPurpose(purpose);
        setBarcodeInput("");
        setBarcodeLookupError("");
        setScannerOpen(true);
    };

    const resolveBarcode = async (input: string) => {
        const barcode = normalizeScannedBarcode(input);
        if (!barcode) {
            setBarcodeLookupError(text.invalidBarcode);
            barcodeHandled.current = false;
            return;
        }
        setBarcodeInput(barcode);

        if (scannerPurpose === "decode-only") {
            setBarcodeLookupError(text.barcodeUnreadable);
            barcodeHandled.current = false;
            return;
        }
        if (scannerPurpose === "form") {
            updateField("barcode", barcode);
            setScannerOpen(false);
            return;
        }
        if (!businessId) {
            setBarcodeLookupError(text.noBusiness);
            barcodeHandled.current = false;
            return;
        }

        try {
            setBarcodeLookupBusy(true);
            setBarcodeLookupError("");
            const token = await getStoredAccessToken();
            if (!token) {
                throw new Error("Authentication session not found. Please sign in again.");
            }
            const response = await apiRequest<ProductListResponse>(
                `/api/products/businesses/${encodeURIComponent(businessId)}?barcode=${encodeURIComponent(barcode)}&page=1&page_size=2`,
                {},
                token,
            );
            const product = response.products?.find(
                (item) => item.is_active !== false && item.barcode?.trim() === barcode,
            ) ?? null;
            setScannerOpen(false);
            setBarcodeResult({ barcode, product });
        } catch (err) {
            setBarcodeLookupError(err instanceof Error ? err.message : text.barcodeLookupError);
            barcodeHandled.current = false;
        } finally {
            setBarcodeLookupBusy(false);
        }
    };

    const handleBarcodeScanned = ({
        data,
        type,
    }: {
        data: string;
        type: string;
    }) => {
        if (barcodeHandled.current) return;
        barcodeHandled.current = true;

        if (scannerPurpose === "decode-only") {
            setScannerOpen(false);
            setBarcodeFormatResult(summarizeBarcodeDecode(type, data));
            return;
        }

        const barcode = normalizeScannedBarcode(data);
        if (!barcode) {
            setBarcodeLookupError(text.invalidBarcode);
            barcodeHandled.current = false;
            return;
        }
        void resolveBarcode(barcode);
    };

    const handleManualBarcode = () => {
        const barcode = normalizeScannedBarcode(barcodeInput);
        if (!barcode) {
            setBarcodeLookupError(text.invalidBarcode);
            return;
        }
        barcodeHandled.current = true;
        void resolveBarcode(barcode);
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
                autoCapitalize={field === "sku" ? "characters" : field === "barcode" ? "none" : "sentences"}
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

                <View style={styles.headerActions}>
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={text.scanBarcode}
                        onPress={() => openBarcodeScanner("lookup")}
                        style={[styles.scanHeaderButton, { backgroundColor: colors.primarySoft }]}
                    >
                        <MaterialCommunityIcons name="barcode-scan" size={22} color={colors.primary} />
                    </Pressable>
                    {__DEV__ ? (
                        <Pressable
                            accessibilityRole="button"
                            accessibilityLabel={text.decodeOnly}
                            onPress={() => openBarcodeScanner("decode-only")}
                            style={[styles.decodeHeaderButton, { borderColor: colors.border }]}
                        >
                            <Text style={[styles.decodeHeaderText, { color: colors.textSecondary }]}>QA</Text>
                        </Pressable>
                    ) : null}
                    <Pressable
                        accessibilityRole="button"
                        accessibilityLabel={text.add}
                        onPress={() => openAddForm()}
                        style={styles.addButton}
                    >
                        <Text style={styles.addButtonText}>＋</Text>
                    </Pressable>
                </View>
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
                            <Pressable style={styles.primaryButton} onPress={() => openAddForm()}>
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
                            {renderField(text.barcode, "barcode")}
                            <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={text.scanBarcodeIntoField}
                                onPress={() => openBarcodeScanner("form")}
                                style={[styles.scanIntoBarcodeButton, { borderColor: colors.border }]}
                            >
                                <MaterialCommunityIcons name="barcode-scan" size={18} color={colors.primary} />
                                <Text style={[styles.scanIntoBarcodeText, { color: colors.primary }]}>
                                    {text.scanBarcodeIntoField}
                                </Text>
                            </Pressable>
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

            <Modal
                visible={scannerOpen}
                animationType="slide"
                onRequestClose={() => {
                    barcodeHandled.current = false;
                    setTorchEnabled(false);
                    setScannerOpen(false);
                }}
            >
                <View style={styles.scannerScreen}>
                    {cameraPermission?.granted && Platform.OS !== "web" ? (
                        <CameraView
                            style={StyleSheet.absoluteFill}
                            facing="back"
                            enableTorch={torchEnabled}
                            barcodeScannerSettings={{ barcodeTypes: [...PRODUCT_BARCODE_TYPES] }}
                            onBarcodeScanned={handleBarcodeScanned}
                        />
                    ) : null}
                    <SafeAreaView style={styles.scannerSafeArea} edges={["top", "bottom"]}>
                        <View style={styles.scannerHeader}>
                            <View style={styles.scannerTitleGroup}>
                                <Text style={styles.scannerTitle}>{text.barcodeLookupTitle}</Text>
                                {scannerPurpose === "decode-only" ? (
                                    <Text style={styles.scannerSubtitle}>{text.decodeOnlyHint}</Text>
                                ) : null}
                            </View>
                            <Pressable
                                accessibilityRole="button"
                                accessibilityLabel={text.close}
                                onPress={() => {
                                    barcodeHandled.current = false;
                                    setTorchEnabled(false);
                                    setScannerOpen(false);
                                }}
                                style={styles.scannerClose}
                            >
                                <MaterialCommunityIcons name="close" size={23} color="#FFFFFF" />
                            </Pressable>
                        </View>

                        {cameraPermission?.granted && Platform.OS !== "web" ? (
                            <View style={styles.scannerGuide}>
                                <View style={styles.productScanFrame} />
                                <Pressable
                                    accessibilityRole="button"
                                    accessibilityLabel={torchEnabled ? text.torchOff : text.torchOn}
                                    accessibilityState={{ checked: torchEnabled }}
                                    onPress={() => setTorchEnabled((enabled) => !enabled)}
                                    style={styles.scannerTorchButton}
                                >
                                    <MaterialCommunityIcons
                                        name={torchEnabled ? "flashlight-off" : "flashlight"}
                                        size={20}
                                        color="#FFFFFF"
                                    />
                                    <Text style={styles.scannerTorchText}>
                                        {torchEnabled ? text.torchOff : text.torchOn}
                                    </Text>
                                </Pressable>
                                <Text style={styles.scannerSubtitle}>
                                    {scannerPurpose === "decode-only" ? text.decodeOnlyHint : text.cameraPermissionHint}
                                </Text>
                            </View>
                        ) : (
                            <View style={[styles.permissionCard, { backgroundColor: colors.surface }]}>
                                <MaterialCommunityIcons name="camera-outline" size={38} color={colors.primary} />
                                <Text style={[styles.resultTitle, { color: colors.text }]}>
                                    {Platform.OS === "web" ? text.cameraUnsupported : text.cameraPermissionTitle}
                                </Text>
                                {Platform.OS !== "web" ? (
                                    <>
                                        <Text style={[styles.resultDetail, { color: colors.textSecondary }]}>
                                            {text.cameraPermissionHint}
                                        </Text>
                                        {cameraPermission?.canAskAgain === false ? (
                                            <Pressable
                                                accessibilityRole="button"
                                                onPress={() => {
                                                    void Linking.openSettings().catch(() => {
                                                        setBarcodeLookupError(text.cameraRequestError);
                                                    });
                                                }}
                                                style={[styles.primaryButton, { backgroundColor: colors.primary }]}
                                            >
                                                <Text style={styles.primaryButtonText}>{text.openAppSettings}</Text>
                                            </Pressable>
                                        ) : (
                                            <Pressable
                                                accessibilityRole="button"
                                                onPress={() => {
                                                    void requestCameraPermission().catch(() => {
                                                        setBarcodeLookupError(text.cameraRequestError);
                                                    });
                                                }}
                                                style={[styles.primaryButton, { backgroundColor: colors.primary }]}
                                            >
                                                <Text style={styles.primaryButtonText}>{text.allowCamera}</Text>
                                            </Pressable>
                                        )}
                                    </>
                                ) : null}
                            </View>
                        )}

                        {scannerPurpose !== "decode-only" ? (
                            <View style={[styles.manualBarcodePanel, { backgroundColor: colors.surface }]}>
                                <Text style={[styles.fieldLabel, { color: colors.text }]}>
                                    {text.manualBarcodeInput}
                                </Text>
                                <TextInput
                                    value={barcodeInput}
                                    onChangeText={(value) => {
                                        setBarcodeInput(value);
                                        setBarcodeLookupError("");
                                    }}
                                    placeholder={text.barcode}
                                    placeholderTextColor={colors.muted}
                                    autoCapitalize="none"
                                    autoCorrect={false}
                                    editable={!barcodeLookupBusy}
                                    accessibilityLabel={text.manualBarcodeInput}
                                    style={[
                                        styles.input,
                                        { color: colors.text, backgroundColor: colors.background },
                                    ]}
                                />
                                {barcodeLookupError ? (
                                    <Text accessibilityRole="alert" style={styles.barcodeError}>
                                        {barcodeLookupError}
                                    </Text>
                                ) : null}
                                <Pressable
                                    accessibilityRole="button"
                                    accessibilityState={{ disabled: barcodeLookupBusy }}
                                    onPress={handleManualBarcode}
                                    disabled={barcodeLookupBusy}
                                    style={[
                                        styles.primaryButton,
                                        { backgroundColor: colors.primary },
                                        barcodeLookupBusy && styles.disabledButton,
                                    ]}
                                >
                                    {barcodeLookupBusy ? (
                                        <ActivityIndicator color="#FFFFFF" />
                                    ) : (
                                        <Text style={styles.primaryButtonText}>
                                            {scannerPurpose === "form" ? text.useBarcode : text.lookupBarcode}
                                        </Text>
                                    )}
                                </Pressable>
                            </View>
                        ) : null}
                    </SafeAreaView>
                </View>
            </Modal>

            <Modal
                visible={!!barcodeResult}
                transparent
                animationType="fade"
                onRequestClose={() => setBarcodeResult(null)}
            >
                <View style={styles.confirmBackdrop}>
                    <View style={[styles.barcodeResultCard, { backgroundColor: colors.surface }]}>
                        <Text style={[styles.modalTitle, { color: colors.text }]}>
                            {barcodeResult?.product ? text.barcodeFound : text.barcodeNotFound}
                        </Text>
                        {barcodeResult?.product ? (
                            <>
                                <Text style={[styles.productName, { color: colors.text }]}>
                                    {barcodeResult.product.name}
                                </Text>
                                <Text style={[styles.resultDetail, { color: colors.textSecondary }]}>
                                    {barcodeResult.product.sku || text.sku}: {barcodeResult.product.sku || "—"}
                                </Text>
                                <Text style={[styles.resultDetail, { color: colors.textSecondary }]}>
                                    {text.selling}: {formatCurrency(barcodeResult.product.selling_price)}
                                </Text>
                                {barcodeResult.product.purchase_price !== undefined ? (
                                    <Text style={[styles.resultDetail, { color: colors.textSecondary }]}>
                                        {text.purchase}: {formatCurrency(barcodeResult.product.purchase_price)}
                                    </Text>
                                ) : null}
                                <Text style={[styles.resultDetail, { color: colors.textSecondary }]}>
                                    {text.tax}: {Number(barcodeResult.product.tax_rate || 0)}%
                                </Text>
                            </>
                        ) : (
                            <Text style={[styles.resultDetail, { color: colors.textSecondary }]}>
                                {text.barcodeNotFound}
                            </Text>
                        )}
                        <View style={styles.modalActions}>
                            {barcodeResult?.product ? (
                                <Pressable
                                    style={[styles.primaryButton, { backgroundColor: colors.primary }]}
                                    onPress={() => {
                                        const product = barcodeResult.product;
                                        setBarcodeResult(null);
                                        if (product) openEditForm(product);
                                    }}
                                >
                                    <Text style={styles.primaryButtonText}>{text.editBarcodeProduct}</Text>
                                </Pressable>
                            ) : (
                                <Pressable
                                    style={[styles.primaryButton, { backgroundColor: colors.primary }]}
                                    onPress={() => {
                                        const barcode = barcodeResult?.barcode ?? "";
                                        setBarcodeResult(null);
                                        openAddForm(barcode);
                                    }}
                                >
                                    <Text style={styles.primaryButtonText}>{text.registerBarcodeProduct}</Text>
                                </Pressable>
                            )}
                        </View>
                        <Pressable
                            accessibilityRole="button"
                            style={styles.resultActionButton}
                            onPress={() => {
                                setBarcodeResult(null);
                                openBarcodeScanner("lookup");
                            }}
                        >
                            <Text style={styles.resultActionText}>
                                {text.scanAgain}
                            </Text>
                        </Pressable>
                        <Pressable
                            accessibilityRole="button"
                            style={styles.resultActionButton}
                            onPress={() => setBarcodeResult(null)}
                        >
                            <Text style={styles.resultActionText}>
                                {text.close}
                            </Text>
                        </Pressable>
                    </View>
                </View>
            </Modal>

            <Modal
                visible={!!barcodeFormatResult}
                transparent
                animationType="fade"
                onRequestClose={() => setBarcodeFormatResult(null)}
            >
                <View style={styles.confirmBackdrop}>
                    <View style={[styles.barcodeResultCard, { backgroundColor: colors.surface }]}>
                        <Text style={[styles.modalTitle, { color: colors.text }]}>{text.decodeOnly}</Text>
                        <Text style={[styles.resultDetail, { color: colors.textSecondary }]}>
                            {barcodeFormatResult?.decoded ? text.barcodeRead : text.barcodeUnreadable}
                        </Text>
                        <Text style={[styles.resultDetail, { color: colors.text }]}>
                            {text.barcodeFormat}: {barcodeFormatResult?.format ?? "—"}
                        </Text>
                        <Text style={[styles.resultDetail, { color: colors.text }]}>
                            {text.barcodeLength}: {barcodeFormatResult?.length ?? "—"}
                        </Text>
                        <Text style={[styles.resultDetail, { color: colors.textSecondary }]}>
                            {text.decodeOnlyHint}
                        </Text>
                        <Pressable
                            accessibilityRole="button"
                            style={styles.resultActionButton}
                            onPress={() => setBarcodeFormatResult(null)}
                        >
                            <Text style={styles.resultActionText}>
                                {text.close}
                            </Text>
                        </Pressable>
                    </View>
                </View>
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
        headerActions: {
            flexDirection: "row",
            alignItems: "center",
            gap: 7,
        },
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
        scanHeaderButton: {
            width: 40,
            height: 40,
            borderRadius: 12,
            alignItems: "center",
            justifyContent: "center",
        },
        decodeHeaderButton: {
            minWidth: 38,
            height: 38,
            borderWidth: 1,
            borderRadius: 11,
            alignItems: "center",
            justifyContent: "center",
            paddingHorizontal: 7,
        },
        decodeHeaderText: {
            fontSize: 11,
            fontWeight: "800",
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
        scanIntoBarcodeButton: {
            minHeight: 42,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            borderWidth: 1,
            borderRadius: 10,
            marginTop: -4,
            marginBottom: 13,
        },
        scanIntoBarcodeText: {
            fontSize: 13,
            fontWeight: "700",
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
        scannerScreen: {
            flex: 1,
            backgroundColor: "#111111",
        },
        scannerSafeArea: {
            flex: 1,
            justifyContent: "space-between",
            paddingHorizontal: 18,
            paddingBottom: 12,
        },
        scannerHeader: {
            flexDirection: "row",
            alignItems: "flex-start",
            justifyContent: "space-between",
            gap: 16,
        },
        scannerTitleGroup: {
            flex: 1,
        },
        scannerTitle: {
            color: "#FFFFFF",
            fontSize: 20,
            fontWeight: "800",
        },
        scannerSubtitle: {
            color: "#FFFFFF",
            fontSize: 13,
            lineHeight: 19,
            textAlign: "center",
            marginTop: 12,
        },
        scannerClose: {
            width: 42,
            height: 42,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 21,
            backgroundColor: "rgba(0,0,0,0.55)",
        },
        scannerGuide: {
            alignItems: "center",
            justifyContent: "center",
            paddingHorizontal: 12,
        },
        productScanFrame: {
            width: "86%",
            height: 190,
            borderWidth: 2,
            borderColor: "#FFFFFF",
            borderRadius: 16,
            backgroundColor: "rgba(0,0,0,0.08)",
        },
        scannerTorchButton: {
            minHeight: 42,
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            gap: 8,
            borderRadius: 22,
            backgroundColor: "rgba(0,0,0,0.62)",
            paddingHorizontal: 16,
            marginTop: 16,
        },
        scannerTorchText: {
            color: "#FFFFFF",
            fontSize: 13,
            fontWeight: "700",
        },
        permissionCard: {
            alignItems: "center",
            gap: 12,
            borderRadius: 18,
            padding: 20,
            marginHorizontal: 8,
        },
        resultTitle: {
            fontSize: 17,
            fontWeight: "800",
            textAlign: "center",
        },
        resultDetail: {
            fontSize: 14,
            lineHeight: 21,
            textAlign: "center",
        },
        manualBarcodePanel: {
            gap: 10,
            borderRadius: 16,
            padding: 14,
            marginBottom: 4,
        },
        barcodeError: {
            color: colors.danger,
            fontSize: 12,
            lineHeight: 17,
        },
        barcodeResultCard: {
            borderRadius: 18,
            padding: 20,
            gap: 10,
        },
        resultActionButton: {
            minHeight: 44,
            alignItems: "center",
            justifyContent: "center",
            borderRadius: 10,
            backgroundColor: colors.surfaceSecondary,
            paddingHorizontal: 12,
        },
        resultActionText: {
            color: colors.primary,
            fontSize: 14,
            fontWeight: "800",
        },
    });
}
