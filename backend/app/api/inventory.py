from datetime import date, datetime, time, timezone
import re

from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Query

from app.api.auth import get_current_user_id
from app.core.database import get_database
from app.core.permissions import require_permission

from app.schemas.inventory import (
    StockMovementRequest,
    StockAdjustmentRequest,
    MinimumStockUpdateRequest,
)

from app.services.inventory_service import (
    add_opening_stock,
    add_stock,
    remove_stock,
    adjust_stock,
    update_minimum_stock,
    get_low_stock_products,
    get_inventory_movements,
    get_product_movement_summary,
)


router = APIRouter(prefix="/inventory", tags=["Inventory"])


# ==================================================
# BUSINESS ACCESS AND PERMISSION
# ==================================================

def require_inventory_permission(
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

    return business_object_id


# ==================================================
# AUDIT LOGGING
# ==================================================

def write_inventory_audit_log(
    database,
    business_id,
    actor_user_id,
    product_id,
    action,
    after=None,
):
    try:
        database.audit_logs.insert_one({
            "business_id": business_id,
            "actor_user_id": actor_user_id,
            "entity_type": "inventory",
            "entity_id": product_id,
            "action": action,
            "after": after,
            "created_at": datetime.now(timezone.utc),
        })

        return True

    except Exception:
        return False


# ==================================================
# REQUEST VALIDATION
# ==================================================

def validate_product_id(product_id):
    if not ObjectId.is_valid(product_id):
        raise HTTPException(
            status_code=400,
            detail="Invalid product ID.",
        )

    return ObjectId(product_id)


# ==================================================
# DATE VALIDATION
# ==================================================

def parse_inventory_date(value, end_of_day=False):
    """
    Parse YYYY-MM-DD into a UTC datetime boundary.
    End date is inclusive.
    """
    if value is None:
        return None

    try:
        parsed_date = date.fromisoformat(value)

        boundary_time = (
            time.max if end_of_day else time.min
        )

        return datetime.combine(
            parsed_date,
            boundary_time,
            tzinfo=timezone.utc,
        )

    except ValueError:
        raise HTTPException(
            status_code=400,
            detail="Invalid date. Use YYYY-MM-DD format.",
        )

# ==================================================
# 1. OPENING STOCK
# ==================================================

@router.post("/businesses/{business_id}/opening-stock")
def create_opening_stock(
    business_id: str,
    payload: StockMovementRequest,
    database=Depends(get_database),
    current_user_id=Depends(get_current_user_id),
):
    business_object_id = require_inventory_permission(
        database,
        business_id,
        current_user_id,
        "inventory:manage",
    )

    product_object_id = validate_product_id(payload.product_id)

    try:
        balance = add_opening_stock(
            database=database,
            business_id=business_object_id,
            product_id=product_object_id,
            created_by=current_user_id,
            quantity=payload.quantity,
            notes=payload.notes,
        )

    except ValueError as error:
        raise HTTPException(status_code=409, detail=str(error))

    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error))

    audit_logged = write_inventory_audit_log(
        database,
        business_object_id,
        current_user_id,
        product_object_id,
        "inventory.opening_stock",
        after=balance,
    )

    return {
        "message": "Opening stock recorded successfully.",
        "balance": balance,
        "audit_logged": audit_logged,
    }


# ==================================================
# 2. STOCK IN
# ==================================================

@router.post("/businesses/{business_id}/stock-in")
def create_stock_in(
    business_id: str,
    payload: StockMovementRequest,
    database=Depends(get_database),
    current_user_id=Depends(get_current_user_id),
):
    business_object_id = require_inventory_permission(
        database,
        business_id,
        current_user_id,
        "inventory:manage",
    )

    product_object_id = validate_product_id(payload.product_id)

    try:
        balance = add_stock(
            database=database,
            business_id=business_object_id,
            product_id=product_object_id,
            created_by=current_user_id,
            quantity=payload.quantity,
            notes=payload.notes,
        )

    except ValueError as error:
        raise HTTPException(status_code=409, detail=str(error))

    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error))

    audit_logged = write_inventory_audit_log(
        database,
        business_object_id,
        current_user_id,
        product_object_id,
        "inventory.stock_in",
        after=balance,
    )

    return {
        "message": "Stock added successfully.",
        "balance": balance,
        "audit_logged": audit_logged,
    }


