from datetime import datetime, timezone

from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError


def utc_now():
    return datetime.now(timezone.utc)


# ==================================================
# SERIALIZATION
# ==================================================

def serialize_balance(balance):
    if not balance:
        return None

    return {
        "id": str(balance["_id"]),
        "business_id": str(balance["business_id"]),
        "product_id": str(balance["product_id"]),
        "product_name": balance["product_name"],
        "quantity": float(balance.get("quantity", 0)),
        "minimum_stock": float(balance.get("minimum_stock", 0)),
        "updated_at": balance["updated_at"],
    }


def serialize_movement(movement):
    if not movement:
        return None

    return {
        "id": str(movement["_id"]),
        "business_id": str(movement["business_id"]),
        "product_id": str(movement["product_id"]),
        "movement_type": movement["movement_type"],
        "quantity": float(movement["quantity"]),
        "quantity_before": float(movement["quantity_before"]),
        "quantity_after": float(movement["quantity_after"]),
        "notes": movement.get("notes"),
        "created_by": str(movement["created_by"]),
        "created_at": movement["created_at"],
    }


# ==================================================
# PRODUCT VALIDATION
# ==================================================

def get_active_product(
    database,
    business_id,
    product_id,
    session,
):
    product = database.products.find_one(
        {
            "_id": product_id,
            "business_id": business_id,
            "is_active": True,
        },
        session=session,
    )

    if not product:
        raise LookupError("Active product not found.")

    return product


# ==================================================
# MOVEMENT DOCUMENT
# ==================================================

def create_movement_document(
    business_id,
    product_id,
    movement_type,
    quantity,
    quantity_before,
    quantity_after,
    created_by,
    notes=None,
):
    return {
        "business_id": business_id,
        "product_id": product_id,
        "movement_type": movement_type,
        "quantity": float(quantity),
        "quantity_before": float(quantity_before),
        "quantity_after": float(quantity_after),
        "notes": notes,
        "created_by": created_by,
        "created_at": utc_now(),
    }


# ==================================================
# OPENING STOCK
# ==================================================

def add_opening_stock(
    database,
    business_id,
    product_id,
    created_by,
    quantity,
    notes=None,
):
    if quantity <= 0:
        raise ValueError("Opening stock quantity must be greater than zero.")

    try:
        with database.client.start_session() as session:
            with session.start_transaction():

                product = get_active_product(
                    database,
                    business_id,
                    product_id,
                    session,
                )

                existing_balance = database.inventory_balances.find_one(
                    {
                        "business_id": business_id,
                        "product_id": product_id,
                    },
                    session=session,
                )

                if existing_balance:
                    raise ValueError(
                        "Opening stock has already been recorded for this product."
                    )

                now = utc_now()

                balance_document = {
                    "business_id": business_id,
                    "product_id": product_id,
                    "product_name": product["name"],
                    "quantity": float(quantity),
                    "minimum_stock": 0.0,
                    "created_at": now,
                    "updated_at": now,
                }

                database.inventory_balances.insert_one(
                    balance_document,
                    session=session,
                )

                movement_document = create_movement_document(
                    business_id=business_id,
                    product_id=product_id,
                    movement_type="opening",
                    quantity=quantity,
                    quantity_before=0,
                    quantity_after=quantity,
                    created_by=created_by,
                    notes=notes,
                )

                database.inventory_movements.insert_one(
                    movement_document,
                    session=session,
                )

                saved_balance = database.inventory_balances.find_one(
                    {
                        "business_id": business_id,
                        "product_id": product_id,
                    },
                    session=session,
                )

                return serialize_balance(saved_balance)

    except DuplicateKeyError as error:
        raise ValueError(
            "Opening stock has already been recorded for this product."
        ) from error


# ==================================================
# COMMON STOCK MOVEMENT
# ==================================================

