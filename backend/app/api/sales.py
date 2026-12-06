from datetime import date, datetime, time, timedelta, timezone
from typing import Literal, Optional
from zoneinfo import ZoneInfo

from bson import ObjectId

from fastapi import (
    APIRouter,
    Depends,
    Header,
    HTTPException,
    Query,
    status,
)

from app.api.auth import get_current_user_id
from app.core.config import settings
from app.core.database import get_database
from app.core.permissions import has_permission, require_permission

from app.schemas.sales import (
    SaleCreateRequest,
    SaleResponse,
    SaleListResponse,
    SalesSummaryResponse,
    SaleReturnRequest,
    SaleReturnResponse,
    SaleRefundProcessRequest,
    PaymentCreateRequest,
    PaymentTransactionListResponse,
    PaymentTransactionResponse,
    PaymentMutationResponse,
    OutstandingLedgerResponse,
)
from app.schemas.public_invoice import (
    PublicInvoiceLinkCreateRequest,
    PublicInvoiceLinkResponse,
    PublicInvoiceLinkRevocationResponse,
)

from app.services.sales_service import (
    create_sale,
    serialize_sale,
    get_sales,
    get_sales_summary,
    cancel_sale,
    process_sale_return,
    get_sale_returns,
    process_sale_refund,
)
from app.services.payment_service import list_sale_payments, record_sale_payment
from app.services.outstanding_service import get_outstanding_ledger
from app.services.public_invoice_service import issue_public_invoice_link, revoke_public_invoice_links
from app.services.whatsapp_cloud import create_whatsapp_provider


router = APIRouter(prefix="/sales", tags=["Sales"])


@router.get("/whatsapp-integration-status")
def whatsapp_integration_status():
    """Report configuration presence only; this does not verify Meta authorization or delivery."""
    status_value = "configured_not_verified" if create_whatsapp_provider().is_configured else "not_connected"
    return {"provider": "meta_cloud_api", "status": status_value}


def test_data_only_for_mode(data_mode):
    if data_mode == "development":
        if not settings.DEBUG:
            raise HTTPException(status_code=403, detail="Development data is unavailable in this environment.")
        return True
    return False


# ==================================================
# BUSINESS ACCESS AND PERMISSION VALIDATION
# ==================================================

def require_sales_permission(
    database,
    business_id,
    user_id,
    permission,
):
    if not ObjectId.is_valid(str(business_id)):
        raise HTTPException(
            status_code=400,
            detail="Invalid business ID.",
        )

    business_object_id = ObjectId(str(business_id))

    business = database.businesses.find_one({
        "_id": business_object_id,
        "is_active": True,
    })

    if not business:
        raise HTTPException(
            status_code=404,
            detail="Business not found or inactive.",
        )

    user = database.users.find_one({
        "_id": user_id,
        "is_active": True,
    })

    if not user:
        raise HTTPException(
            status_code=401,
            detail="Active user account required.",
        )

    membership = database.business_memberships.find_one({
        "business_id": business_object_id,
        "user_id": user_id,
        "$or": [
            {"status": "active"},
            {
                "status": {"$exists": False},
                "is_active": True,
            },
        ],
    })

    if not membership:
        raise HTTPException(
            status_code=403,
            detail="You do not have access to this business.",
        )

    require_permission(
        membership.get("role", ""),
        permission,
        membership.get("permissions", []),
    )

    return business_object_id, membership


# ==================================================
# 1. CREATE SALE / INVOICE
# ==================================================

@router.post(
    "/businesses/{business_id}",
    response_model=SaleResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_business_sale(
    business_id: str,
    payload: SaleCreateRequest,
    database=Depends(get_database),
    current_user_id=Depends(get_current_user_id),
):
    business_object_id, _ = require_sales_permission(
        database,
        business_id,
        current_user_id,
        "sales:create",
    )

    try:
        return create_sale(
            database=database,
            business_id=business_object_id,
            created_by=current_user_id,
            data=payload,
            created_at_override=payload.synthetic_created_at,
        )

    except LookupError as error:
        raise HTTPException(
            status_code=404,
            detail=str(error),
        )

    except ValueError as error:
        raise HTTPException(
            status_code=409,
            detail=str(error),
        )


# ==================================================
# 2. LIST SALES / INVOICES
# ==================================================

@router.get(
    "/businesses/{business_id}",
    response_model=SaleListResponse,
)
def list_business_sales(
    business_id: str,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    search: Optional[str] = Query(default=None, max_length=100),

    payment_status: Optional[
        Literal["paid", "partially_paid", "unpaid"]
    ] = None,

    sale_status: Optional[
        Literal["completed", "cancelled"]
    ] = Query(default=None, alias="status"),

    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    data_mode: Literal["business", "development"] = "business",

    database=Depends(get_database),
    current_user_id=Depends(get_current_user_id),
):
    business_object_id, _ = require_sales_permission(
        database,
        business_id,
        current_user_id,
        "sales:view",
    )
    test_data_only = test_data_only_for_mode(data_mode)

    if start_date and end_date and start_date > end_date:
        raise HTTPException(
            status_code=400,
            detail="Start date cannot be after end date.",
        )

    start_at = None
    end_at = None

    if start_date:
        business_timezone = ZoneInfo("Asia/Kolkata")
        start_at = datetime.combine(
            start_date,
            time.min,
            tzinfo=business_timezone,
        ).astimezone(timezone.utc)

    if end_date:
        business_timezone = ZoneInfo("Asia/Kolkata")
        end_at = datetime.combine(
            end_date + timedelta(days=1),
            time.min,
            tzinfo=business_timezone,
        ).astimezone(timezone.utc)

    try:
        return get_sales(
            database=database,
            business_id=business_object_id,
            page=page,
            page_size=page_size,
            search=search,
            payment_status=payment_status,
            status=sale_status,
            start_at=start_at,
            end_at=end_at,
            test_data_only=test_data_only,
        )

    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail=str(error),
        )


