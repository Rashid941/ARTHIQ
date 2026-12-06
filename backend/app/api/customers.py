from bson import ObjectId
from fastapi import APIRouter, Depends, HTTPException, Query, status

from app.api.auth import get_current_user_id
from app.core.config import settings
from app.core.database import get_database
from app.core.permissions import require_permission
from app.schemas.customer import CustomerCreateRequest, CustomerListResponse, CustomerResponse
from app.services.customer_service import create_customer, get_customers


router = APIRouter(prefix="/customers", tags=["Customers"])


def require_customer_permission(database, business_id, user_id, permission):
    if not ObjectId.is_valid(str(business_id)):
        raise HTTPException(status_code=400, detail="Invalid business ID.")
    business_object_id = ObjectId(str(business_id))
    business = database.businesses.find_one({"_id": business_object_id, "is_active": True})
    if not business:
        raise HTTPException(status_code=404, detail="Business not found or inactive.")
    user = database.users.find_one({"_id": user_id, "is_active": True})
    if not user:
        raise HTTPException(status_code=401, detail="Active user account required.")
    membership = database.business_memberships.find_one({
        "business_id": business_object_id,
        "user_id": user_id,
        "$or": [{"status": "active"}, {"status": {"$exists": False}, "is_active": True}],
    })
    if not membership:
        raise HTTPException(status_code=403, detail="You do not have access to this business.")
    require_permission(membership.get("role", ""), permission, membership.get("permissions", []))
    return business_object_id


@router.get("/businesses/{business_id}", response_model=CustomerListResponse)
def list_business_customers(
    business_id: str,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=100),
    search: str | None = Query(default=None, max_length=100),
    data_mode: str = Query(default="business", pattern="^(business|development)$"),
    database=Depends(get_database),
    current_user_id=Depends(get_current_user_id),
):
    business_object_id = require_customer_permission(database, business_id, current_user_id, "sales:view")
    if data_mode == "development" and not settings.DEBUG:
        raise HTTPException(status_code=403, detail="Development data is unavailable in this environment.")
    try:
        return get_customers(database, business_object_id, page=page, page_size=page_size, search=search, test_data_only=data_mode == "development")
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error))


@router.post("/businesses/{business_id}", response_model=CustomerResponse, status_code=status.HTTP_201_CREATED)
def create_business_customer(
    business_id: str,
    payload: CustomerCreateRequest,
    database=Depends(get_database),
    current_user_id=Depends(get_current_user_id),
):
    business_object_id = require_customer_permission(database, business_id, current_user_id, "sales:create")
    try:
        return create_customer(database, business_object_id, current_user_id, payload, test_data_enabled=settings.DEBUG)
    except ValueError as error:
        raise HTTPException(status_code=400, detail=str(error))
