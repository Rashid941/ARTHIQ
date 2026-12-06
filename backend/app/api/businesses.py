from bson import ObjectId
from bson.errors import InvalidId

from fastapi import APIRouter, Depends, HTTPException, status

from app.api.auth import get_current_user_id
from app.schemas.business import BusinessUpdateRequest
from app.services.business_service import (
    get_user_businesses,
    get_authorized_business,
    update_business,
)

router = APIRouter(prefix="/businesses", tags=["Business Management"])


def parse_business_id(business_id: str) -> ObjectId:
    try:
        return ObjectId(business_id)
    except (InvalidId, TypeError):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid business ID.",
        )


@router.get("")
def list_businesses(user_id: ObjectId = Depends(get_current_user_id)):
    return {"businesses": get_user_businesses(user_id)}


@router.get("/{business_id}")
def business_details(
    business_id: str,
    user_id: ObjectId = Depends(get_current_user_id),
):
    business_object_id = parse_business_id(business_id)
    business, membership = get_authorized_business(business_object_id, user_id)
    if not business:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Business not found or access denied.",
        )
    return {
        "business_id": str(business["_id"]),
        "business_name": business["business_name"],
        "business_type": business["business_type"],
        "gstin": business.get("gstin"),
        "gst_supplier_state_code": business.get("gst_supplier_state_code"),
        "gst_supplier_state_confirmed": bool(
            business.get("gst_supplier_state_confirmed", False)
        ),
        "sales_targets": business.get("sales_targets") or {},
        "invoice_profile": business.get("invoice_profile") or {},
        "role": membership["role"],
        "is_active": business["is_active"],
    }


@router.patch("/{business_id}")
def edit_business(
    business_id: str,
    data: BusinessUpdateRequest,
    user_id: ObjectId = Depends(get_current_user_id),
):
    business_object_id = parse_business_id(business_id)
    update_data = data.model_dump(exclude_unset=True, exclude_none=True)

    # Preserve existing GSTIN clear behaviour (explicit null or blank clears it).
    if "gstin" in data.model_fields_set:
        update_data["gstin"] = data.gstin

    if "gst_supplier_state_code" in data.model_fields_set:
        update_data["gst_supplier_state_code"] = data.gst_supplier_state_code
        update_data["gst_supplier_state_confirmed"] = bool(
            data.gst_supplier_state_code is not None
            and data.gst_supplier_state_confirmed is True
        )

    # Allow an explicitly supplied null target object to clear all targets.
    if "sales_targets" in data.model_fields_set:
        update_data["sales_targets"] = (
            data.sales_targets.model_dump(exclude_unset=True)
            if data.sales_targets is not None
            else {}
        )

    if "invoice_profile" in data.model_fields_set:
        update_data["invoice_profile"] = (
            data.invoice_profile.model_dump(exclude_unset=True)
            if data.invoice_profile is not None
            else {}
        )

    result, error = update_business(business_object_id, user_id, update_data)
    if error == "not_found":
        raise HTTPException(status_code=404, detail="Business not found or access denied.")
    if error == "forbidden":
        raise HTTPException(status_code=403, detail="Only the business owner can update this profile.")
    if error == "empty_update":
        raise HTTPException(status_code=400, detail="Provide at least one field to update.")

    return {
        "message": "Business profile updated successfully.",
        "business": result,
    }
