import re
import math
import hashlib
import json
from datetime import datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation

from bson import ObjectId
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

from app.core.config import settings
from app.services.money_utils import money
from app.services.invoice_service import generate_invoice_number
from app.services.payment_service import calculate_payment_method_breakdown, insert_initial_payment_record
from app.services.gst_service import (
    calculate_invoice_gst_components,
    calculate_return_component_reversal,
)

# ==================================================
# COMMON HELPERS
# ==================================================

def utc_now():
    return datetime.now(timezone.utc)


def to_float(value):
    return float(value)


TEST_DATA_PROVENANCE_FIELDS = (
    "is_test_data",
    "test_run_id",
    "test_data_source",
    "synthetic_data_note",
)


def test_data_provenance(record):
    """Carry development-data provenance onto related ledger records."""
    if not record or record.get("is_test_data") is not True:
        return {}
    return {
        field: record[field]
        for field in TEST_DATA_PROVENANCE_FIELDS
        if field in record
    }


def sale_return_fingerprint(data):
    payload = {
        "items": sorted(
            (
                str(item.product_id),
                format(Decimal(str(item.quantity)).normalize(), "f"),
            )
            for item in data.items
        ),
        "reason": " ".join(data.reason.split()),
    }
    serialized = json.dumps(payload, separators=(",", ":"), sort_keys=True)
    return hashlib.sha256(serialized.encode("utf-8")).hexdigest()


def serialize_sale_return_document(item):
    return {
        "id": str(item["_id"]),
        "business_id": str(item["business_id"]),
        "sale_id": str(item["sale_id"]),
        "invoice_number": item["invoice_number"],
        "items": item.get("items", []),
        "total_return_quantity": float(item.get("total_return_quantity", 0)),
        "refund_amount": float(item.get("refund_amount", 0)),
        "reason": item.get("reason", ""),
        "refund_status": item.get("refund_status", "not_applicable"),
        "refund_payment_method": item.get("refund_payment_method"),
        "refund_transaction_reference": item.get("refund_transaction_reference"),
        "refund_notes": item.get("refund_notes"),
        "refund_processed_by": str(item["refund_processed_by"]) if item.get("refund_processed_by") else None,
        "refund_processed_at": item.get("refund_processed_at"),
        "created_by": str(item["created_by"]),
        "created_at": item["created_at"],
        **test_data_provenance(item),
    }


def serialize_sale(sale):
    if not sale:
        return None

    return {
        "id": str(sale["_id"]),
        "business_id": str(sale["business_id"]),
        "invoice_number": sale["invoice_number"],
        "invoice_issued_at": sale.get("invoice_issued_at", sale.get("created_at")),
        "business_snapshot": sale.get("business_snapshot"),
        "customer_snapshot": sale.get("customer_snapshot"),
        "invoice_type": sale.get("invoice_type", "invoice"),
        "customer_id": (str(sale["customer_id"]) if sale.get("customer_id") else None),
        "customer_name": sale.get("customer_name"),
        "items": [
            {
                **item,
                "returned_quantity": float(item.get("returned_quantity", 0) or 0),
            }
            for item in sale["items"]
        ],
        "subtotal": to_float(sale["subtotal"]),
        "item_discount": to_float(sale["item_discount"]),
        "invoice_discount": to_float(sale["invoice_discount"]),
        "total_discount": to_float(sale["total_discount"]),
        "taxable_value": to_float(sale["taxable_value"]),
        "tax_amount": to_float(sale["tax_amount"]),
        "total_amount": to_float(sale["total_amount"]),
        "gst_supplier_state_code": sale.get("gst_supplier_state_code"),
        "place_of_supply_state_code": sale.get("place_of_supply_state_code"),
        "place_of_supply_basis": sale.get("place_of_supply_basis"),
        "place_of_supply_evidence": sale.get("place_of_supply_evidence"),
        "gst_supply_classification": sale.get("gst_supply_classification"),
        "gst_treatment": sale.get("gst_treatment", "unavailable"),
        "gst_breakdown_status": sale.get("gst_breakdown_status", "unavailable"),
        "gst_calculation_version": sale.get("gst_calculation_version"),
        "gst_component_totals": sale.get("gst_component_totals"),
        "is_test_data": sale.get("is_test_data"),
        "test_run_id": sale.get("test_run_id"),
        "test_data_source": sale.get("test_data_source"),
        "synthetic_data_note": sale.get("synthetic_data_note"),
        "gst_test_scenario": sale.get("gst_test_scenario"),
        "due_date": sale.get("due_date"),
        "amount_paid": to_float(sale["amount_paid"]),
        "balance_due": to_float(sale["balance_due"]),
        "total_returned_amount": to_float(sale.get("total_returned_amount", 0) or 0),
        "refund_due": to_float(sale.get("refund_due", 0) or 0),
        "return_count": int(sale.get("return_count", 0) or 0),
        "payment_method": sale["payment_method"],
        "payment_status": sale["payment_status"],
        "status": sale["status"],
        "notes": sale.get("notes"),
        "created_by": str(sale["created_by"]),
        "created_at": sale["created_at"],
        "updated_at": sale["updated_at"],
    }


# ==================================================
# GST-INCLUSIVE CALCULATION
# ==================================================


def calculate_sale_totals(items, invoice_discount):
    """
    Calculate GST-inclusive invoice totals.

    Product selling prices are GST-inclusive.
    Invoice discount is allocated proportionally.
    """

    subtotal = money(
        sum(
            (item["gross_amount"] for item in items),
            Decimal("0.00"),
        )
    )

    item_discount = money(
        sum(
            (item["discount_amount"] for item in items),
            Decimal("0.00"),
        )
    )

    invoice_discount = money(invoice_discount)

    if item_discount + invoice_discount > subtotal:
        raise ValueError("Total discount cannot exceed subtotal.")

    remaining_discount = invoice_discount
    eligible_value = subtotal - item_discount

    for index, item in enumerate(items):
        if index == len(items) - 1:
            allocated_discount = remaining_discount

        elif eligible_value > 0:
            allocated_discount = money(
                invoice_discount
                * (item["gross_amount"] - item["discount_amount"])
                / eligible_value
            )

            allocated_discount = min(
                allocated_discount,
                item["gross_amount"] - item["discount_amount"],
            )

        else:
            allocated_discount = Decimal("0.00")

        item["invoice_discount_allocated"] = allocated_discount
        remaining_discount -= allocated_discount

    taxable_value = Decimal("0.00")
    tax_amount = Decimal("0.00")

    for item in items:
        discounted_total = (
            item["gross_amount"]
            - item["discount_amount"]
            - item["invoice_discount_allocated"]
        )

        tax_rate = Decimal(str(item["tax_rate"]))

        if discounted_total < 0:
            raise ValueError("Invalid discounted item amount.")

        if tax_rate < 0 or tax_rate > 100:
            raise ValueError("Invalid product tax rate.")

        if tax_rate == 0:
            item_taxable = discounted_total
            item_tax = Decimal("0.00")

        else:
            divisor = Decimal("1.00") + tax_rate / Decimal("100.00")

            item_taxable = money(discounted_total / divisor)
            item_tax = money(discounted_total - item_taxable)

        item["taxable_value"] = item_taxable
        item["tax_amount"] = item_tax
        item["total_amount"] = discounted_total

        taxable_value += item_taxable
        tax_amount += item_tax

    taxable_value = money(taxable_value)
    tax_amount = money(tax_amount)

    total_amount = money(taxable_value + tax_amount)

    return {
        "subtotal": subtotal,
        "item_discount": item_discount,
        "invoice_discount": invoice_discount,
        "total_discount": money(item_discount + invoice_discount),
        "taxable_value": taxable_value,
        "tax_amount": tax_amount,
        "total_amount": total_amount,
    }


