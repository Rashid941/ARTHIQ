import math
from datetime import datetime, timezone

from bson import ObjectId


def serialize_customer(customer):
    return {
        "id": str(customer["_id"]),
        "business_id": str(customer["business_id"]),
        "name": customer["name"],
        "phone": customer.get("phone"),
        "address": customer.get("address"),
        "gstin": customer.get("gstin"),
        "notes": customer.get("notes"),
        "is_test_data": customer.get("is_test_data") is True,
        "test_run_id": customer.get("test_run_id"),
        "test_data_source": customer.get("test_data_source"),
        "synthetic_data_note": customer.get("synthetic_data_note"),
        "is_active": customer.get("is_active", True),
    }


def create_customer(database, business_id, created_by, data, *, test_data_enabled=False):
    if not isinstance(business_id, ObjectId) or not isinstance(created_by, ObjectId):
        raise ValueError("Invalid business or user ID.")
    if data.is_test_data and not test_data_enabled:
        raise ValueError("Synthetic customer records are only allowed in development mode.")

    now = datetime.now(timezone.utc)
    record = {
        "_id": ObjectId(),
        "business_id": business_id,
        "name": data.name,
        "phone": data.phone,
        "address": data.address,
        "gstin": data.gstin,
        "notes": data.notes,
        "is_active": True,
        "created_by": created_by,
        "created_at": now,
        "updated_at": now,
        "is_test_data": data.is_test_data,
    }
    if data.is_test_data:
        record.update({
            "test_run_id": data.test_run_id,
            "test_data_source": data.test_data_source,
            "synthetic_data_note": data.synthetic_data_note,
        })
    database.customers.insert_one(record)
    return serialize_customer(record)


def get_customers(database, business_id, *, page=1, page_size=50, search=None, test_data_only=False):
    if not isinstance(business_id, ObjectId):
        raise ValueError("Invalid business ID.")
    if page < 1 or page_size < 1 or page_size > 100:
        raise ValueError("Invalid customer pagination.")
    query = {"business_id": business_id, "is_active": True}
    query["is_test_data"] = True if test_data_only else {"$ne": True}
    if search and search.strip():
        query["$or"] = [
            {"name": {"$regex": search.strip(), "$options": "i"}},
            {"phone": {"$regex": search.strip(), "$options": "i"}},
        ]
    total = database.customers.count_documents(query)
    customers = database.customers.find(query).sort("name", 1).skip((page - 1) * page_size).limit(page_size)
    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": math.ceil(total / page_size) if total else 0,
        "customers": [serialize_customer(row) for row in customers],
    }