# ==================================================
# 3. SALES SUMMARY
# ==================================================

@router.get(
    "/businesses/{business_id}/summary",
    response_model=SalesSummaryResponse,
)
def business_sales_summary(
    business_id: str,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    data_mode: Literal["business", "development"] = "business",
    database=Depends(get_database),
    current_user_id=Depends(get_current_user_id),
):
    business_object_id, _ = require_sales_permission(
        database,
        business_id,
        current_user_id,
        "sales:view",
    )
    test_data_only = test_data_only_for_mode(data_mode)

    if start_date and end_date and start_date > end_date:
        raise HTTPException(
            status_code=400,
            detail="Start date cannot be after end date.",
        )

    # ARTHIQ reporting periods follow the business timezone (India).
    # Convert local midnight boundaries to UTC before querying MongoDB.
    business_timezone = ZoneInfo("Asia/Kolkata")

    start_at = (
        datetime.combine(
            start_date,
            time.min,
            tzinfo=business_timezone,
        ).astimezone(timezone.utc)
        if start_date else None
    )

    end_at = (
        datetime.combine(
            end_date + timedelta(days=1),
            time.min,
            tzinfo=business_timezone,
        ).astimezone(timezone.utc)
        if end_date else None
    )

    try:
        return get_sales_summary(
            database=database,
            business_id=business_object_id,
            start_at=start_at,
            end_at=end_at,
            test_data_only=test_data_only,
        )

    except ValueError as error:
        raise HTTPException(
            status_code=400,
            detail=str(error),
        )


# ==================================================
# 4. GET SALE / INVOICE DETAILS
# ==================================================

@router.get(
    "/businesses/{business_id}/outstanding",
    response_model=OutstandingLedgerResponse,
)
def get_business_outstanding_ledger(
    business_id: str,
    start_date: Optional[date] = None,
    end_date: Optional[date] = None,
    data_mode: Literal["business", "development"] = "business",
    database=Depends(get_database),
    current_user_id=Depends(get_current_user_id),
):
    business_object_id, membership = require_sales_permission(
        database, business_id, current_user_id, "sales:view"
    )
    test_data_only = test_data_only_for_mode(data_mode)
    if start_date and end_date and start_date > end_date:
        raise HTTPException(status_code=400, detail="Start date cannot be after end date.")
    business_timezone = ZoneInfo("Asia/Kolkata")
    start_at = datetime.combine(start_date, time.min, tzinfo=business_timezone).astimezone(timezone.utc) if start_date else None
    end_at = datetime.combine(end_date + timedelta(days=1), time.min, tzinfo=business_timezone).astimezone(timezone.utc) if end_date else None
    include_phone = has_permission("owner" if membership.get("role") == "owner" else membership.get("role", ""), "sales:record_payment", membership.get("permissions", []))
    try:
        return get_outstanding_ledger(
            database,
            business_object_id,
            start_at=start_at,
            end_at=end_at,
            test_data_only=test_data_only,
            include_phone=include_phone,
        )
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error))


@router.get(
    "/businesses/{business_id}/{sale_id}",
    response_model=SaleResponse,
)
def get_business_sale(
    business_id: str,
    sale_id: str,
    data_mode: Literal["business", "development"] = "business",
    database=Depends(get_database),
    current_user_id=Depends(get_current_user_id),
):
    business_object_id, _ = require_sales_permission(
        database,
        business_id,
        current_user_id,
        "sales:view",
    )
    test_data_only = test_data_only_for_mode(data_mode)

    if not ObjectId.is_valid(sale_id):
        raise HTTPException(status_code=400, detail="Invalid sale ID.")

    sale = database.sales.find_one({
        "_id": ObjectId(sale_id),
        "business_id": business_object_id,
        "is_test_data": True if test_data_only else {"$ne": True},
    })
    if not sale:
        raise HTTPException(status_code=404, detail="Invoice not found.")
    return serialize_sale(sale)