# ==================================================
# CREATE SALE
# ==================================================


def create_sale(
    database,
    business_id,
    created_by,
    data,
    created_at_override=None,
):
    if not isinstance(business_id, ObjectId):
        raise ValueError("Invalid business ID.")

    if not isinstance(created_by, ObjectId):
        raise ValueError("Invalid user ID.")

    sale_id = ObjectId()
    now = created_at_override or utc_now()
    if created_at_override is not None and not data.is_test_data:
        raise ValueError("Backdated invoice timestamps are allowed only for synthetic development records.")
    if now.tzinfo is None:
        raise ValueError("Synthetic invoice timestamp must include a timezone.")
    if data.is_test_data and not settings.DEBUG:
        raise ValueError("Synthetic invoice creation is disabled outside development mode.")

    try:
        with database.client.start_session() as session:
            with session.start_transaction():

                # Validate and fetch products
                calculated_items = []

                for requested_item in data.items:
                    product_id = ObjectId(requested_item.product_id)

                    product = database.products.find_one(
                        {
                            "_id": product_id,
                            "business_id": business_id,
                            "is_active": True,
                        },
                        session=session,
                    )

                    if not product:
                        raise LookupError(
                            f"Product not found: " f"{requested_item.product_id}"
                        )

                    quantity = Decimal(str(requested_item.quantity))

                    unit_price = money(product["selling_price"])

                    tax_rate = Decimal(str(product.get("tax_rate", 0)))

                    gross_amount = money(quantity * unit_price)

                    line_discount = money(requested_item.discount_amount)

                    if line_discount > gross_amount:
                        raise ValueError(
                            f"Discount exceeds item amount: " f"{product['name']}"
                        )

                    calculated_items.append(
                        {
                            "product_id": product_id,
                            "product_name": product["name"],
                            "sku": product.get("sku"),
                            "quantity": float(quantity),
                            "unit": product.get("unit", "pcs"),
                            "unit_price": float(unit_price),
                            "purchase_price": float(
                                money(product.get("purchase_price") or 0)
                            ),
                            "tax_rate": float(tax_rate),
                            "gross_amount": gross_amount,
                            "discount_amount": line_discount,
                            "invoice_discount_allocated": Decimal("0.00"),
                            "taxable_value": Decimal("0.00"),
                            "tax_amount": Decimal("0.00"),
                            "total_amount": Decimal("0.00"),
                        }
                    )

                # Calculate invoice totals
                totals = calculate_sale_totals(
                    calculated_items,
                    data.invoice_discount,
                )

                business = database.businesses.find_one(
                    {"_id": business_id},
                    {"business_name": 1, "business_type": 1, "gstin": 1,
                     "gst_supplier_state_code": 1, "gst_supplier_state_confirmed": 1,
                     "invoice_profile": 1},
                    session=session,
                )
                supplier_state_code = (
                    business.get("gst_supplier_state_code")
                    if business and business.get("gst_supplier_state_confirmed") is True
                    else None
                )
                if data.is_test_data and data.synthetic_supplier_state_code:
                    supplier_state_code = data.synthetic_supplier_state_code
                gst_details = calculate_invoice_gst_components(
                    calculated_items,
                    supplier_state_code=supplier_state_code,
                    place_of_supply_state_code=data.place_of_supply_state_code,
                    place_of_supply_basis=data.place_of_supply_basis,
                    supply_classification=data.gst_supply_classification,
                    place_of_supply_evidence=(
                        data.place_of_supply_evidence.model_dump(exclude_none=True)
                        if data.place_of_supply_evidence
                        else None
                    ),
                )

                total_amount = totals["total_amount"]
                amount_paid = money(data.amount_paid)

                if amount_paid > total_amount:
                    raise ValueError("Payment cannot exceed invoice total.")

                if data.payment_method == "credit" and amount_paid > 0:
                    raise ValueError("Credit invoices cannot record payment here.")

                balance_due = money(total_amount - amount_paid)

                if balance_due == 0:
                    payment_status = "paid"
                elif amount_paid > 0:
                    payment_status = "partially_paid"
                else:
                    payment_status = "unpaid"

                # Validate customer
                customer_id = ObjectId(data.customer_id) if data.customer_id else None

                customer_name = None
                customer_snapshot = None

                if customer_id:
                    customer = database.customers.find_one(
                        {
                            "_id": customer_id,
                            "business_id": business_id,
                            "is_active": True,
                        },
                        session=session,
                    )

                    if not customer:
                        raise LookupError("Customer not found.")

                    customer_name = customer.get("name")
                    customer_snapshot = {
                        "name": customer.get("name"),
                        "phone": customer.get("phone"),
                        "address": customer.get("address"),
                        "gstin": customer.get("gstin"),
                    }

                # Generate invoice number
                invoice_number = generate_invoice_number(
                    database=database,
                    business_id=business_id,
                    session=session,
                    prefix=(business or {}).get("invoice_profile", {}).get("invoice_prefix") or "INV",
                )

                # Deduct stock and record movements
                saved_items = []

                for item in calculated_items:
                    balance = database.inventory_balances.find_one(
                        {
                            "business_id": business_id,
                            "product_id": item["product_id"],
                        },
                        session=session,
                    )

                    if not balance:
                        raise LookupError(
                            f"Opening stock not recorded for "
                            f"{item['product_name']}."
                        )

                    quantity_before = float(balance["quantity"])
                    quantity_to_deduct = item["quantity"]

                    updated_balance = database.inventory_balances.find_one_and_update(
                        {
                            "business_id": business_id,
                            "product_id": item["product_id"],
                            "quantity": {"$gte": quantity_to_deduct},
                        },
                        {
                            "$inc": {
                                "quantity": -quantity_to_deduct,
                            },
                            "$set": {
                                "updated_at": now,
                            },
                        },
                        return_document=ReturnDocument.AFTER,
                        session=session,
                    )

                    if not updated_balance:
                        raise ValueError(
                            f"Insufficient stock for " f"{item['product_name']}."
                        )

                    quantity_after = float(updated_balance["quantity"])

                    movement_document = {
                        "business_id": business_id,
                        "product_id": item["product_id"],
                        "movement_type": "stock_out",
                        "quantity": quantity_to_deduct,
                        "quantity_before": quantity_before,
                        "quantity_after": quantity_after,
                        "notes": f"Sale invoice {invoice_number}",
                        "created_by": created_by,
                        "created_at": now,
                        "reference_type": "sale",
                        "reference_id": sale_id,
                    }
                    if data.is_test_data:
                        movement_document.update({
                            "is_test_data": True,
                            "test_run_id": data.test_run_id,
                            "test_data_source": data.test_data_source,
                            "synthetic_data_note": data.synthetic_data_note,
                        })
                    database.inventory_movements.insert_one(movement_document, session=session)

                    saved_items.append(
                        {
                            "product_id": str(item["product_id"]),
                            "product_name": item["product_name"],
                            "sku": item["sku"],
                            "quantity": item["quantity"],
                            "returned_quantity": 0.0,
                            "unit": item["unit"],
                            "unit_price": item["unit_price"],
                            "tax_rate": item["tax_rate"],
                            "gross_amount": float(item["gross_amount"]),
                            "discount_amount": float(item["discount_amount"]),
                            "taxable_value": float(item["taxable_value"]),
                            "tax_amount": float(item["tax_amount"]),
                            "total_amount": float(item["total_amount"]),
                            "purchase_price": item["purchase_price"],
                            "gst_components": item.get("gst_components"),
                            "gst_components_returned": item.get("gst_components_returned"),
                        }
                    )

                # Save invoice
                sale_document = {
                    "_id": sale_id,
                    "business_id": business_id,
                    "invoice_number": invoice_number,
                    "customer_id": customer_id,
                    "customer_name": customer_name,
                    "customer_snapshot": customer_snapshot,
                    "business_snapshot": {
                        "business_name": (business or {}).get("business_name"),
                        "business_type": (business or {}).get("business_type"),
                        "gstin": (business or {}).get("gstin"),
                        "gst_supplier_state_code": supplier_state_code,
                        **((business or {}).get("invoice_profile") or {}),
                    },
                    "invoice_type": "invoice",
                    "items": saved_items,
                    "subtotal": float(totals["subtotal"]),
                    "item_discount": float(totals["item_discount"]),
                    "invoice_discount": float(totals["invoice_discount"]),
                    "total_discount": float(totals["total_discount"]),
                    "taxable_value": float(totals["taxable_value"]),
                    "tax_amount": float(totals["tax_amount"]),
                    "total_amount": float(total_amount),
                    "gst_supplier_state_code": supplier_state_code,
                    "place_of_supply_state_code": data.place_of_supply_state_code,
                    "place_of_supply_basis": data.place_of_supply_basis,
                    "place_of_supply_evidence": (
                        data.place_of_supply_evidence.model_dump(exclude_none=True)
                        if data.place_of_supply_evidence
                        else None
                    ),
                    "gst_supply_classification": data.gst_supply_classification,
                    **gst_details,
                    "amount_paid": float(amount_paid),
                    "balance_due": float(balance_due),
                    "payment_method": data.payment_method,
                    "payment_status": payment_status,
                    "status": "completed",
                    "notes": data.notes,
                    "created_by": created_by,
                    "created_at": now,
                    "invoice_issued_at": now,
                    "updated_at": now,
                    "due_date": data.due_date.isoformat() if data.due_date else None,
                    "is_test_data": data.is_test_data,
                }
                if data.is_test_data:
                    sale_document.update({
                        "test_run_id": data.test_run_id,
                        "test_data_source": data.test_data_source,
                        "synthetic_data_note": data.synthetic_data_note,
                        "gst_test_scenario": "synthetic_facts_from_billing_context",
                    })

                database.sales.insert_one(
                    sale_document,
                    session=session,
                )
                insert_initial_payment_record(
                    database=database,
                    session=session,
                    sale=sale_document,
                    created_by=created_by,
                    now=now,
                )

                # Transactional audit log
                audit_record = {
                    "business_id": business_id,
                    "actor_user_id": created_by,
                    "entity_type": "sales",
                    "entity_id": sale_id,
                    "action": "sale_created",
                    "after": {
                        "invoice_number": invoice_number,
                        "total_amount": float(total_amount),
                        "payment_status": payment_status,
                        "item_count": len(saved_items),
                    },
                    "created_at": now,
                }
                if data.is_test_data:
                    audit_record.update({
                        "is_test_data": True,
                        "test_run_id": data.test_run_id,
                        "test_data_source": data.test_data_source,
                        "synthetic_data_note": data.synthetic_data_note,
                    })
                database.audit_logs.insert_one(audit_record, session=session)

                return serialize_sale(sale_document)

    except DuplicateKeyError as error:
        raise ValueError(
            "Invoice number conflict. Please retry the operation."
        ) from error


