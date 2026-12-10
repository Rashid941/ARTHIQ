import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ActivityIndicator, Linking, Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { router } from "expo-router";
import { MaterialCommunityIcons } from "@expo/vector-icons";
import { CameraView, useCameraPermissions } from "expo-camera";
import { AppText } from "../../components/ui/AppText";
import { Button } from "../../components/ui/Button";
import { Card } from "../../components/ui/Card";
import { TextField } from "../../components/ui/TextField";
import { useAuth } from "../../contexts/AuthContext";
import { useTheme } from "../../contexts/ThemeContext";
import { apiRequest } from "../../services/api";
import { getStoredAccessToken } from "../../services/session";
import { filterProducts, findProductByBarcode } from "../../services/products/productSearch";
import {
  normalizeScannedBarcode,
  PRODUCT_BARCODE_TYPES,
} from "../../services/products/barcode";
import { radius, spacing } from "../../theme/spacing";

type Product = { id: string; name: string; sku?: string | null; barcode?: string | null; selling_price: number; tax_rate?: number; is_active?: boolean };
type ProductList = { total_pages: number; products: Product[] };
type Customer = { id: string; name: string; phone?: string | null; address?: string | null; gstin?: string | null; is_test_data?: boolean };
type CustomerList = { total_pages: number; customers: Customer[] };
type CartLine = { product: Product; quantity: string; discount: string };
type PlaceBasis = "no_movement_delivery_location" | "movement_ends_for_delivery" | "third_party_bill_to_ship_to" | "unsupported_special_case";
type StateOption = { code: string; name: string };

const STATES: StateOption[] = [
  ["01", "Jammu & Kashmir"], ["02", "Himachal Pradesh"], ["03", "Punjab"], ["04", "Chandigarh"],
  ["05", "Uttarakhand"], ["06", "Haryana"], ["07", "Delhi"], ["08", "Rajasthan"], ["09", "Uttar Pradesh"],
  ["10", "Bihar"], ["11", "Sikkim"], ["12", "Arunachal Pradesh"], ["13", "Nagaland"], ["14", "Manipur"],
  ["15", "Mizoram"], ["16", "Tripura"], ["17", "Meghalaya"], ["18", "Assam"], ["19", "West Bengal"],
  ["20", "Jharkhand"], ["21", "Odisha"], ["22", "Chhattisgarh"], ["23", "Madhya Pradesh"], ["24", "Gujarat"],
  ["25", "Daman & Diu (legacy code)"], ["26", "Dadra & Nagar Haveli and Daman & Diu"], ["27", "Maharashtra"],
  ["28", "Andhra Pradesh (legacy code)"], ["29", "Karnataka"], ["30", "Goa"], ["31", "Lakshadweep"],
  ["32", "Kerala"], ["33", "Tamil Nadu"], ["34", "Puducherry"], ["35", "Andaman & Nicobar Islands"],
  ["36", "Telangana"], ["37", "Andhra Pradesh"], ["38", "Ladakh"], ["97", "Other Territory"],
].map(([code, name]) => ({ code, name }));

const BASIS_OPTIONS: { value: PlaceBasis; label: string }[] = [
  { value: "no_movement_delivery_location", label: "No movement — location of goods when handed over" },
  { value: "movement_ends_for_delivery", label: "Goods moved — delivery destination" },
  { value: "third_party_bill_to_ship_to", label: "Third party directed delivery — principal place of business" },
  { value: "unsupported_special_case", label: "Other / special case (GST split unavailable)" },
];

