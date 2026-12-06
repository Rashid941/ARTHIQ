from datetime import date, datetime
from decimal import Decimal
from typing import Literal, Optional

from bson import ObjectId
from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    model_validator,
)


# ==================================================
# SALES ITEM REQUEST
# ==================================================

class SaleItemRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    product_id: str = Field(min_length=24, max_length=24)
    quantity: float = Field(gt=0, le=1_000_000_000)
    discount_amount: float = Field(default=0, ge=0)

    @model_validator(mode="after")
    def validate_product_id(self):
        if not ObjectId.is_valid(self.product_id):
            raise ValueError("Invalid product ID.")
        return self


# ==================================================
# CREATE SALES REQUEST
# ==================================================

class PlaceOfSupplyEvidence(BaseModel):
    """Caller-recorded facts used to support a goods place-of-supply choice.

    These are transaction snapshots supplied by the billing user. ARTHIQ does
    not independently verify addresses or certify legal treatment.
    """

    model_config = ConfigDict(extra="forbid")

    movement_involved: Optional[bool] = None
    delivery_state_code: Optional[str] = Field(default=None, pattern=r"^(0[1-9]|[12][0-9]|3[0-8]|97)$")
    third_party_directed_delivery: Optional[bool] = None
    third_party_principal_state_code: Optional[str] = Field(default=None, pattern=r"^(0[1-9]|[12][0-9]|3[0-8]|97)$")
    goods_location_at_delivery_state_code: Optional[str] = Field(default=None, pattern=r"^(0[1-9]|[12][0-9]|3[0-8]|97)$")
    installation_site_state_code: Optional[str] = Field(default=None, pattern=r"^(0[1-9]|[12][0-9]|3[0-8]|97)$")
    conveyance_boarding_state_code: Optional[str] = Field(default=None, pattern=r"^(0[1-9]|[12][0-9]|3[0-8]|97)$")
    evidence_source: Optional[Literal[
        "shopkeeper_confirmation",
        "delivery_address",
        "third_party_instruction",
        "installation_record",
        "conveyance_record",
        "synthetic_scenario",
    ]] = None
    synthetic_scenario_note: Optional[str] = Field(default=None, max_length=200)


class SaleCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    customer_id: Optional[str] = None
    due_date: Optional[date] = None
    # Optional for older API clients. Without explicit supplier/profile and
    # place-of-supply context the invoice is saved with GST split unavailable.
    place_of_supply_state_code: Optional[str] = Field(
        default=None,
        pattern=r"^(0[1-9]|[12][0-9]|3[0-8]|97)$",
        description="State determined from the applicable goods place-of-supply rule, not inferred from the supplier state.",
    )
    place_of_supply_basis: Optional[Literal[
        "movement_ends_for_delivery",
        "third_party_bill_to_ship_to",
        "no_movement_delivery_location",
        "installation_or_assembly_site",
        "on_board_conveyance",
        "unregistered_recipient_invoice_address",
        "unregistered_recipient_address_missing_supplier_location",
        "unsupported_special_case",
    ]] = Field(
        default=None,
        description="Shopkeeper/API caller's recorded statutory basis for the supplied place-of-supply state. Unsupported cases remain unavailable.",
    )
    place_of_supply_evidence: Optional[PlaceOfSupplyEvidence] = None
    gst_supply_classification: Optional[Literal[
        "ordinary_domestic_goods",
        "special_or_unknown",
    ]] = Field(
        default=None,
        description="Explicit supply classification. Only ordinary domestic goods are currently component-calculated.",
    )
    # Synthetic-only context. The service rejects this in non-debug mode and
    # persists explicit provenance alongside the invoice.
    is_test_data: bool = False
    test_run_id: Optional[str] = Field(default=None, min_length=1, max_length=100)
    test_data_source: Optional[Literal["arthiq_dashboard_integration"]] = None
    synthetic_data_note: Optional[str] = Field(default=None, min_length=10, max_length=300)
    synthetic_supplier_state_code: Optional[str] = Field(
        default=None,
        pattern=r"^(0[1-9]|[12][0-9]|3[0-8]|97)$",
    )
    synthetic_created_at: Optional[datetime] = None
    items: list[SaleItemRequest] = Field(min_length=1, max_length=100)
    invoice_discount: float = Field(default=0, ge=0)

    payment_method: Literal[
        "cash",
        "upi",
        "card",
        "bank_transfer",
        "credit",
    ] = "cash"

    amount_paid: float = Field(default=0, ge=0)
    notes: Optional[str] = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def validate_sale_request(self):
        if self.customer_id is not None:
            if not ObjectId.is_valid(self.customer_id):
                raise ValueError("Invalid customer ID.")

        product_ids = [item.product_id for item in self.items]

        if len(product_ids) != len(set(product_ids)):
            raise ValueError(
                "Duplicate products are not allowed in one invoice."
            )

        if self.payment_method == "credit" and self.amount_paid > 0:
            raise ValueError(
                "Use cash, UPI or bank transfer when recording "
                "a payment during invoice creation."
            )

        if self.is_test_data and (
            not self.test_run_id
            or self.test_data_source != "arthiq_dashboard_integration"
            or not self.synthetic_data_note
        ):
            raise ValueError(
                "Synthetic invoices require a run ID, source and synthetic-data note."
            )
        if not self.is_test_data and any((
            self.test_run_id,
            self.test_data_source,
            self.synthetic_data_note,
            self.synthetic_supplier_state_code,
            self.synthetic_created_at,
        )):
            raise ValueError("Synthetic invoice metadata is only valid for test data.")

        if self.notes is not None:
            self.notes = self.notes.strip() or None

        return self