# ==================================================
# LIST SALES / INVOICES
# ==================================================


def get_sales(
    database,
    business_id,
    page=1,
    page_size=20,
    search=None,
    payment_status=None,
    status=None,
    start_at=None,
    end_at=None,
    test_data_only=False,
):
    if not isinstance(business_id, ObjectId):
        raise ValueError("Invalid business ID.")

    if page < 1:
        raise ValueError("Page must be greater than zero.")

    if page_size < 1 or page_size > 100:
        raise ValueError("Page size must be between 1 and 100.")

    query = {
        "business_id": business_id,
        "is_test_data": True if test_data_only else {"$ne": True},
    }

    if search and search.strip():
        search_pattern = re.escape(search.strip())

        query["$or"] = [
            {
                "invoice_number": {
                    "$regex": search_pattern,
                    "$options": "i",
                }
            },
            {
                "customer_name": {
                    "$regex": search_pattern,
                    "$options": "i",
                }
            },
        ]

    if payment_status:
        query["payment_status"] = payment_status

    if status:
        query["status"] = status

    date_filter = {}

    if start_at:
        date_filter["$gte"] = start_at

    if end_at:
        date_filter["$lt"] = end_at

    if date_filter:
        query["created_at"] = date_filter

    total = database.sales.count_documents(query)

    skip = (page - 1) * page_size

    sales_cursor = (
        database.sales.find(query)
        .sort(
            [
                ("created_at", -1),
                ("_id", -1),
            ]
        )
        .skip(skip)
        .limit(page_size)
    )

    sales = [serialize_sale(sale) for sale in sales_cursor]

    return {
        "total": total,
        "page": page,
        "page_size": page_size,
        "total_pages": (math.ceil(total / page_size) if total else 0),
        "sales": sales,
    }


# ==================================================
# SALES SUMMARY
# ==================================================


