
import re
from datetime import datetime, timezone

from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError


def utc_now():
    return datetime.now(timezone.utc)


def serialize_product(product):
    if not product:
        return None

    return {
        "id": str(product["_id"]),
        "business_id": str(product["business_id"]),
        "name": product["name"],
        "sku": product.get("sku"),
        "barcode": product.get("barcode"),
        "category": product.get("category"),
        "description": product.get("description"),
        "unit": product.get("unit", "pcs"),
        "purchase_price": product.get("purchase_price"),
        "selling_price": product["selling_price"],
        "tax_rate": product.get("tax_rate", 0),
        "is_active": product.get("is_active", True),
        "created_at": product["created_at"],
        "updated_at": product["updated_at"],
    }


def normalize_barcode(value, *, allow_empty=True):
    if value is None:
        return None
    if not isinstance(value, str):
        raise ValueError("Barcode must be text.")

    normalized = value.strip()
    if not normalized:
        if allow_empty:
            return None
        raise ValueError("Barcode cannot be empty.")
    if len(normalized) > 100:
        raise ValueError("Barcode must be 100 characters or fewer.")
    if any(ord(character) < 32 or ord(character) == 127 for character in normalized):
        raise ValueError("Barcode cannot contain control characters.")
    return normalized


# ==================================================
# NORMALIZATION
# ==================================================

def normalize_product_data(data):
    normalized = dict(data)

    if "name" in normalized and normalized["name"] is not None:
        normalized["name"] = normalized["name"].strip()

        if not normalized["name"]:
            raise ValueError("Product name cannot be empty.")

    # SKU: trim spaces and convert to uppercase.
    if "sku" in normalized:
        value = normalized["sku"]

        if value is not None:
            value = value.strip().upper()

        normalized["sku"] = value or None

    if "barcode" in normalized:
        normalized["barcode"] = normalize_barcode(normalized["barcode"])

    for field in ("category", "description", "unit"):
        if field in normalized and normalized[field] is not None:
            normalized[field] = normalized[field].strip()

    return normalized


# ==================================================
# DUPLICATE IDENTIFIER HANDLING
# ==================================================

def check_duplicate_identifiers(
    database,
    business_id,
    data,
    exclude_product_id=None,
):
    """
    Friendly pre-check for duplicate active SKUs and barcodes.

    MongoDB unique indexes remain the final protection
    against simultaneous requests.
    """

    for field in ("sku", "barcode"):
        value = data.get(field)

        if not value:
            continue

        query = {
            "business_id": business_id,
            field: value,
            "is_active": True,
        }

        if exclude_product_id:
            query["_id"] = {"$ne": exclude_product_id}

        if database.products.find_one(query):
            raise ValueError(
                f"An active product with this {field.upper()} "
                "already exists."
            )


def handle_duplicate_key_error(error):
    """
    Convert SKU/barcode unique-index violations into
    user-friendly validation errors.
    """

    details = getattr(error, "details", None) or {}
    key_pattern = details.get("keyPattern") or {}

    if "sku" in key_pattern:
        raise ValueError(
            "An active product with this SKU already exists."
        ) from error

    if "barcode" in key_pattern:
        raise ValueError(
            "An active product with this barcode already exists."
        ) from error

    # Do not hide unrelated database uniqueness errors.
    raise error


# ==================================================
# CREATE PRODUCT
# ==================================================

def create_product(
    database,
    business_id,
    created_by,
    data,
):
    data = normalize_product_data(data)

    check_duplicate_identifiers(
        database,
        business_id,
        data,
    )

    now = utc_now()

    product_document = {
        **data,
        "business_id": business_id,
        "created_by": created_by,
        "created_at": now,
        "updated_at": now,
        "is_active": True,
    }

    try:
        result = database.products.insert_one(product_document)

    except DuplicateKeyError as error:
        handle_duplicate_key_error(error)

    product = database.products.find_one({
        "_id": result.inserted_id,
        "business_id": business_id,
    })

    return serialize_product(product)


# ==================================================
# LIST PRODUCTS
# ==================================================

def list_products(
    database,
    business_id,
    search=None,
    category=None,
    page=1,
    page_size=20,
    barcode=None,
):
    query = {
        "business_id": business_id,
        "is_active": True,
    }

    if search:
        safe_search = re.escape(search.strip())

        query["$or"] = [
            {"name": {"$regex": safe_search, "$options": "i"}},
            {"sku": {"$regex": safe_search, "$options": "i"}},
            {"barcode": {"$regex": safe_search, "$options": "i"}},
        ]

    if barcode is not None:
        query["barcode"] = normalize_barcode(barcode, allow_empty=False)

    if category:
        query["category"] = category.strip()

    total = database.products.count_documents(query)

    skip = (page - 1) * page_size

    cursor = (
        database.products.find(query)
        .sort("created_at", -1)
        .skip(skip)
        .limit(page_size)
    )

    products = [
        serialize_product(product)
        for product in cursor
    ]

    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": (total + page_size - 1) // page_size,
        "products": products,
    }


# ==================================================
# UPDATE PRODUCT
# ==================================================

def update_product(
    database,
    business_id,
    product_id,
    updated_by,
    data,
):
    data = normalize_product_data(data)

    if not data:
        raise ValueError("At least one field must be provided.")

    product = database.products.find_one({
        "_id": product_id,
        "business_id": business_id,
        "is_active": True,
    })

    if not product:
        raise LookupError("Active product not found.")

    check_duplicate_identifiers(
        database,
        business_id,
        data,
        exclude_product_id=product_id,
    )

    data["updated_at"] = utc_now()
    data["updated_by"] = updated_by

    try:
        updated_product = database.products.find_one_and_update(
            {
                "_id": product_id,
                "business_id": business_id,
                "is_active": True,
            },
            {"$set": data},
            return_document=ReturnDocument.AFTER,
        )

    except DuplicateKeyError as error:
        handle_duplicate_key_error(error)

    if not updated_product:
        raise LookupError("Active product not found.")

    return serialize_product(updated_product)


# ==================================================
# SOFT DELETE PRODUCT
# ==================================================

def soft_delete_product(
    database,
    business_id,
    product_id,
    deleted_by,
):
    now = utc_now()

    result = database.products.update_one(
        {
            "_id": product_id,
            "business_id": business_id,
            "is_active": True,
        },
        {
            "$set": {
                "is_active": False,
                "deleted_at": now,
                "deleted_by": deleted_by,
                "updated_at": now,
            }
        },
    )

    if result.matched_count != 1:
        raise LookupError("Active product not found.")

    return {
        "message": "Product moved to recycle bin successfully.",
        "product_id": str(product_id),
    }