function yesterdayLocalDate(): string {
  const date = new Date();
  date.setDate(date.getDate() - 1);
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export default function NewSaleScreen() {
  const { user } = useAuth();
  const { colors } = useTheme();
  const businesses = user?.businesses ?? [];
  const [businessIndex, setBusinessIndex] = useState(0);
  const business = businesses[businessIndex];
  const businessId = business?.business_id;
  const supplierState = business?.gst_supplier_state_confirmed ? business.gst_supplier_state_code ?? "" : "";
  const [products, setProducts] = useState<Product[]>([]);
  const [productSearch, setProductSearch] = useState("");
  const [scannerOpen, setScannerOpen] = useState(false);
  const [cameraPermission, requestCameraPermission] = useCameraPermissions();
  const barcodeHandled = useRef(false);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [selectedCustomer, setSelectedCustomer] = useState<Customer | null>(null);
  const [customerPickerOpen, setCustomerPickerOpen] = useState(false);
  const [cart, setCart] = useState<CartLine[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [invoiceDiscount, setInvoiceDiscount] = useState("0");
  const [basis, setBasis] = useState<PlaceBasis>("no_movement_delivery_location");
  const [placeState, setPlaceState] = useState(supplierState);
  const [confirmedContext, setConfirmedContext] = useState(false);
  const [ordinaryGoodsConfirmed, setOrdinaryGoodsConfirmed] = useState(false);
  const [statePickerOpen, setStatePickerOpen] = useState(false);
  const [stateSearch, setStateSearch] = useState("");
  const [paymentAmount, setPaymentAmount] = useState("0");
  const [paymentMethod, setPaymentMethod] = useState<"cash" | "upi" | "card" | "bank_transfer">("cash");
  const [businessPickerOpen, setBusinessPickerOpen] = useState(false);
  const [customerCreateOpen, setCustomerCreateOpen] = useState(false);
  const [customerNameDraft, setCustomerNameDraft] = useState("");
  const [customerPhoneDraft, setCustomerPhoneDraft] = useState("");
  const [customerAddressDraft, setCustomerAddressDraft] = useState("");
  const [customerGstinDraft, setCustomerGstinDraft] = useState("");
  const [customerSaving, setCustomerSaving] = useState(false);
  const [syntheticInvoiceDate, setSyntheticInvoiceDate] = useState(yesterdayLocalDate);

  const styles = useMemo(() => createStyles(colors), [colors]);
  const visibleProducts = useMemo(() => filterProducts(products, productSearch), [productSearch, products]);
  const hasTaxableLines = cart.some((line) => Number(line.product.tax_rate ?? 0) > 0);
  const stateName = STATES.find((state) => state.code === placeState)?.name;

  const loadProducts = useCallback(async () => {
    if (!businessId) {
      setError("No active business is linked to this account.");
      setLoading(false);
      return;
    }
    try {
      setError("");
      const token = await getStoredAccessToken();
      if (!token) throw new Error("Your session has expired. Please sign in again.");
      const first = await apiRequest<ProductList>(`/api/products/businesses/${encodeURIComponent(businessId)}?page=1&page_size=100`, {}, token);
      const all = [...(first.products ?? [])];
      for (let page = 2; page <= (first.total_pages || 1); page += 1) {
        const next = await apiRequest<ProductList>(`/api/products/businesses/${encodeURIComponent(businessId)}?page=${page}&page_size=100`, {}, token);
        all.push(...(next.products ?? []));
      }
      setProducts(all.filter((product) => product.is_active !== false));
    } catch (loadError) {
      setError(loadError instanceof Error ? loadError.message : "Products could not be loaded.");
    } finally {
      setLoading(false);
    }
  }, [businessId]);

  useEffect(() => { void loadProducts(); }, [loadProducts]);
  useEffect(() => { if (supplierState && !placeState) setPlaceState(supplierState); }, [supplierState, placeState]);
  useEffect(() => {
    let active = true;
    void (async () => {
      if (!businessId) return;
      try {
        const token = await getStoredAccessToken();
        if (!token) return;
        const mode = __DEV__ ? "development" : "business";
        const first = await apiRequest<CustomerList>(`/api/customers/businesses/${encodeURIComponent(businessId)}?page=1&page_size=100&data_mode=${mode}`, {}, token);
        const all = [...(first.customers ?? [])];
        for (let page = 2; page <= (first.total_pages || 1); page += 1) {
          const next = await apiRequest<CustomerList>(`/api/customers/businesses/${encodeURIComponent(businessId)}?page=${page}&page_size=100&data_mode=${mode}`, {}, token);
          all.push(...(next.customers ?? []));
        }
        if (active) setCustomers(all);
      } catch {
        if (active) setCustomers([]);
      }
    })();
    return () => { active = false; };
  }, [businessId]);

  const addProduct = (product: Product) => {
    setError("");
    setCart((current) => {
      const existing = current.find((line) => line.product.id === product.id);
      if (existing) return current.map((line) => line.product.id === product.id ? { ...line, quantity: String(Number(line.quantity) + 1) } : line);
      return [...current, { product, quantity: "1", discount: "0" }];
    });
  };

  const handleBarcodeScanned = ({ data }: { data: string }) => {
    if (!data?.trim() || barcodeHandled.current) return;
    barcodeHandled.current = true;
    const scannedCode = normalizeScannedBarcode(data);
    if (!scannedCode) {
      setError("The scanned barcode is unreadable or unsupported. Close and reopen the scanner to try again.");
      return;
    }
    const matchedProduct = findProductByBarcode(products, scannedCode);
    setScannerOpen(false);
    setProductSearch(scannedCode);
    if (matchedProduct) {
      setError("");
      addProduct(matchedProduct);
    } else {
      setError(`No product matches barcode ${scannedCode}. Add this code to the product in the catalog, then scan again.`);
    }
  };

  const setLineValue = (productId: string, field: "quantity" | "discount", value: string) => {
    setCart((current) => current.map((line) => line.product.id === productId ? { ...line, [field]: value } : line));
  };

  const createCustomer = async () => {
    if (!businessId || customerNameDraft.trim().length < 2) return setError("Customer name must have at least two characters.");
    const phone = customerPhoneDraft.trim();
    if (phone && !/^\+[1-9][0-9]{7,14}$/.test(phone)) return setError("Enter the phone number in international format, for example +919876543210.");
    try {
      setCustomerSaving(true);
      const token = await getStoredAccessToken();
      if (!token) throw new Error("Session expired. Sign in again.");
      const provenance = __DEV__ ? { is_test_data: true, test_run_id: `arthiq-customer-${Date.now()}`, test_data_source: "arthiq_dashboard_integration", synthetic_data_note: "Synthetic development customer created through invoice billing for workflow validation; not a genuine customer record." } : {};
      const created = await apiRequest<Customer>(`/api/customers/businesses/${encodeURIComponent(businessId)}`, { method: "POST", body: JSON.stringify({ name: customerNameDraft.trim(), phone: phone || null, address: customerAddressDraft.trim() || null, gstin: customerGstinDraft.trim() || null, ...provenance }) }, token);
      setCustomers((current) => [created, ...current]);
      setSelectedCustomer(created);
      setCustomerCreateOpen(false);
      setCustomerNameDraft(""); setCustomerPhoneDraft(""); setCustomerAddressDraft(""); setCustomerGstinDraft("");
      setError("");
    } catch (customerError) {
      setError(customerError instanceof Error ? customerError.message : "Customer could not be saved.");
    } finally {
      setCustomerSaving(false);
    }
  };

  const createInvoice = async () => {
    setError("");
    setSuccess("");
    if (!businessId) return setError("No active business is linked to this account.");
    if (!cart.length) return setError("Add at least one product to the invoice.");
    if (cart.some((line) => !Number.isFinite(Number(line.quantity)) || Number(line.quantity) <= 0 || !Number.isFinite(Number(line.discount)) || Number(line.discount) < 0)) {
      return setError("Enter a valid positive quantity and non-negative line discount for every item.");
    }
    const discount = Number(invoiceDiscount);
    if (!Number.isFinite(discount) || discount < 0) return setError("Enter a valid non-negative invoice discount.");
    const paid = Number(paymentAmount);
    if (!Number.isFinite(paid) || paid < 0 || !/^\d+(\.\d{1,2})?$/.test(paymentAmount.trim())) return setError("Enter a valid payment amount with up to two decimal places.");
    if (__DEV__ && !/^\d{4}-\d{2}-\d{2}$/.test(syntheticInvoiceDate)) return setError("Use YYYY-MM-DD for the synthetic invoice date.");
    const syntheticDate = __DEV__ ? new Date(`${syntheticInvoiceDate}T12:00:00+05:30`) : null;
    if (syntheticDate && Number.isNaN(syntheticDate.getTime())) return setError("Enter a valid synthetic invoice date.");

    const canRecordPlace = hasTaxableLines && supplierState && ordinaryGoodsConfirmed && confirmedContext && basis !== "unsupported_special_case" && !!placeState;
    let placeEvidence: Record<string, string | boolean> | undefined;
    let placeBasis: string | undefined;
    if (canRecordPlace) {
      placeBasis = basis;
      if (basis === "no_movement_delivery_location") {
        placeEvidence = { movement_involved: false, goods_location_at_delivery_state_code: placeState, evidence_source: "shopkeeper_confirmation" };
      } else if (basis === "movement_ends_for_delivery") {
        placeEvidence = { movement_involved: true, delivery_state_code: placeState, evidence_source: "delivery_address" };
      } else if (basis === "third_party_bill_to_ship_to") {
        placeEvidence = { movement_involved: true, third_party_directed_delivery: true, third_party_principal_state_code: placeState, evidence_source: "third_party_instruction" };
      }
    }

    try {
      setSaving(true);
      const token = await getStoredAccessToken();
      if (!token) throw new Error("Your session has expired. Please sign in again.");
      const result = await apiRequest<{ id: string; invoice_number: string }>(`/api/sales/businesses/${encodeURIComponent(businessId)}`, {
        method: "POST",
        body: JSON.stringify({
          items: cart.map((line) => ({ product_id: line.product.id, quantity: Number(line.quantity), discount_amount: Number(line.discount) })),
          invoice_discount: discount,
          payment_method: paid === 0 ? "credit" : paymentMethod,
          amount_paid: paid,
          ...(selectedCustomer ? { customer_id: selectedCustomer.id } : {}),
          ...(__DEV__ ? {
            is_test_data: true,
            test_run_id: `arthiq-new-sale-${Date.now()}`,
            test_data_source: "arthiq_dashboard_integration",
            synthetic_data_note: "Synthetic development invoice created through the ARTHIQ app for UI and workflow testing; not a genuine transaction.",
            synthetic_created_at: syntheticDate?.toISOString(),
            ...(supplierState ? { synthetic_supplier_state_code: supplierState } : {}),
          } : {}),
          ...(canRecordPlace ? {
            place_of_supply_state_code: placeState,
            place_of_supply_basis: placeBasis,
            place_of_supply_evidence: placeEvidence,
            gst_supply_classification: "ordinary_domestic_goods",
          } : hasTaxableLines ? { gst_supply_classification: ordinaryGoodsConfirmed ? "ordinary_domestic_goods" : "special_or_unknown" } : {}),
        }),
      }, token);
      setSuccess(`Invoice ${result.invoice_number} created. ${paid > 0 ? `Recorded payment: ₹${paid.toFixed(2)}.` : "No payment was collected."}`);
      setCart([]);
      setInvoiceDiscount("0");
      setConfirmedContext(false);
      setTimeout(() => router.replace({ pathname: "/invoice-detail", params: { saleId: result.id, businessId, returnToSales: "1" } }), 700);
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Invoice could not be created.");
    } finally {
      setSaving(false);
    }
  };

  const selectedStateLabel = stateName ? `${stateName} (${placeState})` : "Select a state";
  const shownStates = STATES.filter((state) => `${state.code} ${state.name}`.toLowerCase().includes(stateSearch.toLowerCase()));

  return (
    <SafeAreaView style={styles.screen} edges={["top"]}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => router.back()} style={styles.back}>
          <MaterialCommunityIcons name="arrow-left" size={22} color={colors.text} />
        </Pressable>
        <View style={styles.heading}>
          <AppText variant="title">New Invoice</AppText>
          <AppText variant="caption" color={colors.textSecondary}>Create an invoice and record only the amount already received.</AppText>
        </View>
      </View>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        {businesses.length > 1 ? <Card><AppText variant="caption" color={colors.textSecondary}>Invoice for business</AppText><Pressable accessibilityRole="button" onPress={() => setBusinessPickerOpen(true)} style={styles.stateSelect}><View style={styles.selectValue}><AppText variant="bodySmall">{business?.business_name ?? "Select business"}</AppText><MaterialCommunityIcons name="chevron-down" size={20} color={colors.muted} /></View></Pressable></Card> : null}
        {__DEV__ ? <Card><AppText variant="caption" color={colors.warning}>Synthetic development invoice</AppText><TextField label="Test invoice date (YYYY-MM-DD)" value={syntheticInvoiceDate} onChangeText={setSyntheticInvoiceDate} autoCapitalize="none" /></Card> : null}
        {error ? <Card style={styles.message}><AppText color={colors.danger}>{error}</AppText>{products.length === 0 && !loading ? <Button label="Retry" variant="secondary" onPress={() => { setLoading(true); void loadProducts(); }} /> : null}</Card> : null}
        {success ? <Card style={styles.message}><AppText color={colors.success}>{success}</AppText></Card> : null}

        <Card>
          <View style={styles.sectionHeading}><AppText variant="title">Customer</AppText><AppText variant="caption" color={colors.textSecondary}>Optional</AppText></View>
          <Pressable accessibilityRole="button" accessibilityLabel="Choose invoice customer" onPress={() => setCustomerPickerOpen(true)} style={styles.stateSelect}>
            <AppText variant="caption" color={colors.textSecondary}>Invoice customer</AppText>
            <View style={styles.selectValue}><AppText variant="bodySmall">{selectedCustomer?.name ?? "Walk-in / no customer"}</AppText><MaterialCommunityIcons name="chevron-down" size={20} color={colors.muted} /></View>
          </Pressable>
          {selectedCustomer?.is_test_data ? <AppText variant="caption" color={colors.warning}>Synthetic test customer</AppText> : null}
        </Card>

        <Card>
          <View style={styles.sectionHeading}><AppText variant="title">Add products</AppText><AppText variant="caption" color={colors.textSecondary}>{products.length} active products</AppText></View>
          <View style={styles.searchRow}>
            <View style={styles.searchField}><TextField label="Search name, SKU or barcode" value={productSearch} onChangeText={setProductSearch} autoCapitalize="none" /></View>
            <Pressable accessibilityRole="button" accessibilityLabel="Scan product barcode" onPress={() => { barcodeHandled.current = false; setScannerOpen(true); }} style={[styles.scanButton, { backgroundColor: colors.primarySoft }]}>
              <MaterialCommunityIcons name="barcode-scan" size={22} color={colors.primary} />
              <AppText variant="caption" color={colors.primary}>Scan</AppText>
            </Pressable>
          </View>
          {loading ? <ActivityIndicator color={colors.primary} /> : products.length === 0 ? <AppText variant="bodySmall" color={colors.textSecondary}>No active products found.</AppText> : visibleProducts.length === 0 ? <AppText variant="bodySmall" color={colors.textSecondary}>No products match this search.</AppText> : visibleProducts.map((product) => (
            <Pressable key={product.id} accessibilityRole="button" accessibilityLabel={`Add ${product.name} to invoice`} onPress={() => addProduct(product)} style={styles.productRow}>
              <View style={styles.flex}><AppText variant="bodySmall" numberOfLines={1}>{product.name}</AppText><AppText variant="caption" color={colors.textSecondary}>{product.sku || product.barcode || "No SKU/barcode"} · GST {product.tax_rate ?? 0}%</AppText></View>
              <AppText variant="label">₹{Number(product.selling_price).toFixed(2)}</AppText>
              <MaterialCommunityIcons name="plus-circle-outline" size={24} color={colors.primary} />
            </Pressable>
          ))}
        </Card>

        <Card>
          <AppText variant="title">Invoice items</AppText>
          {cart.length === 0 ? <AppText variant="bodySmall" color={colors.textSecondary} style={styles.emptyCart}>Choose products above to start this invoice.</AppText> : cart.map((line) => (
            <View key={line.product.id} style={styles.cartLine}>
              <View style={styles.flex}><AppText variant="bodySmall" numberOfLines={1}>{line.product.name}</AppText><AppText variant="caption" color={colors.textSecondary}>₹{Number(line.product.selling_price).toFixed(2)} · GST {line.product.tax_rate ?? 0}%</AppText></View>
              <TextField label="Qty" value={line.quantity} onChangeText={(value) => setLineValue(line.product.id, "quantity", value)} keyboardType="decimal-pad" style={styles.smallInput} />
              <TextField label="Line discount ₹" value={line.discount} onChangeText={(value) => setLineValue(line.product.id, "discount", value)} keyboardType="decimal-pad" style={styles.smallInput} />
              <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${line.product.name}`} onPress={() => setCart((current) => current.filter((item) => item.product.id !== line.product.id))} style={styles.remove}><MaterialCommunityIcons name="close" size={20} color={colors.danger} /></Pressable>
            </View>
          ))}
          <TextField label="Invoice discount ₹" value={invoiceDiscount} onChangeText={setInvoiceDiscount} keyboardType="decimal-pad" />
        </Card>

        {hasTaxableLines ? <Card>
          <AppText variant="title">GST place of supply</AppText>
          <AppText variant="caption" color={colors.textSecondary} style={styles.note}>The supplier state is owner-confirmed profile data. Confirm the actual transaction facts below. If information is missing or uncertain, the invoice can still be created, but its GST component split will be unavailable.</AppText>
          {!supplierState ? <AppText variant="bodySmall" color={colors.warning}>Supplier GST state is not confirmed in Settings. A verified component split cannot be recorded.</AppText> : <AppText variant="bodySmall" color={colors.textSecondary}>Supplier state: {STATES.find((state) => state.code === supplierState)?.name ?? supplierState} ({supplierState})</AppText>}
          {BASIS_OPTIONS.map((option) => <Pressable key={option.value} accessibilityRole="radio" accessibilityState={{ checked: basis === option.value }} onPress={() => { setBasis(option.value); setConfirmedContext(false); }} style={styles.option}>
            <MaterialCommunityIcons name={basis === option.value ? "radiobox-marked" : "radiobox-blank"} size={21} color={basis === option.value ? colors.primary : colors.muted} />
            <AppText variant="bodySmall" style={styles.flex}>{option.label}</AppText>
          </Pressable>)}
          {basis !== "unsupported_special_case" ? <>
            <Pressable accessibilityRole="button" accessibilityLabel="Select place of supply state" onPress={() => { setStateSearch(""); setStatePickerOpen(true); }} style={styles.stateSelect}>
              <AppText variant="caption" color={colors.textSecondary}>Relevant state from transaction evidence</AppText>
              <View style={styles.selectValue}><AppText variant="bodySmall">{selectedStateLabel}</AppText><MaterialCommunityIcons name="chevron-down" size={20} color={colors.muted} /></View>
            </Pressable>
            <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: confirmedContext }} onPress={() => setConfirmedContext((value) => !value)} style={styles.confirmRow}>
              <MaterialCommunityIcons name={confirmedContext ? "checkbox-marked" : "checkbox-blank-outline"} size={21} color={confirmedContext ? colors.primary : colors.muted} />
              <AppText variant="caption" style={styles.flex}>I checked the selected state against the transaction context above.</AppText>
            </Pressable>
          </> : <AppText variant="caption" color={colors.warning}>This invoice will be saved with the existing GST total and an unavailable component split.</AppText>}
          <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: ordinaryGoodsConfirmed }} onPress={() => setOrdinaryGoodsConfirmed((value) => !value)} style={styles.confirmRow}>
            <MaterialCommunityIcons name={ordinaryGoodsConfirmed ? "checkbox-marked" : "checkbox-blank-outline"} size={21} color={ordinaryGoodsConfirmed ? colors.primary : colors.muted} />
            <AppText variant="caption" style={styles.flex}>This is an ordinary domestic goods supply, with no special treatment I am aware of.</AppText>
          </Pressable>
          <AppText variant="caption" color={colors.muted}>These user-confirmed inputs are stored as invoice snapshots; ARTHIQ does not independently verify legal classification.</AppText>
        </Card> : null}

        <Card>
          <AppText variant="title">Payment entry</AppText>
          <AppText variant="caption" color={colors.textSecondary}>Only the amount entered here is recorded as received.</AppText>
          <TextField label="Received amount (₹)" value={paymentAmount} onChangeText={setPaymentAmount} keyboardType="decimal-pad" />
          {Number(paymentAmount) > 0 ? <View style={styles.paymentMethods}>{(["cash", "upi", "card", "bank_transfer"] as const).map((method) => <Pressable key={method} accessibilityRole="radio" accessibilityState={{ checked: paymentMethod === method }} onPress={() => setPaymentMethod(method)} style={[styles.paymentMethod, { borderColor: paymentMethod === method ? colors.primary : colors.border, backgroundColor: paymentMethod === method ? colors.primarySoft : colors.surface }]}><AppText variant="caption" color={paymentMethod === method ? colors.primary : colors.textSecondary}>{method.replace("_", " ")}</AppText></Pressable>)}</View> : <AppText variant="caption" color={colors.textSecondary}>Leave at ₹0 for an unpaid invoice.</AppText>}
        </Card>

        <Button label={saving ? "Creating invoice…" : "Create invoice"} onPress={() => void createInvoice()} loading={saving} disabled={loading || products.length === 0 || cart.length === 0} />
      </ScrollView>

      <Modal visible={statePickerOpen} animationType="slide" transparent onRequestClose={() => setStatePickerOpen(false)}>
        <View style={styles.modalBackdrop}><View style={styles.modal}>
          <View style={styles.modalHeader}><AppText variant="title">Select state</AppText><Pressable accessibilityRole="button" accessibilityLabel="Close state picker" onPress={() => setStatePickerOpen(false)}><MaterialCommunityIcons name="close" size={24} color={colors.text} /></Pressable></View>
          <TextField label="Search states" value={stateSearch} onChangeText={setStateSearch} autoFocus />
          <ScrollView keyboardShouldPersistTaps="handled">{shownStates.map((state) => <Pressable key={state.code} accessibilityRole="button" onPress={() => { setPlaceState(state.code); setConfirmedContext(false); setStatePickerOpen(false); }} style={styles.stateOption}><AppText variant="bodySmall">{state.name}</AppText><AppText variant="caption" color={colors.textSecondary}>{state.code}</AppText></Pressable>)}</ScrollView>
        </View></View>
      </Modal>
      <Modal visible={customerPickerOpen} animationType="slide" transparent onRequestClose={() => setCustomerPickerOpen(false)}>
        <View style={styles.modalBackdrop}><View style={styles.modal}>
          <View style={styles.modalHeader}><AppText variant="title">Select customer</AppText><Pressable accessibilityRole="button" accessibilityLabel="Close customer picker" onPress={() => setCustomerPickerOpen(false)}><MaterialCommunityIcons name="close" size={24} color={colors.text} /></Pressable></View>
          <Pressable accessibilityRole="button" onPress={() => { setSelectedCustomer(null); setCustomerPickerOpen(false); }} style={styles.stateOption}><AppText variant="bodySmall">Walk-in / no customer</AppText></Pressable>
          <Button label="Create customer" variant="secondary" onPress={() => { setCustomerPickerOpen(false); setCustomerCreateOpen(true); }} />
          <ScrollView keyboardShouldPersistTaps="handled">{customers.map((customer) => <Pressable key={customer.id} accessibilityRole="button" onPress={() => { setSelectedCustomer(customer); setCustomerPickerOpen(false); }} style={styles.stateOption}><AppText variant="bodySmall">{customer.name}</AppText>{customer.is_test_data ? <AppText variant="caption" color={colors.warning}>Synthetic</AppText> : null}</Pressable>)}</ScrollView>
          {customers.length === 0 ? <AppText variant="caption" color={colors.textSecondary}>No customer records available. You can create a walk-in invoice without a customer link.</AppText> : null}
        </View></View>
      </Modal>
      <Modal visible={customerCreateOpen} animationType="slide" transparent onRequestClose={() => setCustomerCreateOpen(false)}>
        <View style={styles.modalBackdrop}><View style={styles.modal}><View style={styles.modalHeader}><AppText variant="title">New customer</AppText><Pressable accessibilityRole="button" accessibilityLabel="Close new customer form" onPress={() => setCustomerCreateOpen(false)}><MaterialCommunityIcons name="close" size={24} color={colors.text} /></Pressable></View><TextField label="Customer name *" value={customerNameDraft} onChangeText={setCustomerNameDraft} autoCapitalize="words" /><TextField label="Phone (+country code)" value={customerPhoneDraft} onChangeText={setCustomerPhoneDraft} keyboardType="phone-pad" /><TextField label="Billing address" value={customerAddressDraft} onChangeText={setCustomerAddressDraft} multiline /><TextField label="Customer GSTIN (optional)" value={customerGstinDraft} onChangeText={setCustomerGstinDraft} autoCapitalize="characters" /><Button label={customerSaving ? "Saving customer…" : "Save customer"} onPress={() => void createCustomer()} loading={customerSaving} disabled={customerSaving || customerNameDraft.trim().length < 2} /></View></View>
      </Modal>
      <Modal visible={businessPickerOpen} animationType="slide" transparent onRequestClose={() => setBusinessPickerOpen(false)}>
        <View style={styles.modalBackdrop}><View style={styles.modal}><View style={styles.modalHeader}><AppText variant="title">Choose business</AppText><Pressable accessibilityRole="button" accessibilityLabel="Close business picker" onPress={() => setBusinessPickerOpen(false)}><MaterialCommunityIcons name="close" size={24} color={colors.text} /></Pressable></View>{businesses.map((entry, index) => <Pressable key={entry.business_id} accessibilityRole="button" onPress={() => { setBusinessIndex(index); setProducts([]); setCustomers([]); setSelectedCustomer(null); setCart([]); setLoading(true); setBusinessPickerOpen(false); }} style={styles.stateOption}><AppText variant="bodySmall">{entry.business_name}</AppText><AppText variant="caption" color={colors.textSecondary}>{entry.role}</AppText></Pressable>)}</View></View>
      </Modal>
      <Modal visible={scannerOpen} animationType="slide" onRequestClose={() => setScannerOpen(false)}>
        <View style={styles.cameraScreen}>
          {cameraPermission?.granted ? <CameraView
            style={StyleSheet.absoluteFill}
            facing="back"
            barcodeScannerSettings={{ barcodeTypes: [...PRODUCT_BARCODE_TYPES] }}
            onBarcodeScanned={handleBarcodeScanned}
          /> : <View style={styles.cameraPermission}>
            <MaterialCommunityIcons name="camera-outline" size={42} color={colors.primary} />
            <AppText variant="title">Camera access needed</AppText>
            <AppText variant="bodySmall" color={colors.textSecondary}>Allow camera access to scan a product barcode. ARTHIQ only looks up saved product barcodes.</AppText>
            {cameraPermission?.canAskAgain === false ? <Button label="Open app settings" onPress={() => void Linking.openSettings()} /> : <Button label="Allow camera" onPress={() => void requestCameraPermission()} />}
            <Button label="Cancel" variant="secondary" onPress={() => setScannerOpen(false)} />
          </View>}
          {cameraPermission?.granted ? <SafeAreaView pointerEvents="box-none" style={styles.cameraOverlay}>
            <View style={styles.cameraHeader}><View style={styles.cameraTitle}><AppText variant="title" color="#FFFFFF">Scan product</AppText><AppText variant="caption" color="#FFFFFF">Align the barcode inside the frame</AppText></View><Pressable accessibilityRole="button" accessibilityLabel="Close barcode scanner" onPress={() => setScannerOpen(false)} style={styles.cameraClose}><MaterialCommunityIcons name="close" size={24} color="#FFFFFF" /></Pressable></View>
            <View style={styles.scanFrame} />
            <AppText variant="caption" color="#FFFFFF" style={styles.cameraHint}>Matched products are added to this invoice. Unknown codes stay in search for catalog review.</AppText>
          </SafeAreaView> : null}
        </View>
      </Modal>
    </SafeAreaView>
  );
}

function createStyles(colors: ReturnType<typeof useTheme>["colors"]) {
  return StyleSheet.create({
    screen: { flex: 1, backgroundColor: colors.background },
    header: { minHeight: 60, paddingHorizontal: spacing.lg, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border, flexDirection: "row", alignItems: "center", gap: spacing.sm },
    back: { width: 44, height: 44, alignItems: "center", justifyContent: "center" }, heading: { flex: 1, gap: spacing.xxs },
    content: { width: "100%", maxWidth: 800, alignSelf: "center", padding: spacing.lg, paddingBottom: spacing.xxxl, gap: spacing.md },
    sectionHeading: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: spacing.sm, marginBottom: spacing.sm },
    searchRow: { flexDirection: "row", alignItems: "flex-end", gap: spacing.sm, paddingBottom: spacing.sm },
    searchField: { flex: 1, minWidth: 0 },
    scanButton: { minWidth: 66, minHeight: 48, borderRadius: radius.md, alignItems: "center", justifyContent: "center", gap: 1, paddingHorizontal: spacing.sm, marginBottom: 2 },
    productRow: { minHeight: 58, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.sm },
    cartLine: { flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.md, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    flex: { flex: 1, minWidth: 0 }, smallInput: { width: 76, minHeight: 42 }, remove: { width: 36, height: 44, alignItems: "center", justifyContent: "center" },
    emptyCart: { paddingVertical: spacing.md }, note: { marginTop: spacing.xs, marginBottom: spacing.sm },
    option: { minHeight: 48, flexDirection: "row", gap: spacing.sm, alignItems: "center", paddingVertical: spacing.xs },
    stateSelect: { minHeight: 56, justifyContent: "center", paddingHorizontal: spacing.md, marginTop: spacing.sm, borderWidth: 1, borderColor: colors.border, borderRadius: radius.md, backgroundColor: colors.surfaceSecondary, gap: spacing.xxs },
    selectValue: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
    confirmRow: { minHeight: 48, flexDirection: "row", alignItems: "center", gap: spacing.sm, paddingVertical: spacing.xs },
    paymentMethods: { flexDirection: "row", flexWrap: "wrap", gap: spacing.xs },
    paymentMethod: { minHeight: 40, borderWidth: 1, borderRadius: radius.full, paddingHorizontal: spacing.md, alignItems: "center", justifyContent: "center" },
    message: { gap: spacing.sm }, modalBackdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(0,0,0,0.45)" },
    modal: { maxHeight: "85%", minHeight: "55%", backgroundColor: colors.surface, borderTopLeftRadius: radius.xl, borderTopRightRadius: radius.xl, padding: spacing.lg, gap: spacing.md },
    modalHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
    stateOption: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
    cameraScreen: { flex: 1, backgroundColor: "#000000", justifyContent: "center" },
    cameraOverlay: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "space-between", padding: spacing.lg },
    cameraHeader: { alignSelf: "stretch", flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: spacing.md, padding: spacing.md, borderRadius: radius.lg, backgroundColor: "rgba(10,15,25,0.68)" },
    cameraTitle: { flex: 1, gap: spacing.xxs },
    cameraClose: { width: 44, height: 44, alignItems: "center", justifyContent: "center", borderRadius: radius.full, backgroundColor: "rgba(255,255,255,0.15)" },
    scanFrame: { width: "84%", height: 180, borderWidth: 2, borderColor: "#A5A7FF", borderRadius: radius.lg, alignSelf: "center", backgroundColor: "rgba(0,0,0,0.04)" },
    cameraHint: { alignSelf: "stretch", padding: spacing.md, textAlign: "center", borderRadius: radius.lg, backgroundColor: "rgba(10,15,25,0.68)" },
    cameraPermission: { alignItems: "center", gap: spacing.md, padding: spacing.xl },
  });
}