def get_sales_summary(
    database,
    business_id,
    start_at=None,
    end_at=None,
    test_data_only=False,
):
    """
    Return invoice-based sales summary for a business.

    Date boundaries are expected to be timezone-aware UTC datetimes.
    The API layer is responsible for converting India-local date
    boundaries to UTC before calling this function.
    """

    if not isinstance(business_id, ObjectId):
        raise ValueError("Invalid business ID.")

    match_query = {
        "business_id": business_id,
        "is_test_data": True if test_data_only else {"$ne": True},
    }

    date_filter = {}

    if start_at:
        date_filter["$gte"] = start_at

    if end_at:
        date_filter["$lt"] = end_at

    if date_filter:
        match_query["created_at"] = date_filter

    # --------------------------------------------------
    # 1. MAIN SALES SUMMARY
    # Existing invoice metrics and definitions preserved.
    # --------------------------------------------------

    pipeline = [
        {
            "$match": match_query,
        },
        {
            "$group": {
                "_id": None,
                "total_invoices": {
                    "$sum": {
                        "$cond": [
                            {"$eq": ["$status", "completed"]},
                            1,
                            0,
                        ]
                    }
                },
                "cancelled_invoices": {
                    "$sum": {
                        "$cond": [
                            {"$eq": ["$status", "cancelled"]},
                            1,
                            0,
                        ]
                    }
                },
                "synthetic_test_invoice_count": {
                    "$sum": {
                        "$cond": [
                            {
                                "$and": [
                                    {"$eq": ["$status", "completed"]},
                                    {"$eq": ["$is_test_data", True]},
                                ]
                            },
                            1,
                            0,
                        ]
                    }
                },
                "provenance_unverified_invoice_count": {
                    "$sum": {
                        "$cond": [
                            {
                                "$and": [
                                    {"$eq": ["$status", "completed"]},
                                    {"$ne": ["$is_test_data", True]},
                                ]
                            },
                            1,
                            0,
                        ]
                    }
                },
                "total_sales": {
                    "$sum": {
                        "$cond": [
                            {"$eq": ["$status", "completed"]},
                            "$total_amount",
                            0,
                        ]
                    }
                },
                "total_gst": {
                    "$sum": {
                        "$cond": [
                            {"$eq": ["$status", "completed"]},
                            "$tax_amount",
                            0,
                        ]
                    }
                },
                "gst_component_invoice_count": {
                    "$sum": {
                        "$cond": [
                            {
                                "$and": [
                                    {"$eq": ["$status", "completed"]},
                                    {"$eq": ["$gst_breakdown_status", "complete"]},
                                ]
                            },
                            1,
                            0,
                        ]
                    }
                },
                "gst_cgst_total": {
                    "$sum": {
                        "$cond": [
                            {
                                "$and": [
                                    {"$eq": ["$status", "completed"]},
                                    {"$eq": ["$gst_breakdown_status", "complete"]},
                                ]
                            },
                            {"$ifNull": ["$gst_component_totals.cgst_amount", 0]},
                            0,
                        ]
                    }
                },
                "gst_sgst_total": {
                    "$sum": {
                        "$cond": [
                            {
                                "$and": [
                                    {"$eq": ["$status", "completed"]},
                                    {"$eq": ["$gst_breakdown_status", "complete"]},
                                ]
                            },
                            {"$ifNull": ["$gst_component_totals.sgst_amount", 0]},
                            0,
                        ]
                    }
                },
                "gst_igst_total": {
                    "$sum": {
                        "$cond": [
                            {
                                "$and": [
                                    {"$eq": ["$status", "completed"]},
                                    {"$eq": ["$gst_breakdown_status", "complete"]},
                                ]
                            },
                            {"$ifNull": ["$gst_component_totals.igst_amount", 0]},
                            0,
                        ]
                    }
                },
                "total_paid": {
                    "$sum": {
                        "$cond": [
                            {"$eq": ["$status", "completed"]},
                            "$amount_paid",
                            0,
                        ]
                    }
                },
                "total_outstanding": {
                    "$sum": {
                        "$cond": [
                            {"$eq": ["$status", "completed"]},
                            "$balance_due",
                            0,
                        ]
                    }
                },
                "paid_invoices": {
                    "$sum": {
                        "$cond": [
                            {
                                "$and": [
                                    {"$eq": ["$status", "completed"]},
                                    {"$eq": ["$payment_status", "paid"]},
                                ]
                            },
                            1,
                            0,
                        ]
                    }
                },
                "partially_paid_invoices": {
                    "$sum": {
                        "$cond": [
                            {
                                "$and": [
                                    {"$eq": ["$status", "completed"]},
                                    {
                                        "$eq": [
                                            "$payment_status",
                                            "partially_paid",
                                        ]
                                    },
                                ]
                            },
                            1,
                            0,
                        ]
                    }
                },
                "unpaid_invoices": {
                    "$sum": {
                        "$cond": [
                            {
                                "$and": [
                                    {"$eq": ["$status", "completed"]},
                                    {"$eq": ["$payment_status", "unpaid"]},
                                ]
                            },
                            1,
                            0,
                        ]
                    }
                },
            }
        },
    ]

    result = list(database.sales.aggregate(pipeline))

    if not result:
        summary = {
            "total_invoices": 0,
            "cancelled_invoices": 0,
            "synthetic_test_invoice_count": 0,
            "provenance_unverified_invoice_count": 0,
            "total_sales": 0.0,
            "total_gst": 0.0,
            "gst_component_invoice_count": 0,
            "gst_cgst_total": 0.0,
            "gst_sgst_total": 0.0,
            "gst_igst_total": 0.0,
            "total_paid": 0.0,
            "total_outstanding": 0.0,
            "paid_invoices": 0,
            "partially_paid_invoices": 0,
            "unpaid_invoices": 0,
        }
    else:
        summary = result[0]
        summary.pop("_id", None)

        for field in (
            "total_sales",
            "total_gst",
            "total_paid",
            "total_outstanding",
        ):
            summary[field] = round(
                float(summary.get(field, 0) or 0),
                2,
            )

        for field in ("gst_cgst_total", "gst_sgst_total", "gst_igst_total"):
            summary[field] = round(float(summary.get(field, 0) or 0), 2)

    completed_count = int(summary.get("total_invoices", 0) or 0)
    covered_count = int(summary.get("gst_component_invoice_count", 0) or 0)
    unavailable_count = max(0, completed_count - covered_count)
    component_sum = round(
        summary.get("gst_cgst_total", 0)
        + summary.get("gst_sgst_total", 0)
        + summary.get("gst_igst_total", 0),
        2,
    )
    if completed_count == 0:
        breakdown_status = "no_sales"
        component_totals = {
            "cgst_amount": 0.0,
            "sgst_amount": 0.0,
            "igst_amount": 0.0,
        }
    elif covered_count == completed_count and component_sum == round(summary["total_gst"], 2):
        breakdown_status = "complete"
        component_totals = {
            "cgst_amount": summary["gst_cgst_total"],
            "sgst_amount": summary["gst_sgst_total"],
            "igst_amount": summary["gst_igst_total"],
        }
    elif covered_count > 0:
        breakdown_status = "partial"
        component_totals = None
    else:
        breakdown_status = "unavailable"
        component_totals = None

    summary.pop("gst_component_invoice_count", None)
    summary.pop("gst_cgst_total", None)
    summary.pop("gst_sgst_total", None)
    summary.pop("gst_igst_total", None)
    summary["gst_breakdown_status"] = breakdown_status
    summary["gst_breakdown_coverage"] = {
        "completed_invoice_count": completed_count,
        "covered_invoice_count": covered_count,
        "unavailable_invoice_count": unavailable_count,
    }
    summary["gst_component_totals"] = component_totals

    payment_sales = list(database.sales.find(
        match_query,
        {"_id": 1, "status": 1, "amount_paid": 1, "payment_method": 1},
    ))
    payment_sale_ids = [sale["_id"] for sale in payment_sales]
    payment_events = list(database.payment_transactions.find(
        {"business_id": business_id, "sale_id": {"$in": payment_sale_ids}},
        {"sale_id": 1, "amount": 1, "payment_method": 1},
    )) if payment_sale_ids else []
    payments_by_sale = {}
    for payment_event in payment_events:
        payments_by_sale.setdefault(payment_event["sale_id"], []).append(payment_event)
    payment_breakdown = calculate_payment_method_breakdown(payment_sales, payments_by_sale)
    summary["payment_method_breakdown"] = payment_breakdown["methods"]
    summary["payment_method_breakdown_status"] = payment_breakdown["status"]

    response = {
        "business_id": str(business_id),
        **summary,
    }

    # --------------------------------------------------
    # 2. DATE METADATA, DAILY TREND AND PERIOD COMPARISON
    # These are returned only when both date boundaries
    # are supplied. end_at is an exclusive boundary.
    # --------------------------------------------------

    if start_at is not None and end_at is not None:
        from zoneinfo import ZoneInfo

        business_timezone = ZoneInfo("Asia/Kolkata")

        if start_at.tzinfo is None or end_at.tzinfo is None:
            raise ValueError(
                "Sales summary date boundaries must be timezone-aware."
            )

        if start_at >= end_at:
            raise ValueError("Sales summary start date must be before end date.")

        local_start = start_at.astimezone(business_timezone)
        local_end = end_at.astimezone(business_timezone)

        period_start = local_start.date()
        period_end = (local_end - timedelta(microseconds=1)).date()

        response["period_start"] = period_start
        response["period_end"] = period_end

        # --------------------------------------------------
        # 3. DAILY SALES TREND (INDIA BUSINESS DATE)
        # --------------------------------------------------

        daily_pipeline = [
            {
                "$match": {
                    **match_query,
                    "status": "completed",
                }
            },
            {
                "$group": {
                    "_id": {
                        "$dateToString": {
                            "format": "%Y-%m-%d",
                            "date": "$created_at",
                            "timezone": "Asia/Kolkata",
                        }
                    },
                    "total_sales": {
                        "$sum": "$total_amount",
                    },
                    "invoice_count": {
                        "$sum": 1,
                    },
                }
            },
            {
                "$sort": {
                    "_id": 1,
                }
            },
        ]

        daily_results = list(database.sales.aggregate(daily_pipeline))

        daily_by_date = {
            item["_id"]: {
                "total_sales": round(
                    float(item.get("total_sales", 0) or 0),
                    2,
                ),
                "invoice_count": int(item.get("invoice_count", 0) or 0),
            }
            for item in daily_results
        }

        # Include zero-sales dates so the chart has a continuous
        # daily timeline across the selected reporting period.
        daily_sales = []
        current_day = period_start

        while current_day <= period_end:
            day_key = current_day.isoformat()
            day_data = daily_by_date.get(
                day_key,
                {
                    "total_sales": 0.0,
                    "invoice_count": 0,
                },
            )

            daily_sales.append(
                {
                    "date": current_day,
                    "total_sales": day_data["total_sales"],
                    "invoice_count": day_data["invoice_count"],
                }
            )

            current_day += timedelta(days=1)


        response["daily_sales"] = daily_sales

        # --------------------------------------------------
        # 3. HOURLY SALES TREND FOR A SINGLE-DAY PERIOD
        # --------------------------------------------------
        # The dashboard's Today filter requests exactly one
        # India-local calendar day. Multi-day periods continue
        # to use daily_sales only.
        hourly_sales = []

        if period_start == period_end:
            now_local = datetime.now(business_timezone)
            is_current_business_day = period_start == now_local.date()

            # For today, include the current (possibly partial)
            # hour and exclude all future hours. For a historical
            # single-day query, return all 24 hourly buckets.
            last_hour = now_local.hour if is_current_business_day else 23

            hourly_pipeline = [
                {
                    "$match": {
                        **match_query,
                        "status": "completed",
                    }
                },
                {
                    "$group": {
                        "_id": {
                            "$dateToString": {
                                "format": "%H",
                                "date": "$created_at",
                                "timezone": "Asia/Kolkata",
                            }
                        },
                        "total_sales": {"$sum": "$total_amount"},
                        "invoice_count": {"$sum": 1},
                    }
                },
                {"$sort": {"_id": 1}},
            ]

            hourly_results = list(database.sales.aggregate(hourly_pipeline))

            hourly_by_hour = {
                int(item["_id"]): {
                    "total_sales": round(
                        float(item.get("total_sales", 0) or 0),
                        2,
                    ),
                    "invoice_count": int(item.get("invoice_count", 0) or 0),
                }
                for item in hourly_results
            }

            for hour_number in range(last_hour + 1):
                hour_data = hourly_by_hour.get(
                    hour_number,
                    {"total_sales": 0.0, "invoice_count": 0},
                )
                hourly_sales.append(
                    {
                        "hour": f"{hour_number:02d}:00",
                        "total_sales": hour_data["total_sales"],
                        "invoice_count": hour_data["invoice_count"],
                    }
                )

            # Guard against accidental divergence between the
            # hourly chart and the selected single-day summary.
            hourly_total = round(
                sum(point["total_sales"] for point in hourly_sales),
                2,
            )
            daily_total = round(
                sum(point["total_sales"] for point in daily_sales),
                2,
            )
            if hourly_total != daily_total:
                raise RuntimeError(
                    "Hourly sales aggregation does not reconcile "
                    "with the daily sales total."
                )

        response["hourly_sales"] = hourly_sales

        # --------------------------------------------------
        # 4. PREVIOUS EQUAL-DURATION PERIOD COMPARISON
        # --------------------------------------------------

        period_duration = end_at - start_at
        previous_start = start_at - period_duration
        previous_end = start_at

        previous_pipeline = [
            {
                "$match": {
                    "business_id": business_id,
                    "is_test_data": True if test_data_only else {"$ne": True},
                    "created_at": {
                        "$gte": previous_start,
                        "$lt": previous_end,
                    },
                    "status": "completed",
                }
            },
            {
                "$group": {
                    "_id": None,
                    "total_sales": {
                        "$sum": "$total_amount",
                    },
                }
            },
        ]

        previous_results = list(
            database.sales.aggregate(previous_pipeline)
        )

        previous_sales = (
            float(previous_results[0].get("total_sales", 0) or 0)
            if previous_results
            else 0.0
        )

        current_sales = float(summary.get("total_sales", 0) or 0)

        response["previous_period_sales"] = round(previous_sales, 2)

        if previous_sales > 0:
            response["sales_change_percent"] = round(
                ((current_sales - previous_sales) / previous_sales) * 100,
                2,
            )
        else:
            # Percentage change is undefined when the previous
            # period has no recorded sales.
            response["sales_change_percent"] = None

    else:
        response["period_start"] = None
        response["period_end"] = None
        response["daily_sales"] = []
        response["hourly_sales"] = []
        response["previous_period_sales"] = None
        response["sales_change_percent"] = None

    return response