def apply_stock_movement(
    database,
    business_id,
    product_id,
    created_by,
    quantity,
    movement_type,
    notes=None,
):
    if quantity <= 0:
        raise ValueError("Quantity must be greater than zero.")

    if movement_type not in {"stock_in", "stock_out"}:
        raise ValueError("Invalid stock movement type.")

    with database.client.start_session() as session:
        with session.start_transaction():

            get_active_product(
                database,
                business_id,
                product_id,
                session,
            )

            balance = database.inventory_balances.find_one(
                {
                    "business_id": business_id,
                    "product_id": product_id,
                },
                session=session,
            )

            if not balance:
                raise LookupError(
                    "Opening stock must be recorded before stock movements."
                )

            quantity_before = float(balance["quantity"])

            if movement_type == "stock_in":
                update_filter = {
                    "business_id": business_id,
                    "product_id": product_id,
                }

                quantity_change = float(quantity)

            else:
                update_filter = {
                    "business_id": business_id,
                    "product_id": product_id,
                    "quantity": {"$gte": float(quantity)},
                }

                quantity_change = -float(quantity)

            now = utc_now()

            updated_balance = database.inventory_balances.find_one_and_update(
                update_filter,
                {
                    "$inc": {"quantity": quantity_change},
                    "$set": {
                        "product_name": balance["product_name"],
                        "updated_at": now,
                    },
                },
                return_document=ReturnDocument.AFTER,
                session=session,
            )

            if not updated_balance:
                raise ValueError("Insufficient stock for this operation.")

            quantity_after = float(updated_balance["quantity"])

            movement_document = create_movement_document(
                business_id=business_id,
                product_id=product_id,
                movement_type=movement_type,
                quantity=quantity,
                quantity_before=quantity_before,
                quantity_after=quantity_after,
                created_by=created_by,
                notes=notes,
            )

            database.inventory_movements.insert_one(
                movement_document,
                session=session,
            )

            return serialize_balance(updated_balance)


# ==================================================
# STOCK IN
# ==================================================

def add_stock(
    database,
    business_id,
    product_id,
    created_by,
    quantity,
    notes=None,
):
    return apply_stock_movement(
        database=database,
        business_id=business_id,
        product_id=product_id,
        created_by=created_by,
        quantity=quantity,
        movement_type="stock_in",
        notes=notes,
    )


# ==================================================
# STOCK OUT
# ==================================================

def remove_stock(
    database,
    business_id,
    product_id,
    created_by,
    quantity,
    notes=None,
):
    return apply_stock_movement(
        database=database,
        business_id=business_id,
        product_id=product_id,
        created_by=created_by,
        quantity=quantity,
        movement_type="stock_out",
        notes=notes,
    )


# ==================================================
# STOCK ADJUSTMENT
# ==================================================

def adjust_stock(
    database,
    business_id,
    product_id,
    created_by,
    quantity,
    adjustment_type,
    reason,
):
    if quantity <= 0:
        raise ValueError("Adjustment quantity must be greater than zero.")

    if adjustment_type not in {"increase", "decrease"}:
        raise ValueError("Invalid adjustment type.")

    reason = reason.strip()

    if len(reason) < 3:
        raise ValueError("Adjustment reason must contain at least 3 characters.")

    movement_type = (
        "adjustment_in"
        if adjustment_type == "increase"
        else "adjustment_out"
    )

    with database.client.start_session() as session:
        with session.start_transaction():

            get_active_product(
                database,
                business_id,
                product_id,
                session,
            )

            balance = database.inventory_balances.find_one(
                {
                    "business_id": business_id,
                    "product_id": product_id,
                },
                session=session,
            )

            if not balance:
                raise LookupError("Opening stock has not been recorded.")

            quantity_before = float(balance["quantity"])

            if adjustment_type == "increase":
                quantity_change = float(quantity)
                update_filter = {
                    "business_id": business_id,
                    "product_id": product_id,
                }
            else:
                quantity_change = -float(quantity)
                update_filter = {
                    "business_id": business_id,
                    "product_id": product_id,
                    "quantity": {"$gte": float(quantity)},
                }

            updated_balance = database.inventory_balances.find_one_and_update(
                update_filter,
                {
                    "$inc": {"quantity": quantity_change},
                    "$set": {"updated_at": utc_now()},
                },
                return_document=ReturnDocument.AFTER,
                session=session,
            )

            if not updated_balance:
                raise ValueError("Insufficient stock for this adjustment.")

            quantity_after = float(updated_balance["quantity"])

            movement_document = create_movement_document(
                business_id=business_id,
                product_id=product_id,
                movement_type=movement_type,
                quantity=quantity,
                quantity_before=quantity_before,
                quantity_after=quantity_after,
                created_by=created_by,
                notes=reason,
            )

            database.inventory_movements.insert_one(
                movement_document,
                session=session,
            )

            return serialize_balance(updated_balance)