@router.get(
    "/businesses/{business_id}/{sale_id}/payments",
    response_model=PaymentTransactionListResponse,
)
def get_business_sale_payments(
    business_id: str,
    sale_id: str,
    data_mode: Literal["business", "development"] = "business",
    database=Depends(get_database),
    current_user_id=Depends(get_current_user_id),
):
    business_object_id, _ = require_sales_permission(database, business_id, current_user_id, "sales:view")
    test_data_only = test_data_only_for_mode(data_mode)
    if not ObjectId.is_valid(sale_id):
        raise HTTPException(status_code=400, detail="Invalid sale ID.")
    sale = database.sales.find_one({
        "_id": ObjectId(sale_id),
        "business_id": business_object_id,
        "is_test_data": True if test_data_only else {"$ne": True},
    }, {"_id": 1})
    if not sale:
        raise HTTPException(status_code=404, detail="Invoice not found.")
    return list_sale_payments(database, business_object_id, ObjectId(sale_id))


@router.post(
    "/businesses/{business_id}/{sale_id}/payments",
    response_model=PaymentMutationResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_business_sale_payment(
    business_id: str,
    sale_id: str,
    payload: PaymentCreateRequest,
    idempotency_key: str = Header(..., alias="Idempotency-Key", min_length=1, max_length=120),
    data_mode: Literal["business", "development"] = "business",
    database=Depends(get_database),
    current_user_id=Depends(get_current_user_id),
):
    business_object_id, _ = require_sales_permission(database, business_id, current_user_id, "sales:record_payment")
    test_data_only = test_data_only_for_mode(data_mode)
    if not ObjectId.is_valid(sale_id):
        raise HTTPException(status_code=400, detail="Invalid sale ID.")
    sale_filter = {
        "_id": ObjectId(sale_id),
        "business_id": business_object_id,
        "is_test_data": True if test_data_only else {"$ne": True},
    }
    if not database.sales.find_one(sale_filter, {"_id": 1}):
        raise HTTPException(status_code=404, detail="Invoice not found.")
    try:
        result = record_sale_payment(
            database,
            business_object_id,
            ObjectId(sale_id),
            current_user_id,
            payload,
            idempotency_key,
        )
        result["sale"] = serialize_sale(result["sale"])
        return result
    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error))
    except ValueError as error:
        raise HTTPException(status_code=409, detail=str(error))


@router.post(
    "/businesses/{business_id}/{sale_id}/public-link",
    response_model=PublicInvoiceLinkResponse,
)
def create_business_public_invoice_link(
    business_id: str,
    sale_id: str,
    payload: PublicInvoiceLinkCreateRequest,
    data_mode: Literal["business", "development"] = "business",
    database=Depends(get_database),
    current_user_id=Depends(get_current_user_id),
):
    business_object_id, membership = require_sales_permission(
        database, business_id, current_user_id, "sales:view"
    )
    if membership.get("role") != "owner":
        raise HTTPException(status_code=403, detail="Only a business owner can issue a public invoice link.")
    test_data_only = test_data_only_for_mode(data_mode)
    if not ObjectId.is_valid(sale_id):
        raise HTTPException(status_code=400, detail="Invalid sale ID.")
    sale = database.sales.find_one({
        "_id": ObjectId(sale_id),
        "business_id": business_object_id,
        "is_test_data": True if test_data_only else {"$ne": True},
    })
    if not sale:
        raise HTTPException(status_code=404, detail="Invoice not found.")
    return issue_public_invoice_link(
        database, sale, current_user_id, payload.expires_in_days
    )


@router.delete(
    "/businesses/{business_id}/{sale_id}/public-link",
    response_model=PublicInvoiceLinkRevocationResponse,
)
def revoke_business_public_invoice_links(
    business_id: str,
    sale_id: str,
    data_mode: Literal["business", "development"] = "business",
    database=Depends(get_database),
    current_user_id=Depends(get_current_user_id),
):
    business_object_id, membership = require_sales_permission(
        database, business_id, current_user_id, "sales:view"
    )
    if membership.get("role") != "owner":
        raise HTTPException(status_code=403, detail="Only a business owner can revoke a public invoice link.")
    test_data_only = test_data_only_for_mode(data_mode)
    if not ObjectId.is_valid(sale_id):
        raise HTTPException(status_code=400, detail="Invalid sale ID.")
    sale_id_object = ObjectId(sale_id)
    sale = database.sales.find_one({
        "_id": sale_id_object,
        "business_id": business_object_id,
        "is_test_data": True if test_data_only else {"$ne": True},
    }, {"_id": 1})
    if not sale:
        raise HTTPException(status_code=404, detail="Invoice not found.")
    revoked = revoke_public_invoice_links(database, business_object_id, sale_id_object)
    return {"revoked": revoked}