# ==================================================
# PARTIAL PRODUCT RETURN REQUEST
# ==================================================

class SaleReturnItemRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    product_id: str = Field(min_length=24, max_length=24)
    quantity: float = Field(gt=0, le=1_000_000_000)

    @model_validator(mode="after")
    def validate_product_id(self):
        if not ObjectId.is_valid(self.product_id):
            raise ValueError("Invalid product ID.")
        return self


class SaleReturnRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    items: list[SaleReturnItemRequest] = Field(
        min_length=1,
        max_length=100,
    )

    reason: str = Field(min_length=3, max_length=500)

    @model_validator(mode="after")
    def validate_return(self):
        product_ids = [item.product_id for item in self.items]

        if len(product_ids) != len(set(product_ids)):
            raise ValueError(
                "Duplicate products are not allowed in one return."
            )

        self.reason = self.reason.strip()

        if len(self.reason) < 3:
            raise ValueError(
                "Return reason must contain at least 3 characters."
            )

        return self


# ==================================================
# SALES ITEM RESPONSE
# ==================================================

class GstComponentAmounts(BaseModel):
    cgst_amount: float = 0.0
    sgst_amount: float = 0.0
    igst_amount: float = 0.0


class GstComponents(GstComponentAmounts):
    tax_type: Literal["cgst_sgst", "igst", "zero"]
    cgst_rate: float = 0.0
    sgst_rate: float = 0.0
    igst_rate: float = 0.0


class GstComponentTotals(GstComponentAmounts):
    pass


class GstBreakdownCoverage(BaseModel):
    completed_invoice_count: int = 0
    covered_invoice_count: int = 0
    unavailable_invoice_count: int = 0


class PaymentMethodTotal(BaseModel):
    method: Literal["upi", "cash", "card", "bank_transfer", "other"]
    amount: float
    share_percent: float

class SaleItemResponse(BaseModel):
    product_id: str
    product_name: str
    sku: Optional[str] = None

    quantity: float
    returned_quantity: float = 0.0
    unit: str

    unit_price: float
    tax_rate: float

    gross_amount: float
    discount_amount: float
    taxable_value: float
    tax_amount: float
    total_amount: float
    gst_components: Optional[GstComponents] = None
    gst_components_returned: Optional[GstComponentAmounts] = None


# ==================================================
# SALES RESPONSE
# ==================================================