# ==================================================
# 3. STOCK OUT
# ==================================================

@router.post("/businesses/{business_id}/stock-out")
def create_stock_out(
    business_id: str,
    payload: StockMovementRequest,
    database=Depends(get_database),
    current_user_id=Depends(get_current_user_id),
):
    business_object_id = require_inventory_permission(
        database,
        business_id,
        current_user_id,
        "inventory:manage",
    )

    product_object_id = validate_product_id(payload.product_id)

    try:
        balance = remove_stock(
            database=database,
            business_id=business_object_id,
            product_id=product_object_id,
            created_by=current_user_id,
            quantity=payload.quantity,
            notes=payload.notes,
        )

    except ValueError as error:
        raise HTTPException(status_code=409, detail=str(error))

    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error))

    audit_logged = write_inventory_audit_log(
        database,
        business_object_id,
        current_user_id,
        product_object_id,
        "inventory.stock_out",
        after=balance,
    )

    return {
        "message": "Stock removed successfully.",
        "balance": balance,
        "audit_logged": audit_logged,
    }


# ==================================================
# 4. STOCK ADJUSTMENT
# ==================================================

@router.post("/businesses/{business_id}/adjustment")
def create_stock_adjustment(
    business_id: str,
    payload: StockAdjustmentRequest,
    database=Depends(get_database),
    current_user_id=Depends(get_current_user_id),
):
    business_object_id = require_inventory_permission(
        database,
        business_id,
        current_user_id,
        "inventory:manage",
    )

    product_object_id = validate_product_id(payload.product_id)

    try:
        balance = adjust_stock(
            database=database,
            business_id=business_object_id,
            product_id=product_object_id,
            created_by=current_user_id,
            quantity=payload.quantity,
            adjustment_type=payload.adjustment_type,
            reason=payload.reason,
        )

    except ValueError as error:
        raise HTTPException(status_code=409, detail=str(error))

    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error))

    audit_logged = write_inventory_audit_log(
        database,
        business_object_id,
        current_user_id,
        product_object_id,
        "inventory.adjustment",
        after=balance,
    )

    return {
        "message": "Stock adjusted successfully.",
        "balance": balance,
        "audit_logged": audit_logged,
    }


# ==================================================
# 5. INVENTORY BALANCE LIST
# ==================================================

@router.get("/businesses/{business_id}/balances")
def get_inventory_balances(
    business_id: str,
    search: str | None = Query(default=None, max_length=100),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    database=Depends(get_database),
    current_user_id=Depends(get_current_user_id),
):
    business_object_id = require_inventory_permission(
        database,
        business_id,
        current_user_id,
        "inventory:view",
    )

    query = {"business_id": business_object_id}

    if search:
        safe_search = re.escape(search.strip())

        query["product_name"] = {
            "$regex": safe_search,
            "$options": "i",
        }

    total = database.inventory_balances.count_documents(query)

    balances = list(
        database.inventory_balances.find(query)
        .sort("product_name", 1)
        .skip((page - 1) * page_size)
        .limit(page_size)
    )

    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": (total + page_size - 1) // page_size,
        "balances": [
            {
                "id": str(item["_id"]),
                "business_id": str(item["business_id"]),
                "product_id": str(item["product_id"]),
                "product_name": item["product_name"],
                "quantity": float(item.get("quantity", 0)),
                "minimum_stock": float(item.get("minimum_stock", 0)),
                "updated_at": item["updated_at"],
            }
            for item in balances
        ],
    }



# ==================================================
# 6. ADVANCED MOVEMENT HISTORY
# ==================================================

