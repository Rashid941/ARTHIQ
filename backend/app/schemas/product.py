
from datetime import datetime
from typing import Optional

from pydantic import (
    BaseModel,
    Field,
    ConfigDict,
    model_validator,
)


class ProductCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=150)
    sku: Optional[str] = Field(default=None, max_length=80)
    barcode: Optional[str] = Field(default=None, max_length=100)
    category: Optional[str] = Field(default=None, max_length=100)
    description: Optional[str] = Field(default=None, max_length=1000)

    unit: str = Field(default="pcs", min_length=1, max_length=30)

    purchase_price: Optional[float] = Field(default=None, ge=0)
    selling_price: float = Field(ge=0)
    tax_rate: float = Field(default=0, ge=0, le=100)

    @model_validator(mode="after")
    def validate_text_fields(self):
        if not self.name.strip():
            raise ValueError("Product name cannot be empty.")

        if not self.unit.strip():
            raise ValueError("Product unit cannot be empty.")

        return self


class ProductUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: Optional[str] = Field(default=None, min_length=1, max_length=150)
    sku: Optional[str] = Field(default=None, max_length=80)
    barcode: Optional[str] = Field(default=None, max_length=100)
    category: Optional[str] = Field(default=None, max_length=100)
    description: Optional[str] = Field(default=None, max_length=1000)

    unit: Optional[str] = Field(default=None, min_length=1, max_length=30)

    purchase_price: Optional[float] = Field(default=None, ge=0)
    selling_price: Optional[float] = Field(default=None, ge=0)
    tax_rate: Optional[float] = Field(default=None, ge=0, le=100)

    @model_validator(mode="before")
    @classmethod
    def reject_null_required_fields(cls, data):
        if isinstance(data, dict):
            protected_fields = {
                "name",
                "unit",
                "selling_price",
                "tax_rate",
            }

            for field in protected_fields:
                if field in data and data[field] is None:
                    raise ValueError(
                        f"{field} cannot be null."
                    )

        return data

    @model_validator(mode="after")
    def validate_text_fields(self):
        if self.name is not None and not self.name.strip():
            raise ValueError("Product name cannot be empty.")

        if self.unit is not None and not self.unit.strip():
            raise ValueError("Product unit cannot be empty.")

        return self


class ProductResponse(BaseModel):
    id: str
    business_id: str

    name: str
    sku: Optional[str] = None
    barcode: Optional[str] = None
    category: Optional[str] = None
    description: Optional[str] = None

    unit: str
    purchase_price: Optional[float] = None
    selling_price: float
    tax_rate: float

    is_active: bool
    created_at: datetime
    updated_at: datetime
