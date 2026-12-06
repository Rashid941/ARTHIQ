from pydantic import BaseModel, Field, ConfigDict, field_validator, model_validator


class SalesTargets(BaseModel):
    daily: float | None = Field(default=None, ge=0, le=1000000000000)
    weekly: float | None = Field(default=None, ge=0, le=1000000000000)
    monthly: float | None = Field(default=None, ge=0, le=1000000000000)

    model_config = ConfigDict(extra="forbid")


class BusinessUpdateRequest(BaseModel):
    business_name: str | None = Field(default=None, min_length=2, max_length=150)
    business_type: str | None = Field(default=None, min_length=2, max_length=80)
    gstin: str | None = Field(default=None, max_length=30)
    gst_supplier_state_code: str | None = Field(
        default=None,
        pattern=r"^(0[1-9]|[12][0-9]|3[0-8]|97)$",
        description="Two-digit supplier GST state code, explicitly confirmed by the business owner; not externally verified by ARTHIQ.",
    )
    gst_supplier_state_confirmed: bool | None = None
    sales_targets: SalesTargets | None = None
    invoice_profile: "InvoiceProfileUpdate | None" = None

    @field_validator("gstin", mode="before")
    @classmethod
    def normalize_gstin(cls, value):
        if value is None:
            return None
        if isinstance(value, str):
            value = value.strip()
            if not value:
                return None
        return value

    @model_validator(mode="after")
    def validate_supplier_state_confirmation(self):
        if (
            self.gst_supplier_state_code is not None
            and self.gst_supplier_state_confirmed is not True
        ):
            raise ValueError(
                "Confirm the supplier state from the business GST records."
            )
        if (
            self.gst_supplier_state_confirmed is True
            and self.gst_supplier_state_code is None
        ):
            raise ValueError("A GST supplier state code is required to confirm it.")
        return self

    model_config = ConfigDict(extra="forbid")


class InvoiceProfileUpdate(BaseModel):
    """Optional business-specific invoice identity and payment instructions."""

    address: str | None = Field(default=None, max_length=500)
    phone: str | None = Field(default=None, max_length=30)
    email: str | None = Field(default=None, max_length=254)
    invoice_prefix: str | None = Field(default=None, min_length=1, max_length=12, pattern=r"^[A-Za-z0-9-]+$")
    payment_instructions: str | None = Field(default=None, max_length=500)
    upi_payee_name: str | None = Field(default=None, max_length=100)
    upi_id: str | None = Field(default=None, max_length=100)
    upi_qr_data_uri: str | None = Field(default=None, max_length=500_000)
    logo_data_uri: str | None = Field(default=None, max_length=500_000)
    authorized_signatory_name: str | None = Field(default=None, max_length=100)
    signature_data_uri: str | None = Field(default=None, max_length=200_000)

    @field_validator("address", "phone", "email", "payment_instructions", "upi_payee_name", "upi_id", "authorized_signatory_name", mode="before")
    @classmethod
    def normalize_text(cls, value):
        if value is None:
            return None
        if isinstance(value, str):
            return value.strip() or None
        return value


    @field_validator("upi_qr_data_uri", "logo_data_uri", "signature_data_uri")
    @classmethod
    def validate_image_data_uri(cls, value):
        if value is not None and not value.startswith(("data:image/png;base64,", "data:image/jpeg;base64,", "data:image/webp;base64,")):
            raise ValueError("Invoice images must be PNG, JPEG or WebP data URIs.")
        return value


BusinessUpdateRequest.model_rebuild()


class BusinessResponse(BaseModel):
    business_id: str
    business_name: str
    business_type: str
    gstin: str | None = None
    gst_supplier_state_code: str | None = None
    gst_supplier_state_confirmed: bool = False
    sales_targets: SalesTargets = Field(default_factory=SalesTargets)
    invoice_profile: InvoiceProfileUpdate = Field(default_factory=InvoiceProfileUpdate)
    role: str
    is_active: bool
