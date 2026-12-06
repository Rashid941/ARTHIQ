
from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, model_validator


class StockMovementRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    product_id: str = Field(min_length=24, max_length=24)
    quantity: float = Field(gt=0, le=1_000_000_000)
    notes: Optional[str] = Field(default=None, max_length=500)

    @model_validator(mode="after")
    def validate_product_id(self):
        from bson import ObjectId

        if not ObjectId.is_valid(self.product_id):
            raise ValueError("Invalid product ID.")

        if self.notes is not None:
            self.notes = self.notes.strip() or None

        return self


class StockAdjustmentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    product_id: str = Field(min_length=24, max_length=24)
    adjustment_type: Literal["increase", "decrease"]
    quantity: float = Field(gt=0, le=1_000_000_000)
    reason: str = Field(min_length=3, max_length=500)

    @model_validator(mode="after")
    def validate_fields(self):
        from bson import ObjectId

        if not ObjectId.is_valid(self.product_id):
            raise ValueError("Invalid product ID.")

        self.reason = self.reason.strip()

        if len(self.reason) < 3:
            raise ValueError("Adjustment reason must contain at least 3 characters.")

        return self


class InventoryBalanceResponse(BaseModel):
    id: str
    business_id: str
    product_id: str
    product_name: str
    quantity: float
    minimum_stock: float
    updated_at: datetime


class InventoryMovementResponse(BaseModel):
    id: str
    business_id: str
    product_id: str
    movement_type: Literal[
        "opening",
        "stock_in",
        "stock_out",
        "adjustment_in",
        "adjustment_out",
    ]
    quantity: float
    quantity_before: float
    quantity_after: float
    notes: Optional[str] = None
    created_by: str
    created_at: datetime


class MinimumStockUpdateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    minimum_stock: float = Field(
        ge=0,
        le=1_000_000_000,
    )
