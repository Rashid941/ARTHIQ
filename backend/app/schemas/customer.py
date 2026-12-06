from typing import Literal, Optional

from bson import ObjectId
from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator


class CustomerCreateRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=2, max_length=100)
    phone: Optional[str] = Field(default=None, pattern=r"^\+[1-9][0-9]{7,14}$")
    address: Optional[str] = Field(default=None, max_length=500)
    gstin: Optional[str] = Field(default=None, max_length=30)
    notes: Optional[str] = Field(default=None, max_length=300)
    is_test_data: bool = False
    test_run_id: Optional[str] = Field(default=None, min_length=1, max_length=100)
    test_data_source: Optional[Literal["arthiq_dashboard_integration"]] = None
    synthetic_data_note: Optional[str] = Field(default=None, min_length=10, max_length=300)

    @field_validator("name")
    @classmethod
    def normalize_name(cls, value: str) -> str:
        value = " ".join(value.split())
        if len(value) < 2:
            raise ValueError("Customer name must contain at least two characters.")
        return value

    @model_validator(mode="after")
    def validate_test_provenance(self):
        if self.is_test_data and not all((self.test_run_id, self.test_data_source, self.synthetic_data_note)):
            raise ValueError("Synthetic customers require a run ID, source and synthetic-data note.")
        if not self.is_test_data and any((self.test_run_id, self.test_data_source, self.synthetic_data_note)):
            raise ValueError("Synthetic provenance fields require is_test_data=true.")
        return self


class CustomerResponse(BaseModel):
    id: str
    business_id: str
    name: str
    phone: Optional[str] = None
    address: Optional[str] = None
    gstin: Optional[str] = None
    notes: Optional[str] = None
    is_test_data: bool = False
    test_run_id: Optional[str] = None
    test_data_source: Optional[str] = None
    synthetic_data_note: Optional[str] = None
    is_active: bool = True


class CustomerListResponse(BaseModel):
    total: int
    page: int
    page_size: int
    total_pages: int
    customers: list[CustomerResponse]