# ==================================================
# UPDATE MINIMUM STOCK LEVEL
# ==================================================

def update_minimum_stock(
    database,
    business_id,
    product_id,
    minimum_stock,
):
    if minimum_stock < 0:
        raise ValueError("Minimum stock cannot be negative.")

    with database.client.start_session() as session:
        with session.start_transaction():

            get_active_product(
                database,
                business_id,
                product_id,
                session,
            )

            balance = database.inventory_balances.find_one_and_update(
                {
                    "business_id": business_id,
                    "product_id": product_id,
                },
                {
                    "$set": {
                        "minimum_stock": float(minimum_stock),
                        "updated_at": utc_now(),
                    }
                },
                return_document=ReturnDocument.AFTER,
                session=session,
            )

            if not balance:
                raise LookupError(
                    "Opening stock must be recorded before setting minimum stock."
                )

            return serialize_balance(balance)


# ==================================================
# LOW STOCK SUMMARY
# ==================================================

def get_low_stock_products(
    database,
    business_id,
    page=1,
    page_size=20,
):
    query = {
        "business_id": business_id,
        "minimum_stock": {"$gt": 0},
        "$expr": {
            "$lte": ["$quantity", "$minimum_stock"]
        },
    }

    total = database.inventory_balances.count_documents(query)

    skip = (page - 1) * page_size

    cursor = (
        database.inventory_balances.find(query)
        .sort("quantity", 1)
        .skip(skip)
        .limit(page_size)
    )

    products = [
        {
            **serialize_balance(balance),
            "stock_status": (
                "out_of_stock"
                if balance.get("quantity", 0) == 0
                else "low_stock"
            ),
        }
        for balance in cursor
    ]

    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": (total + page_size - 1) // page_size,
        "products": products,
    }


# ==================================================
# ADVANCED INVENTORY MOVEMENT HISTORY
# ==================================================

def get_inventory_movements(
    database,
    business_id,
    product_id=None,
    movement_type=None,
    start_date=None,
    end_date=None,
    search=None,
    page=1,
    page_size=20,
):
    """
    Retrieve business-scoped inventory movement history
    with optional product, type, date and text filters.
    """

    query = {
        "business_id": business_id
    }

    # Product ID filter
    if product_id is not None:
        query["product_id"] = product_id

    # Movement type filter
    if movement_type is not None:
        query["movement_type"] = movement_type

    # Date range filter
    date_filter = {}

    if start_date is not None:
        date_filter["$gte"] = start_date

    if end_date is not None:
        date_filter["$lte"] = end_date

    if date_filter:
        query["created_at"] = date_filter

    # Search product name, SKU or movement notes
    if search:
        import re

        safe_search = re.escape(search.strip())
        search_regex = {
            "$regex": safe_search,
            "$options": "i",
        }

        matching_products = database.products.find(
            {
                "business_id": business_id,
                "is_active": True,
                "$or": [
                    {"name": search_regex},
                    {"sku": search_regex},
                ],
            },
            {"_id": 1},
        )

        matching_product_ids = [
            product["_id"] for product in matching_products
        ]

        query["$or"] = [
            {"product_id": {"$in": matching_product_ids}},
            {"notes": search_regex},
        ]

    total = database.inventory_movements.count_documents(query)

    movements = list(
        database.inventory_movements.find(query)
        .sort("created_at", -1)
        .skip((page - 1) * page_size)
        .limit(page_size)
    )

    # Fetch product names for returned movements
    product_ids = list({
        movement["product_id"] for movement in movements
    })

    products = database.products.find(
        {
            "_id": {"$in": product_ids},
            "business_id": business_id,
        },
        {
            "_id": 1,
            "name": 1,
            "sku": 1,
        },
    )

    product_lookup = {
        product["_id"]: product
        for product in products
    }

    serialized_movements = []

    for movement in movements:
        product = product_lookup.get(movement["product_id"], {})

        serialized_movements.append({
            "id": str(movement["_id"]),
            "business_id": str(movement["business_id"]),
            "product_id": str(movement["product_id"]),
            "product_name": product.get("name", "Unknown Product"),
            "sku": product.get("sku"),
            "movement_type": movement["movement_type"],
            "quantity": float(movement["quantity"]),
            "quantity_before": float(movement["quantity_before"]),
            "quantity_after": float(movement["quantity_after"]),
            "notes": movement.get("notes"),
            "created_by": str(movement["created_by"]),
            "created_at": movement["created_at"],
        })

    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": (total + page_size - 1) // page_size,
        "movements": serialized_movements,
    }


