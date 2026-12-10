
from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Query, status
from datetime import datetime, timezone
from app.api.auth import get_current_user_id
from app.core.database import get_database
from app.core.permissions import require_permission

from app.schemas.product import (
    ProductCreateRequest,
    ProductUpdateRequest,
)

from app.services.product_service import (
    create_product,
    list_products,
    normalize_barcode,
    update_product,
    soft_delete_product,
)


router = APIRouter(prefix="/products", tags=["Products"])


# ==================================================
# BUSINESS ACCESS AND PERMISSION VALIDATION
# ==================================================

def require_product_permission(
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
# AUDIT LOGGING
# ==================================================

def write_product_audit_log(
    database,
    business_id,
    actor_user_id,
    product_id,
    action,
    before=None,
    after=None,
):
    try:
        database.audit_logs.insert_one({
            "business_id": business_id,
            "actor_user_id": actor_user_id,
            "entity_type": "product",
            "entity_id": product_id,
            "action": action,
            "before": before,
            "after": after,
            "created_at": datetime.now(timezone.utc),
        })
        return True

    except Exception:
        return False


# ==================================================
# 1. CREATE PRODUCT
# ==================================================

@router.post(
    "/businesses/{business_id}",
    status_code=status.HTTP_201_CREATED,
)
def create_business_product(
    business_id: str,
    payload: ProductCreateRequest,
    database=Depends(get_database),
    current_user_id=Depends(get_current_user_id),
):
    business_object_id, _ = require_product_permission(
        database,
        business_id,
        current_user_id,
        "products:create",
    )

    try:
        product = create_product(
            database=database,
            business_id=business_object_id,
            created_by=current_user_id,
            data=payload.dict(),
        )

    except ValueError as error:
        raise HTTPException(
            status_code=409,
            detail=str(error),
        )

    audit_logged = write_product_audit_log(
        database,
        business_object_id,
        current_user_id,
        ObjectId(product["id"]),
        "product.created",
        after=product,
    )

    return {
        "message": "Product created successfully.",
        "product": product,
        "audit_logged": audit_logged,
    }


# ==================================================
# 2. LIST PRODUCTS
# ==================================================

@router.get("/businesses/{business_id}")
def get_business_products(
    business_id: str,
    search: str | None = Query(default=None, max_length=100),
    barcode: str | None = Query(default=None, max_length=100),
    category: str | None = Query(default=None, max_length=100),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=100),
    database=Depends(get_database),
    current_user_id=Depends(get_current_user_id),
):
    business_object_id, _ = require_product_permission(
        database,
        business_id,
        current_user_id,
        "products:view",
    )

    try:
        normalized_barcode = (
            normalize_barcode(barcode, allow_empty=False)
            if barcode is not None
            else None
        )
        return list_products(
            database=database,
            business_id=business_object_id,
            search=search,
            category=category,
            page=page,
            page_size=page_size,
            barcode=normalized_barcode,
        )
    except ValueError as error:
        raise HTTPException(
            status_code=422,
            detail=str(error),
        )


# ==================================================
# 3. UPDATE PRODUCT
# ==================================================

@router.patch(
    "/businesses/{business_id}/{product_id}"
)
def update_business_product(
    business_id: str,
    product_id: str,
    payload: ProductUpdateRequest,
    database=Depends(get_database),
    current_user_id=Depends(get_current_user_id),
):
    business_object_id, _ = require_product_permission(
        database,
        business_id,
        current_user_id,
        "products:update",
    )

    if not ObjectId.is_valid(product_id):
        raise HTTPException(
            status_code=400,
            detail="Invalid product ID.",
        )

    product_object_id = ObjectId(product_id)

    before = database.products.find_one({
        "_id": product_object_id,
        "business_id": business_object_id,
        "is_active": True,
    })

    if not before:
        raise HTTPException(
            status_code=404,
            detail="Active product not found.",
        )

    try:
        product = update_product(
            database=database,
            business_id=business_object_id,
            product_id=product_object_id,
            updated_by=current_user_id,
            data=payload.dict(exclude_unset=True),
        )

    except ValueError as error:
        raise HTTPException(
            status_code=409,
            detail=str(error),
        )

    except LookupError as error:
        raise HTTPException(
            status_code=404,
            detail=str(error),
        )

    audit_logged = write_product_audit_log(
        database,
        business_object_id,
        current_user_id,
        product_object_id,
        "product.updated",
        before={
            key: value
            for key, value in before.items()
            if key != "_id"
        },
        after=product,
    )

    return {
        "message": "Product updated successfully.",
        "product": product,
        "audit_logged": audit_logged,
    }


# ==================================================
# 4. SOFT DELETE PRODUCT
# ==================================================

@router.delete(
    "/businesses/{business_id}/{product_id}"
)
def delete_business_product(
    business_id: str,
    product_id: str,
    database=Depends(get_database),
    current_user_id=Depends(get_current_user_id),
):
    business_object_id, _ = require_product_permission(
        database,
        business_id,
        current_user_id,
        "products:delete",
    )

    if not ObjectId.is_valid(product_id):
        raise HTTPException(
            status_code=400,
            detail="Invalid product ID.",
        )

    product_object_id = ObjectId(product_id)

    before = database.products.find_one({
        "_id": product_object_id,
        "business_id": business_object_id,
        "is_active": True,
    })

    if not before:
        raise HTTPException(
            status_code=404,
            detail="Active product not found.",
        )

    result = soft_delete_product(
        database=database,
        business_id=business_object_id,
        product_id=product_object_id,
        deleted_by=current_user_id,
    )

    audit_logged = write_product_audit_log(
        database,
        business_object_id,
        current_user_id,
        product_object_id,
        "product.soft_deleted",
        before={
            key: value
            for key, value in before.items()
            if key != "_id"
        },
        after={
            "is_active": False,
        },
    )

    return {
        **result,
        "audit_logged": audit_logged,
    }
