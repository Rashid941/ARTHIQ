from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class PublicInvoiceLinkCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    expires_in_days: int | None = Field(default=30, ge=1, le=3650)


class PublicInvoiceLinkResponse(BaseModel):
    token: str
    path: str
    expires_at: datetime | None = None


class PublicInvoiceLinkRevocationResponse(BaseModel):
    revoked: bool


class PublicInvoiceBusinessSnapshot(BaseModel):
    business_name: str | None = None
    address: str | None = None
    phone: str | None = None
    email: str | None = None
    gstin: str | None = None
    upi_payee_name: str | None = None
    upi_id: str | None = None
    upi_qr_data_uri: str | None = None
    payment_instructions: str | None = None
    logo_data_uri: str | None = None
    authorized_signatory_name: str | None = None
    signature_data_uri: str | None = None


class PublicInvoiceCustomerSnapshot(BaseModel):
    name: str | None = None
    phone: str | None = None
    address: str | None = None
    gstin: str | None = None


class PublicInvoiceGstComponents(BaseModel):
    tax_type: Literal["cgst_sgst", "igst", "zero"]
    cgst_rate: float = 0
    cgst_amount: float = 0
    sgst_rate: float = 0
    sgst_amount: float = 0
    igst_rate: float = 0
    igst_amount: float = 0


class PublicInvoiceItem(BaseModel):
    product_name: str
    sku: str | None = None
    quantity: float
    unit: str
    unit_price: float
    tax_rate: float
    discount_amount: float
    taxable_value: float
    tax_amount: float
    total_amount: float
    gst_components: PublicInvoiceGstComponents | None = None


class PublicInvoiceGstTotals(BaseModel):
    cgst_amount: float = 0
    sgst_amount: float = 0
    igst_amount: float = 0


class PublicInvoiceResponse(BaseModel):
    """Whitelisted, read-only invoice representation; deliberately has no record IDs."""

    model_config = ConfigDict(extra="forbid")
    invoice_number: str
    invoice_type: str = "invoice"
    invoice_issued_at: datetime
    created_at: datetime
    status: Literal["completed", "cancelled"]
    payment_status: Literal["paid", "partially_paid", "unpaid"]
    business_snapshot: PublicInvoiceBusinessSnapshot | None = None
    customer_snapshot: PublicInvoiceCustomerSnapshot | None = None
    customer_name: str | None = None
    items: list[PublicInvoiceItem]
    subtotal: float
    total_discount: float
    taxable_value: float
    tax_amount: float
    total_amount: float
    amount_paid: float
    balance_due: float
    gst_breakdown_status: Literal["complete", "unavailable"] = "unavailable"
    gst_component_totals: PublicInvoiceGstTotals | None = None
    is_test_data: bool = False
    synthetic_data_note: str | None = None
