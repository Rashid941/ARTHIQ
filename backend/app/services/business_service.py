from datetime import datetime, timezone

from bson import ObjectId

from app.core.database import get_database


def _serialize_business(business, role):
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
        "role": role,
        "is_active": business["is_active"],
    }


def get_user_businesses(user_id: ObjectId):
    db = get_database()
    memberships = db.business_memberships.find({
        "user_id": user_id,
        "is_active": True,
    })
    results = []
    for membership in memberships:
        business = db.businesses.find_one({
            "_id": membership["business_id"],
            "is_active": True,
        })
        if business:
            results.append(_serialize_business(business, membership["role"]))
    return results


def get_authorized_business(business_id: ObjectId, user_id: ObjectId):
    db = get_database()
    membership = db.business_memberships.find_one({
        "business_id": business_id,
        "user_id": user_id,
        "is_active": True,
    })
    if not membership:
        return None, None
    business = db.businesses.find_one({
        "_id": business_id,
        "is_active": True,
    })
    return business, membership


def update_business(business_id: ObjectId, user_id: ObjectId, update_data: dict):
    db = get_database()
    business, membership = get_authorized_business(business_id, user_id)
    if not business:
        return None, "not_found"
    if membership["role"] != "owner":
        return None, "forbidden"
    if not update_data:
        return None, "empty_update"

    update_data["updated_at"] = datetime.now(timezone.utc)
    db.businesses.update_one({"_id": business_id}, {"$set": update_data})
    updated_business = db.businesses.find_one({"_id": business_id})
    if not updated_business:
        return None, "not_found"
    return _serialize_business(updated_business, membership["role"]), None
