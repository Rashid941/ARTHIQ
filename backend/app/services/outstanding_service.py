from collections import OrderedDict
from decimal import Decimal
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from bson import ObjectId
from bson.decimal128 import Decimal128

from app.services.money_utils import money


def _amount(value):
    return money(value.to_decimal() if isinstance(value, Decimal128) else value)


def get_outstanding_ledger(
    database,
    business_id,
    *,
    start_at=None,
    end_at=None,
    test_data_only=False,
    include_phone=False,
):
    if not isinstance(business_id, ObjectId):
        raise ValueError("Invalid business ID.")
    query = {
        "business_id": business_id,
        "status": "completed",
        "balance_due": {"$gt": 0},
        "is_test_data": True if test_data_only else {"$ne": True},
    }
    created_filter = {}
    if start_at is not None:
        created_filter["$gte"] = start_at
    if end_at is not None:
        created_filter["$lt"] = end_at
    if created_filter:
        query["created_at"] = created_filter

    sales = list(database.sales.find(query).sort([("due_date", 1), ("created_at", 1)]))
    customer_ids = list({sale["customer_id"] for sale in sales if sale.get("customer_id")})
    customers = {
        row["_id"]: row
        for row in database.customers.find({"business_id": business_id, "_id": {"$in": customer_ids}})
    } if customer_ids else {}
    sale_ids = [sale["_id"] for sale in sales]
    payments = list(database.payment_transactions.find(
        {"business_id": business_id, "sale_id": {"$in": sale_ids}},
        {"sale_id": 1, "amount": 1, "payment_method": 1, "created_at": 1},
    )) if sale_ids else []
    payments_by_sale = {}
    for payment in payments:
        payments_by_sale.setdefault(payment["sale_id"], []).append(payment)

    groups = OrderedDict()
    for sale in sales:
        customer_id = sale.get("customer_id")
        customer = customers.get(customer_id) if customer_id else None
        if customer_id:
            group_id = str(customer_id)
        else:
            # Without a customer ID, do not merge unrelated invoice names.
            group_id = f"unlinked:{sale['_id']}"
        group = groups.setdefault(group_id, {
            "customer_id": str(customer_id) if customer_id else None,
            "name": customer.get("name") if customer else sale.get("customer_name") or "Customer not linked",
            "phone": customer.get("phone") if customer and include_phone else None,
            "is_test_data": bool(customer and customer.get("is_test_data") is True) or sale.get("is_test_data") is True,
            "test_run_id": customer.get("test_run_id") if customer else sale.get("test_run_id"),
            "balance": Decimal("0.00"),
            "invoices": [],
        })
        due = _amount(sale.get("balance_due", 0))
        group["balance"] += due
        payment_history = [
            {
                "amount": float(_amount(payment["amount"])),
                "payment_method": payment.get("payment_method"),
                "created_at": payment.get("created_at"),
            }
            for payment in payments_by_sale.get(sale["_id"], [])
        ]
        group["invoices"].append({
            "sale_id": str(sale["_id"]),
            "invoice_number": sale["invoice_number"],
            "total_amount": float(_amount(sale.get("total_amount", 0))),
            "amount_paid": float(_amount(sale.get("amount_paid", 0))),
            "balance_due": float(due),
            "payment_status": sale.get("payment_status", "unpaid"),
            "created_at": sale.get("created_at"),
            "due_date": sale.get("due_date"),
            "is_test_data": sale.get("is_test_data") is True,
            "payment_history": payment_history,
        })

    customer_ledgers = []
    today = datetime.now(ZoneInfo("Asia/Kolkata")).date().isoformat()
    for group_id, group in groups.items():
        balance = money(group["balance"])
        if balance <= 0:
            continue
        group["balance_due"] = float(balance)
        group["invoice_count"] = len(group["invoices"])
        group["oldest_due_date"] = min(
            (invoice["due_date"] for invoice in group["invoices"] if invoice.get("due_date")),
            default=None,
        )
        group["is_overdue"] = bool(group["oldest_due_date"] and group["oldest_due_date"] < today)
        group["invoices"].sort(key=lambda invoice: (invoice.get("due_date") or "9999-12-31", invoice["created_at"]))
        customer_ledgers.append(group)

    customer_ledgers.sort(key=lambda row: (
        row.get("oldest_due_date") or "9999-12-31",
        -row["balance_due"],
        row["name"].casefold(),
    ))
    total = money(sum((_amount(row["balance_due"]) for row in customer_ledgers), Decimal("0.00")))
    invoice_count = sum(row["invoice_count"] for row in customer_ledgers)
    pending_invoices = sum(
        1 for row in customer_ledgers for invoice in row["invoices"]
        if invoice["payment_status"] in ("unpaid", "partially_paid")
    )
    return {
        "business_id": str(business_id),
        "outstanding_amount": float(total),
        "customer_count": len(customer_ledgers),
        "invoice_count": invoice_count,
        "pending_invoice_count": pending_invoices,
        "customers": customer_ledgers,
    }