# ==================================================
# 5. CANCEL SALE / INVOICE
# ==================================================

@router.post(
    "/businesses/{business_id}/{sale_id}/cancel",
)
def cancel_business_sale(
    business_id: str,
    sale_id: str,
    reason: str = Query(min_length=3, max_length=500),
    database=Depends(get_database),
    current_user_id=Depends(get_current_user_id),
):
    business_object_id, _ = require_sales_permission(
        database,
        business_id,
        current_user_id,
        "sales:cancel",
    )

    if not ObjectId.is_valid(sale_id):
        raise HTTPException(
            status_code=400,
            detail="Invalid sale ID.",
        )

    try:
        return cancel_sale(
            database=database,
            business_id=business_object_id,
            sale_id=ObjectId(sale_id),
            cancelled_by=current_user_id,
            reason=reason,
        )

    except LookupError as error:
        raise HTTPException(
            status_code=404,
            detail=str(error),
        )

    except ValueError as error:
        raise HTTPException(
            status_code=409,
            detail=str(error),
        )


# ==================================================
# 6. PARTIAL PRODUCT RETURN
# ==================================================

@router.post(
    "/businesses/{business_id}/{sale_id}/returns",
    response_model=SaleReturnResponse,
    status_code=status.HTTP_201_CREATED,
)
def return_business_sale_items(
    business_id: str,
    sale_id: str,
    payload: SaleReturnRequest,
    idempotency_key: str | None = Header(default=None, alias="Idempotency-Key", min_length=1, max_length=120),
    database=Depends(get_database),
    current_user_id=Depends(get_current_user_id),
):
    business_object_id, _ = require_sales_permission(
        database,
        business_id,
        current_user_id,
        "sales:return",
    )

    if not ObjectId.is_valid(sale_id):
        raise HTTPException(
            status_code=400,
            detail="Invalid sale ID.",
        )

    try:
        return process_sale_return(
            database=database,
            business_id=business_object_id,
            sale_id=ObjectId(sale_id),
            returned_by=current_user_id,
            data=payload,
            idempotency_key=idempotency_key,
        )

    except LookupError as error:
        raise HTTPException(
            status_code=404,
            detail=str(error),
        )

    except ValueError as error:
        raise HTTPException(
            status_code=409,
            detail=str(error),
        )


# ==================================================
# 7. GET SALE RETURN HISTORY
# ==================================================

@router.get(
    "/businesses/{business_id}/{sale_id}/returns",
    response_model=list[SaleReturnResponse],
)
def get_business_sale_returns(
    business_id: str,
    sale_id: str,
    database=Depends(get_database),
    current_user_id=Depends(get_current_user_id),
):
    business_object_id, _ = require_sales_permission(
        database,
        business_id,
        current_user_id,
        "sales:view",
    )

    if not ObjectId.is_valid(sale_id):
        raise HTTPException(
            status_code=400,
            detail="Invalid sale ID.",
        )

    try:
        return get_sale_returns(
            database=database,
            business_id=business_object_id,
            sale_id=ObjectId(sale_id),
        )

    except LookupError as error:
        raise HTTPException(
            status_code=404,
            detail=str(error),
        )


# ==================================================
# 8. MANUAL REFUND PROCESSING
# ==================================================

@router.post(
    "/businesses/{business_id}/{sale_id}/returns/{return_id}/process-refund",
    response_model=SaleReturnResponse,
)
def process_business_sale_refund(
    business_id: str,
    sale_id: str,
    return_id: str,
    payload: SaleRefundProcessRequest,
    database=Depends(get_database),
    current_user_id=Depends(get_current_user_id),
):
    business_object_id, _ = require_sales_permission(
        database,
        business_id,
        current_user_id,
        "sales:return",
    )

    if not ObjectId.is_valid(sale_id):
        raise HTTPException(
            status_code=400,
            detail="Invalid sale ID.",
        )

    if not ObjectId.is_valid(return_id):
        raise HTTPException(
            status_code=400,
            detail="Invalid return ID.",
        )

    try:
        return process_sale_refund(
            database=database,
            business_id=business_object_id,
            sale_id=ObjectId(sale_id),
            return_id=ObjectId(return_id),
            processed_by=current_user_id,
            data=payload,
        )

    except LookupError as error:
        raise HTTPException(
            status_code=404,
            detail=str(error),
        )

    except ValueError as error:
        raise HTTPException(
            status_code=409,
            detail=str(error),
        )