# ==================================================
# CANCEL SALE / FULL INVOICE CANCELLATION
# ==================================================


def cancel_sale(
    database,
    business_id,
    sale_id,
    cancelled_by,
    reason,
):
    """
    Cancel a completed invoice.

    Restores all sold quantities and records:
    1. Invoice cancellation
    2. Stock-in movements
    3. Transactional audit log

    All operations execute in one MongoDB transaction.
    """

    if not isinstance(business_id, ObjectId):
        raise ValueError("Invalid business ID.")

    if not isinstance(sale_id, ObjectId):
        raise ValueError("Invalid sale ID.")

    if not isinstance(cancelled_by, ObjectId):
        raise ValueError("Invalid user ID.")

    reason = (reason or "").strip()

    if len(reason) < 3:
        raise ValueError("Cancellation reason must contain at least 3 characters.")

    now = utc_now()

    with database.client.start_session() as session:
        with session.start_transaction():

            sale = database.sales.find_one(
                {
                    "_id": sale_id,
                    "business_id": business_id,
                },
                session=session,
            )

            if not sale:
                raise LookupError("Invoice not found.")

            if sale.get("status") != "completed":
                raise ValueError("Only completed invoices can be cancelled.")

            # Restore stock for every item
            for item in sale.get("items", []):
                product_id = ObjectId(item["product_id"])
                quantity = float(item["quantity"])

                if quantity <= 0:
                    raise ValueError("Invalid item quantity in invoice.")

                balance = database.inventory_balances.find_one(
                    {
                        "business_id": business_id,
                        "product_id": product_id,
                    },
                    session=session,
                )

                if not balance:
                    raise LookupError(
                        f"Inventory balance missing for " f"{item['product_name']}."
                    )

                quantity_before = float(balance["quantity"])

                updated_balance = database.inventory_balances.find_one_and_update(
                    {
                        "business_id": business_id,
                        "product_id": product_id,
                    },
                    {
                        "$inc": {
                            "quantity": quantity,
                        },
                        "$set": {
                            "updated_at": now,
                        },
                    },
                    return_document=ReturnDocument.AFTER,
                    session=session,
                )

                if not updated_balance:
                    raise ValueError(
                        f"Could not restore stock for " f"{item['product_name']}."
                    )

                quantity_after = float(updated_balance["quantity"])

                database.inventory_movements.insert_one(
                    {
                        **test_data_provenance(sale),
                        "business_id": business_id,
                        "product_id": product_id,
                        "movement_type": "stock_in",
                        "quantity": quantity,
                        "quantity_before": quantity_before,
                        "quantity_after": quantity_after,
                        "notes": (
                            f"Invoice {sale['invoice_number']} " f"cancelled: {reason}"
                        ),
                        "created_by": cancelled_by,
                        "created_at": now,
                        "reference_type": "sale_cancellation",
                        "reference_id": sale_id,
                    },
                    session=session,
                )

            # Update invoice status
            result = database.sales.update_one(
                {
                    "_id": sale_id,
                    "business_id": business_id,
                    "status": "completed",
                },
                {
                    "$set": {
                        "status": "cancelled",
                        "cancellation": {
                            "reason": reason,
                            "cancelled_by": cancelled_by,
                            "cancelled_at": now,
                            "amount_paid_at_cancellation": float(
                                sale.get("amount_paid", 0)
                            ),
                            "refund_status": (
                                "pending"
                                if float(sale.get("amount_paid", 0)) > 0
                                else "not_applicable"
                            ),
                        },
                        "updated_at": now,
                    }
                },
                session=session,
            )

            if result.modified_count != 1:
                raise ValueError("Invoice cancellation failed. Please retry.")

            # Transactional audit log
            database.audit_logs.insert_one(
                {
                    **test_data_provenance(sale),
                    "business_id": business_id,
                    "actor_user_id": cancelled_by,
                    "entity_type": "sales",
                    "entity_id": sale_id,
                    "action": "sale_cancelled",
                    "before": {
                        "status": "completed",
                        "invoice_number": sale["invoice_number"],
                        "total_amount": sale["total_amount"],
                    },
                    "after": {
                        "status": "cancelled",
                        "reason": reason,
                        "stock_restored": True,
                    },
                    "created_at": now,
                },
                session=session,
            )

            return {
                "sale_id": str(sale_id),
                "invoice_number": sale["invoice_number"],
                "status": "cancelled",
                "message": "Invoice cancelled and stock restored.",
                "stock_restored": True,
                "refund_status": (
                    "pending"
                    if float(sale.get("amount_paid", 0)) > 0
                    else "not_applicable"
                ),
            }