@router.get("/businesses/{business_id}/movements")
def get_business_inventory_movements(
    business_id: str,
    product_id: str | None = None,
    movement_type: str | None = None,
    start_date: str | None = Query(default=None),
    end_date: str | None = Query(default=None),
    search: str | None = Query(default=None, max_length=100),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    database=Depends(get_database),
    current_user_id=Depends(get_current_user_id),
):
    business_object_id = require_inventory_permission(
        database,
        business_id,
        current_user_id,
        "inventory:view",
    )

    product_object_id = None

    if product_id:
        product_object_id = validate_product_id(product_id)

    allowed_types = {
        "opening",
        "stock_in",
        "stock_out",
        "adjustment_in",
        "adjustment_out",
    }

    if movement_type and movement_type not in allowed_types:
        raise HTTPException(
            status_code=400,
            detail="Invalid movement type.",
        )

    start_datetime = parse_inventory_date(start_date)
    end_datetime = parse_inventory_date(
        end_date,
        end_of_day=True,
    )

    if (
        start_datetime is not None
        and end_datetime is not None
        and start_datetime > end_datetime
    ):
        raise HTTPException(
            status_code=400,
            detail="start_date cannot be after end_date.",
        )

    return get_inventory_movements(
        database=database,
        business_id=business_object_id,
        product_id=product_object_id,
        movement_type=movement_type,
        start_date=start_datetime,
        end_date=end_datetime,
        search=search.strip() if search else None,
        page=page,
        page_size=page_size,
    )


# ==================================================
# 6B. PRODUCT-WISE MOVEMENT SUMMARY
# ==================================================

@router.get("/businesses/{business_id}/movement-summary")
def get_business_movement_summary(
    business_id: str,
    product_id: str | None = None,
    start_date: str | None = Query(default=None),
    end_date: str | None = Query(default=None),
    database=Depends(get_database),
    current_user_id=Depends(get_current_user_id),
):
    business_object_id = require_inventory_permission(
        database,
        business_id,
        current_user_id,
        "inventory:view",
    )

    product_object_id = None

    if product_id:
        product_object_id = validate_product_id(product_id)

    start_datetime = parse_inventory_date(start_date)
    end_datetime = parse_inventory_date(
        end_date,
        end_of_day=True,
    )

    if (
        start_datetime is not None
        and end_datetime is not None
        and start_datetime > end_datetime
    ):
        raise HTTPException(
            status_code=400,
            detail="start_date cannot be after end_date.",
        )

    return get_product_movement_summary(
        database=database,
        business_id=business_object_id,
        product_id=product_object_id,
        start_date=start_datetime,
        end_date=end_datetime,
    )



# ==================================================
# 7. UPDATE MINIMUM STOCK LEVEL
# ==================================================

@router.patch(
    "/businesses/{business_id}/products/{product_id}/minimum-stock"
)
def set_minimum_stock(
    business_id: str,
    product_id: str,
    payload: MinimumStockUpdateRequest,
    database=Depends(get_database),
    current_user_id=Depends(get_current_user_id),
):
    business_object_id = require_inventory_permission(
        database,
        business_id,
        current_user_id,
        "inventory:manage",
    )

    product_object_id = validate_product_id(product_id)

    try:
        balance = update_minimum_stock(
            database=database,
            business_id=business_object_id,
            product_id=product_object_id,
            minimum_stock=payload.minimum_stock,
        )

    except LookupError as error:
        raise HTTPException(status_code=404, detail=str(error))

    except ValueError as error:
        raise HTTPException(status_code=409, detail=str(error))

    audit_logged = write_inventory_audit_log(
        database,
        business_object_id,
        current_user_id,
        product_object_id,
        "inventory.minimum_stock_updated",
        after=balance,
    )

    return {
        "message": "Minimum stock level updated successfully.",
        "balance": balance,
        "audit_logged": audit_logged,
    }


# ==================================================
# 8. LOW STOCK ALERTS
# ==================================================

@router.get("/businesses/{business_id}/low-stock")
def get_business_low_stock(
    business_id: str,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    database=Depends(get_database),
    current_user_id=Depends(get_current_user_id),
):
    business_object_id = require_inventory_permission(
        database,
        business_id,
        current_user_id,
        "inventory:view",
    )

    return get_low_stock_products(
        database=database,
        business_id=business_object_id,
        page=page,
        page_size=page_size,
    )