# ==================================================
# PRODUCT-WISE MOVEMENT SUMMARY
# ==================================================

def get_product_movement_summary(
    database,
    business_id,
    product_id=None,
    start_date=None,
    end_date=None,
):
    """
    Aggregate inventory movements product-wise.

    All quantities are movement quantities, not
    independently measured current stock balances.
    """

    match_query = {
        "business_id": business_id
    }

    if product_id is not None:
        match_query["product_id"] = product_id

    date_filter = {}

    if start_date is not None:
        date_filter["$gte"] = start_date

    if end_date is not None:
        date_filter["$lte"] = end_date

    if date_filter:
        match_query["created_at"] = date_filter

    pipeline = [
        {
            "$match": match_query
        },
        {
            "$group": {
                "_id": "$product_id",

                "total_movements": {
                    "$sum": 1
                },

                "total_quantity_in": {
                    "$sum": {
                        "$cond": [
                            {
                                "$in": [
                                    "$movement_type",
                                    ["opening", "stock_in", "adjustment_in"]
                                ]
                            },
                            "$quantity",
                            0
                        ]
                    }
                },

                "total_quantity_out": {
                    "$sum": {
                        "$cond": [
                            {
                                "$in": [
                                    "$movement_type",
                                    ["stock_out", "adjustment_out"]
                                ]
                            },
                            "$quantity",
                            0
                        ]
                    }
                },

                "opening_quantity": {
                    "$sum": {
                        "$cond": [
                            {"$eq": ["$movement_type", "opening"]},
                            "$quantity",
                            0
                        ]
                    }
                },

                "stock_in_quantity": {
                    "$sum": {
                        "$cond": [
                            {"$eq": ["$movement_type", "stock_in"]},
                            "$quantity",
                            0
                        ]
                    }
                },

                "stock_out_quantity": {
                    "$sum": {
                        "$cond": [
                            {"$eq": ["$movement_type", "stock_out"]},
                            "$quantity",
                            0
                        ]
                    }
                },

                "adjustment_in_quantity": {
                    "$sum": {
                        "$cond": [
                            {"$eq": ["$movement_type", "adjustment_in"]},
                            "$quantity",
                            0
                        ]
                    }
                },

                "adjustment_out_quantity": {
                    "$sum": {
                        "$cond": [
                            {"$eq": ["$movement_type", "adjustment_out"]},
                            "$quantity",
                            0
                        ]
                    }
                },

                "latest_movement": {
                    "$max": "$created_at"
                },
            }
        },
        {
            "$sort": {
                "latest_movement": -1
            }
        },
    ]

    results = list(
        database.inventory_movements.aggregate(pipeline)
    )

    product_ids = [
        item["_id"] for item in results
    ]

    products = database.products.find(
        {
            "_id": {"$in": product_ids},
            "business_id": business_id,
        },
        {
            "_id": 1,
            "name": 1,
            "sku": 1,
        },
    )

    product_lookup = {
        product["_id"]: product
        for product in products
    }

    summary = []

    for item in results:
        product = product_lookup.get(item["_id"], {})

        quantity_in = float(item["total_quantity_in"])
        quantity_out = float(item["total_quantity_out"])

        summary.append({
            "product_id": str(item["_id"]),
            "product_name": product.get("name", "Unknown Product"),
            "sku": product.get("sku"),

            "total_movements": item["total_movements"],

            "total_quantity_in": quantity_in,
            "total_quantity_out": quantity_out,

            "net_movement": quantity_in - quantity_out,

            "opening_quantity": float(item["opening_quantity"]),
            "stock_in_quantity": float(item["stock_in_quantity"]),
            "stock_out_quantity": float(item["stock_out_quantity"]),

            "adjustment_in_quantity": float(
                item["adjustment_in_quantity"]
            ),

            "adjustment_out_quantity": float(
                item["adjustment_out_quantity"]
            ),

            "latest_movement": item["latest_movement"],
        })

    return {
        "total_products": len(summary),
        "summary": summary,
    }