# ==================================================
# PARTIAL PRODUCT RETURNS
# ==================================================
def process_sale_return(
    database,
    business_id,
    sale_id,
    returned_by,
    data,
    idempotency_key=None,
):
    """
    Process a partial product return.

    - Only completed invoices can be returned.
    - Returned quantity cannot exceed sold quantity.
    - Original invoice price and discounts determine return value.
    - Returned stock is restored transactionally.
    - Outstanding balance is reduced before a cash refund is due.
    - Actual cash/UPI/bank refunds are NOT issued here.
    - Every return is stored separately in sale_returns.
    """

    if not isinstance(business_id, ObjectId):
        raise ValueError("Invalid business ID.")

    if not isinstance(sale_id, ObjectId):
        raise ValueError("Invalid sale ID.")

    if not isinstance(returned_by, ObjectId):
        raise ValueError("Invalid user ID.")

    reason = (getattr(data, "reason", None) or "").strip()

    if len(reason) < 3:
        raise ValueError("Return reason must contain at least 3 characters.")

    requested_items = getattr(data, "items", None) or []

    if not requested_items:
        raise ValueError("At least one item is required for a return.")

    requested_product_ids = [str(item.product_id) for item in requested_items]

    if len(requested_product_ids) != len(set(requested_product_ids)):
        raise ValueError("Duplicate products are not allowed in one return.")

    now = utc_now()
    key = (idempotency_key or "").strip()
    if len(key) > 120:
        raise ValueError("Idempotency key cannot exceed 120 characters.")
    fingerprint = sale_return_fingerprint(data)

    def replay(existing):
        if existing.get("sale_id") != sale_id or existing.get("request_fingerprint") != fingerprint:
            raise ValueError("Idempotency key was already used for a different return.")
        return serialize_sale_return_document(existing)

    if key:
        existing = database.sale_returns.find_one({
            "business_id": business_id,
            "idempotency_key": key,
        })
        if existing:
            return replay(existing)

    return_id = ObjectId()

    with database.client.start_session() as session:
        with session.start_transaction():

            sale = database.sales.find_one(
                {
                    "_id": sale_id,
                    "business_id": business_id,
                },
                session=session,
            )

            if not sale:
                raise LookupError("Invoice not found.")

            if sale.get("status") != "completed":
                raise ValueError("Only completed invoices can receive product returns.")

            if key:
                existing = database.sale_returns.find_one({
                    "business_id": business_id,
                    "idempotency_key": key,
                }, session=session)
                if existing:
                    return replay(existing)

            invoice_items = sale.get("items", [])
            return_items = []

            total_return_value = Decimal("0.00")
            total_return_quantity = Decimal("0.0")

            for requested_item in requested_items:
                product_id_text = str(requested_item.product_id)

                if not ObjectId.is_valid(product_id_text):
                    raise ValueError("Invalid product ID.")

                requested_product_id = ObjectId(product_id_text)

                return_quantity = Decimal(str(requested_item.quantity))

                if not return_quantity.is_finite() or return_quantity <= 0:
                    raise ValueError("Return quantity must be greater than zero.")

                matching_item = next(
                    (
                        item
                        for item in invoice_items
                        if str(item.get("product_id")) == product_id_text
                    ),
                    None,
                )

                if not matching_item:
                    raise ValueError(
                        f"Product {product_id_text} " f"is not present in this invoice."
                    )

                # Validate persisted invoice quantities before any calculations.
                # Do not silently treat a missing returned_quantity as zero:
                # MongoDB comparison filters do not match missing fields as numeric zero.
                if "quantity" not in matching_item or matching_item.get("quantity") is None:
                    raise ValueError(
                        "Invoice item has no valid sold quantity. "
                        "Please review the invoice data before processing a return."
                    )

                try:
                    sold_quantity = Decimal(str(matching_item["quantity"]))
                except (InvalidOperation, TypeError, ValueError):
                    raise ValueError(
                        "Invoice item has an invalid sold quantity. "
                        "Please review the invoice data before processing a return."
                    ) from None

                if not sold_quantity.is_finite() or sold_quantity <= 0:
                    raise ValueError(
                        "Invoice item has an invalid sold quantity. "
                        "Sold quantity must be a finite number greater than zero."
                    )

                if (
                    "returned_quantity" not in matching_item
                    or matching_item.get("returned_quantity") is None
                ):
                    raise ValueError(
                        "Invoice item is missing returned_quantity. "
                        "Please repair the invoice data before processing this return."
                    )

                try:
                    already_returned = Decimal(
                        str(matching_item["returned_quantity"])
                    )
                except (InvalidOperation, TypeError, ValueError):
                    raise ValueError(
                        "Invoice item has an invalid returned_quantity value. "
                        "Please review the invoice data before processing this return."
                    ) from None

                if not already_returned.is_finite() or already_returned < 0:
                    raise ValueError(
                        "Invoice item has an invalid returned_quantity value. "
                        "It must be a finite number greater than or equal to zero."
                    )

                if already_returned > sold_quantity:
                    raise ValueError(
                        "Invoice data is inconsistent: returned quantity exceeds "
                        "the sold quantity. Please review the invoice before retrying."
                    )

                remaining_quantity = sold_quantity - already_returned

                if return_quantity > remaining_quantity:
                    raise ValueError(
                        f"Return quantity exceeds remaining quantity "
                        f"for {matching_item.get('product_name', 'this product')}. "
                        f"Remaining returnable quantity: "
                        f"{remaining_quantity}."
                    )

                # Original invoice line total includes original discounts
                # and GST. Never use current product pricing.
                original_line_total = money(matching_item.get("total_amount", 0))

                unit_return_value = original_line_total / sold_quantity

                line_return_value = money(unit_return_value * return_quantity)

                # Final return absorbs any rounding difference.
                if return_quantity == remaining_quantity:
                    previously_returned_value = money(
                        unit_return_value * already_returned
                    )

                    line_return_value = money(
                        original_line_total - previously_returned_value
                    )

                gst_component_reversal = None
                new_gst_components_returned = None
                original_gst_components = matching_item.get("gst_components")
                prior_gst_components_returned = matching_item.get(
                    "gst_components_returned"
                )
                if (
                    isinstance(original_gst_components, dict)
                    and isinstance(prior_gst_components_returned, dict)
                ):
                    gst_component_reversal, new_gst_components_returned = (
                        calculate_return_component_reversal(
                            original_components=original_gst_components,
                            sold_quantity=sold_quantity,
                            already_returned_quantity=already_returned,
                            return_quantity=return_quantity,
                            previously_reversed=prior_gst_components_returned,
                        )
                    )

                # Verify inventory balance exists.
                balance = database.inventory_balances.find_one(
                    {
                        "business_id": business_id,
                        "product_id": requested_product_id,
                    },
                    session=session,
                )

                if not balance:
                    raise LookupError(
                        f"Inventory balance missing for "
                        f"{matching_item.get('product_name', 'returned product')}."
                    )

                quantity_before = float(balance.get("quantity", 0))

                new_returned_quantity = already_returned + return_quantity

                # Update invoice item return quantity.
                # MongoDB array filter identifiers must start with
                # a lowercase letter and contain only alphanumeric
                # characters. Therefore use returnedItem, not
                # returned_item.
                sale_item_values = {
                    "items.$[returnedItem].returned_quantity": float(
                        new_returned_quantity
                    ),
                    "updated_at": now,
                }
                if new_gst_components_returned is not None:
                    for component_field, component_amount in new_gst_components_returned.items():
                        sale_item_values[
                            f"items.$[returnedItem].gst_components_returned.{component_field}"
                        ] = component_amount

                sale_item_update = database.sales.update_one(
                    {
                        "_id": sale_id,
                        "business_id": business_id,
                        "status": "completed",
                        "items": {
                            "$elemMatch": {
                                "product_id": product_id_text,
                                "quantity": {"$gte": float(new_returned_quantity)},
                                "returned_quantity": {"$lte": float(already_returned)},
                            }
                        },
                    },
                    {
                        "$set": {
                            **sale_item_values,
                        },
                    },
                    array_filters=[
                        {
                            "returnedItem.product_id": product_id_text,
                            "returnedItem.returned_quantity": {
                                "$lte": float(already_returned)
                            },
                        }
                    ],
                    session=session,
                )

                if sale_item_update.modified_count != 1:
                    raise ValueError(
                        "Return quantity validation failed. "
                        "Refresh the invoice and retry the return."
                    )

                # Restore stock.
                updated_balance = database.inventory_balances.find_one_and_update(
                    {
                        "business_id": business_id,
                        "product_id": requested_product_id,
                    },
                    {
                        "$inc": {
                            "quantity": float(return_quantity),
                        },
                        "$set": {
                            "updated_at": now,
                        },
                    },
                    return_document=ReturnDocument.AFTER,
                    session=session,
                )

                if not updated_balance:
                    raise ValueError(
                        f"Could not restore stock for "
                        f"{matching_item.get('product_name', 'returned product')}."
                    )

                quantity_after = float(updated_balance["quantity"])

                # Record inventory movement.
                database.inventory_movements.insert_one(
                    {
                        **test_data_provenance(sale),
                        "business_id": business_id,
                        "product_id": requested_product_id,
                        "movement_type": "stock_in",
                        "quantity": float(return_quantity),
                        "quantity_before": quantity_before,
                        "quantity_after": quantity_after,
                        "notes": (
                            f"Product return for invoice "
                            f"{sale['invoice_number']}: {reason}"
                        ),
                        "created_by": returned_by,
                        "created_at": now,
                        "reference_type": "sale_return",
                        "reference_id": return_id,
                    },
                    session=session,
                )

                return_item = {
                        "product_id": product_id_text,
                        "product_name": matching_item.get(
                            "product_name",
                            "",
                        ),
                        "quantity": float(return_quantity),
                        "refund_amount": float(line_return_value),
                        "stock_restored": True,
                    }
                if gst_component_reversal is not None:
                    return_item["gst_component_reversal"] = gst_component_reversal
                return_items.append(return_item)

                total_return_value += line_return_value
                total_return_quantity += return_quantity

            total_return_value = money(total_return_value)

            total_return_quantity = float(total_return_quantity)

            # Apply return credit against outstanding balance first.
            old_balance_due = money(sale.get("balance_due", 0))

            outstanding_adjustment = min(
                old_balance_due,
                total_return_value,
            )

            new_balance_due = money(old_balance_due - outstanding_adjustment)

            cash_refund_due = money(total_return_value - outstanding_adjustment)

            # Cumulative return and refund tracking.
            previous_return_value = money(sale.get("total_returned_amount", 0))

            previous_refund_due = money(sale.get("refund_due", 0))

            new_total_returned_value = money(previous_return_value + total_return_value)

            new_refund_due = money(previous_refund_due + cash_refund_due)

            if new_balance_due == 0:
                new_payment_status = "paid"

            elif money(sale.get("amount_paid", 0)) > 0:
                new_payment_status = "partially_paid"

            else:
                new_payment_status = "unpaid"

            refund_status = "pending" if cash_refund_due > 0 else "not_applicable"

            return_document = {
                **test_data_provenance(sale),
                "_id": return_id,
                "business_id": business_id,
                "sale_id": sale_id,
                "invoice_number": sale["invoice_number"],
                "items": return_items,
                "total_return_quantity": total_return_quantity,
                "total_return_value": float(total_return_value),
                "outstanding_adjustment": float(outstanding_adjustment),
                "refund_amount": float(cash_refund_due),
                "refund_status": refund_status,
                "reason": reason,
                "created_by": returned_by,
                "created_at": now,
            }
            if key:
                return_document["idempotency_key"] = key
                return_document["request_fingerprint"] = fingerprint

            database.sale_returns.insert_one(
                return_document,
                session=session,
            )

            # Update invoice-level return accounting.
            sale_update = database.sales.update_one(
                {
                    "_id": sale_id,
                    "business_id": business_id,
                    "status": "completed",
                },
                {
                    "$set": {
                        "balance_due": float(new_balance_due),
                        "payment_status": new_payment_status,
                        "total_returned_amount": float(new_total_returned_value),
                        "refund_due": float(new_refund_due),
                        "updated_at": now,
                    },
                    "$inc": {
                        "return_count": 1,
                    },
                },
                session=session,
            )

            if sale_update.modified_count != 1:
                raise ValueError(
                    "Could not update invoice return totals. " "Please retry."
                )

            # Transactional audit log.
            database.audit_logs.insert_one(
                {
                    **test_data_provenance(sale),
                    "business_id": business_id,
                    "actor_user_id": returned_by,
                    "entity_type": "sales",
                    "entity_id": sale_id,
                    "action": "sale_partially_returned",
                    "before": {
                        "balance_due": float(old_balance_due),
                        "total_returned_amount": float(previous_return_value),
                        "refund_due": float(previous_refund_due),
                    },
                    "after": {
                        "return_id": return_id,
                        "invoice_number": sale["invoice_number"],
                        "total_return_value": float(total_return_value),
                        "outstanding_adjustment": float(outstanding_adjustment),
                        "refund_amount": float(cash_refund_due),
                        "refund_status": refund_status,
                        "total_returned_amount": float(new_total_returned_value),
                        "balance_due": float(new_balance_due),
                        "stock_restored": True,
                    },
                    "created_at": now,
                },
                session=session,
            )

            return serialize_sale_return_document(return_document)