class SaleResponse(BaseModel):
    id: str
    business_id: str
    invoice_number: str
    invoice_issued_at: Optional[datetime] = None
    business_snapshot: Optional[dict] = None
    customer_snapshot: Optional[dict] = None
    invoice_type: str = "invoice"

    customer_id: Optional[str] = None
    customer_name: Optional[str] = None

    items: list[SaleItemResponse]

    subtotal: float
    item_discount: float
    invoice_discount: float
    total_discount: float

    taxable_value: float
    tax_amount: float
    total_amount: float
    gst_supplier_state_code: Optional[str] = None
    place_of_supply_state_code: Optional[str] = None
    place_of_supply_basis: Optional[str] = None
    place_of_supply_evidence: Optional[PlaceOfSupplyEvidence] = None
    gst_supply_classification: Optional[str] = None
    gst_treatment: Literal["intra_state", "inter_state", "no_tax", "unavailable"] = "unavailable"
    gst_breakdown_status: Literal["complete", "unavailable"] = "unavailable"
    gst_calculation_version: Optional[int] = None
    gst_component_totals: Optional[GstComponentTotals] = None
    is_test_data: Optional[bool] = None
    test_run_id: Optional[str] = None
    test_data_source: Optional[str] = None
    synthetic_data_note: Optional[str] = None
    gst_test_scenario: Optional[str] = None
    due_date: Optional[date] = None

    amount_paid: float
    balance_due: float

    total_returned_amount: float = 0.0
    refund_due: float = 0.0
    return_count: int = 0

    payment_method: Literal[
        "cash",
        "upi",
        "card",
        "bank_transfer",
        "credit",
    ]

    payment_status: Literal[
        "paid",
        "partially_paid",
        "unpaid",
    ]

    status: Literal[
        "completed",
        "cancelled",
    ]

    notes: Optional[str] = None

    created_by: str
    created_at: datetime
    updated_at: datetime


class SaleListResponse(BaseModel):
    total: int
    page: int
    page_size: int
    total_pages: int
    sales: list[SaleResponse]


# ==================================================
# DAILY + HOURLY SALES TREND RESPONSES
# ==================================================

class DailySalesPoint(BaseModel):
    date: date
    total_sales: float
    invoice_count: int


class HourlySalesPoint(BaseModel):
    hour: str
    total_sales: float
    invoice_count: int


# ==================================================
# SALES SUMMARY RESPONSE
# ==================================================

class SalesSummaryResponse(BaseModel):
    business_id: str

    # Existing fields — preserved
    total_invoices: int
    cancelled_invoices: int

    total_sales: float
    total_gst: float
    synthetic_test_invoice_count: int = 0
    provenance_unverified_invoice_count: int = 0
    gst_breakdown_status: Literal["complete", "partial", "unavailable", "no_sales"] = "unavailable"
    gst_breakdown_coverage: GstBreakdownCoverage = Field(default_factory=GstBreakdownCoverage)
    gst_component_totals: Optional[GstComponentTotals] = None
    payment_method_breakdown: list[PaymentMethodTotal] = Field(default_factory=list)
    payment_method_breakdown_status: Literal["complete", "unavailable"] = "complete"

    total_paid: float
    total_outstanding: float

    paid_invoices: int
    partially_paid_invoices: int
    unpaid_invoices: int

    # Date-filtered analytics fields
    period_start: Optional[date] = None
    period_end: Optional[date] = None

    daily_sales: list[DailySalesPoint] = Field(default_factory=list)
    hourly_sales: list[HourlySalesPoint] = Field(default_factory=list)

    previous_period_sales: Optional[float] = None
    sales_change_percent: Optional[float] = None


class PaymentCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    payment_method: Literal["cash", "upi", "card", "bank_transfer"]
    transaction_reference: Optional[str] = Field(default=None, max_length=100)
    notes: Optional[str] = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def clean_fields(self):
        if self.transaction_reference is not None:
            self.transaction_reference = self.transaction_reference.strip() or None
        if self.notes is not None:
            self.notes = self.notes.strip() or None
        return self