# ==================================================
# GET SALE RETURN HISTORY
# ==================================================


def get_sale_returns(
    database,
    business_id,
    sale_id,
):
    """Return chronological return history for one invoice."""

    if not isinstance(business_id, ObjectId):
        raise ValueError("Invalid business ID.")

    if not isinstance(sale_id, ObjectId):
        raise ValueError("Invalid sale ID.")

    sale = database.sales.find_one(
        {
            "_id": sale_id,
            "business_id": business_id,
        },
        {
            "_id": 1,
        },
    )

    if not sale:
        raise LookupError("Invoice not found.")

    returns = database.sale_returns.find(
        {
            "business_id": business_id,
            "sale_id": sale_id,
        }
    ).sort(
        [
            ("created_at", 1),
            ("_id", 1),
        ]
    )

    return [serialize_sale_return_document(item) for item in returns]


# ==================================================
# MANUAL REFUND PROCESSING
# ==================================================


def process_sale_refund(
    database,
    business_id,
    sale_id,
    return_id,
    processed_by,
    data,
):
    """
    Record a manually completed customer refund.

    IMPORTANT:
    - Does NOT transfer money.
    - Only records manual payment confirmation.
    - Only pending refunds can be processed.
    - Prevents duplicate refund processing.
    - Updates invoice outstanding refund balance.
    - Records transactional audit history.
    """

    if not isinstance(business_id, ObjectId):
        raise ValueError("Invalid business ID.")

    if not isinstance(sale_id, ObjectId):
        raise ValueError("Invalid sale ID.")

    if not isinstance(return_id, ObjectId):
        raise ValueError("Invalid return ID.")

    if not isinstance(processed_by, ObjectId):
        raise ValueError("Invalid user ID.")

    payment_method = data.payment_method
    transaction_reference = data.transaction_reference
    notes = data.notes

    now = utc_now()

    with database.client.start_session() as session:
        with session.start_transaction():

            # 1. Find the original invoice
            sale = database.sales.find_one(
                {
                    "_id": sale_id,
                    "business_id": business_id,
                },
                session=session,
            )

            if not sale:
                raise LookupError("Invoice not found.")

            # 2. Find the specific return
            sale_return = database.sale_returns.find_one(
                {
                    "_id": return_id,
                    "business_id": business_id,
                    "sale_id": sale_id,
                },
                session=session,
            )

            if not sale_return:
                raise LookupError("Sale return not found.")

            # 3. Validate refund status
            if sale_return.get("refund_status") != "pending":
                raise ValueError("Only pending refunds can be processed.")

            refund_amount = money(sale_return.get("refund_amount", 0))

            if refund_amount <= 0:
                raise ValueError("This return does not have a refundable amount.")

            # 4. Calculate remaining invoice refund due
            previous_refund_due = money(sale.get("refund_due", 0))

            if refund_amount > previous_refund_due:
                raise ValueError(
                    "Refund amount exceeds the invoice's " "outstanding refund balance."
                )

            new_refund_due = money(previous_refund_due - refund_amount)

            # 5. Update invoice refund accounting
            sale_update = database.sales.update_one(
                {
                    "_id": sale_id,
                    "business_id": business_id,
                    "refund_due": {"$gte": float(refund_amount)},
                },
                {
                    "$set": {
                        "refund_due": float(new_refund_due),
                        "updated_at": now,
                    }
                },
                session=session,
            )

            if sale_update.modified_count != 1:
                raise ValueError(
                    "Could not update invoice refund balance. " "Refresh and retry."
                )

            # 6. Mark the return as processed.
            # Conditional pending status prevents duplicate processing.
            updated_return = database.sale_returns.find_one_and_update(
                {
                    "_id": return_id,
                    "business_id": business_id,
                    "sale_id": sale_id,
                    "refund_status": "pending",
                },
                {
                    "$set": {
                        "refund_status": "processed",
                        "refund_payment_method": payment_method,
                        "refund_transaction_reference": (transaction_reference),
                        "refund_notes": notes,
                        "refund_processed_by": processed_by,
                        "refund_processed_at": now,
                    }
                },
                return_document=ReturnDocument.AFTER,
                session=session,
            )

            if not updated_return:
                raise ValueError(
                    "Refund is no longer pending. " "Refresh the return history."
                )

            # 7. Record transactional audit log
            database.audit_logs.insert_one(
                {
                    **test_data_provenance(sale_return),
                    "business_id": business_id,
                    "actor_user_id": processed_by,
                    "entity_type": "sale_returns",
                    "entity_id": return_id,
                    "action": "sale_refund_processed",
                    "before": {
                        "refund_status": "pending",
                        "refund_due": float(previous_refund_due),
                    },
                    "after": {
                        "refund_status": "processed",
                        "refund_amount": float(refund_amount),
                        "payment_method": payment_method,
                        "transaction_reference": (transaction_reference),
                        "refund_due": float(new_refund_due),
                    },
                    "created_at": now,
                },
                session=session,
            )

            # 8. Return updated refund details
            return {
                "id": str(updated_return["_id"]),
                "business_id": str(business_id),
                "sale_id": str(sale_id),
                "invoice_number": updated_return["invoice_number"],
                "items": updated_return.get("items", []),
                "total_return_quantity": float(
                    updated_return.get("total_return_quantity", 0)
                ),
                "refund_amount": float(refund_amount),
                "reason": updated_return.get("reason", ""),
                "refund_status": "processed",
                "refund_payment_method": payment_method,
                "refund_transaction_reference": (transaction_reference),
                "refund_notes": notes,
                "refund_processed_by": str(processed_by),
                "refund_processed_at": now,
                "created_by": str(updated_return["created_by"]),
                "created_at": updated_return["created_at"],
                **test_data_provenance(updated_return),
            }