class PaymentTransactionResponse(BaseModel):
    id: str
    business_id: str
    sale_id: str
    invoice_number: str
    amount: float
    payment_method: Literal["cash", "upi", "card", "bank_transfer"]
    payment_source: Optional[str] = None
    transaction_reference: Optional[str] = None
    notes: Optional[str] = None
    is_test_data: bool = False
    test_run_id: Optional[str] = None
    test_data_source: Optional[str] = None
    synthetic_data_note: Optional[str] = None
    created_by: str
    created_at: datetime


class PaymentTransactionListResponse(BaseModel):
    total: int
    payments: list[PaymentTransactionResponse]


class PaymentMutationResponse(BaseModel):
    payment: PaymentTransactionResponse
    sale: SaleResponse
    replayed: bool = False


class OutstandingPaymentSnapshot(BaseModel):
    amount: float
    payment_method: Optional[str] = None
    created_at: Optional[datetime] = None
    record_type: Literal["payment_transaction", "invoice_snapshot"] = "payment_transaction"


class OutstandingInvoiceResponse(BaseModel):
    sale_id: str
    invoice_number: str
    total_amount: float
    amount_paid: float
    balance_due: float
    payment_status: Literal["paid", "partially_paid", "unpaid"]
    created_at: datetime
    due_date: Optional[date] = None
    is_test_data: bool = False
    payment_history: list[OutstandingPaymentSnapshot] = Field(default_factory=list)


class OutstandingCustomerResponse(BaseModel):
    customer_id: Optional[str] = None
    name: str
    phone: Optional[str] = None
    is_test_data: bool = False
    test_run_id: Optional[str] = None
    balance_due: float
    invoice_count: int
    oldest_due_date: Optional[date] = None
    is_overdue: bool = False
    invoices: list[OutstandingInvoiceResponse]


class OutstandingLedgerResponse(BaseModel):
    business_id: str
    outstanding_amount: float
    customer_count: int
    invoice_count: int
    pending_invoice_count: int
    customers: list[OutstandingCustomerResponse]


# ==================================================
# SALE RETURN RESPONSE
# ==================================================

class SaleReturnItemResponse(BaseModel):
    product_id: str
    product_name: str
    quantity: float

    refund_amount: float
    stock_restored: bool
    gst_component_reversal: Optional[GstComponentAmounts] = None


class GstBreakdownCoverage(BaseModel):
    completed_invoice_count: int = 0
    covered_invoice_count: int = 0
    unavailable_invoice_count: int = 0


class SaleReturnResponse(BaseModel):
    id: str
    business_id: str
    sale_id: str
    invoice_number: str
    is_test_data: bool = False
    test_run_id: Optional[str] = None
    test_data_source: Optional[str] = None
    synthetic_data_note: Optional[str] = None

    items: list[SaleReturnItemResponse]

    total_return_quantity: float
    refund_amount: float

    reason: str

    refund_status: Literal[
        "pending",
        "processed",
        "not_applicable",
    ]

    refund_payment_method: Optional[
        Literal["cash", "upi", "bank_transfer"]
    ] = None

    refund_transaction_reference: Optional[str] = None
    refund_notes: Optional[str] = None
    refund_processed_by: Optional[str] = None
    refund_processed_at: Optional[datetime] = None

    created_by: str
    created_at: datetime


# ==================================================
# MANUAL REFUND PROCESSING
# ==================================================

class SaleRefundProcessRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    payment_method: Literal[
        "cash",
        "upi",
        "bank_transfer",
    ]

    transaction_reference: Optional[str] = Field(
        default=None,
        max_length=100,
    )

    notes: Optional[str] = Field(
        default=None,
        max_length=500,
    )

    @model_validator(mode="after")
    def validate_refund_request(self):

        if self.transaction_reference is not None:
            self.transaction_reference = (
                self.transaction_reference.strip() or None
            )

        if self.notes is not None:
            self.notes = self.notes.strip() or None

        if (
            self.payment_method in ("upi", "bank_transfer")
            and not self.transaction_reference
        ):
            raise ValueError(
                "Transaction reference is required for "
                "UPI and bank transfer refunds."
            )

        return self
