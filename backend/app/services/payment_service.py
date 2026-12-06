from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP

from bson import ObjectId
from bson.decimal128 import Decimal128
from pymongo.errors import DuplicateKeyError

from app.services.money_utils import money


PAYMENT_METHODS = {"cash", "upi", "card", "bank_transfer"}


def _decimal_amount(value):
    if isinstance(value, Decimal128):
        return money(value.to_decimal())
    return money(value)


def serialize_payment(payment):
    return {
        "id": str(payment["_id"]),
        "business_id": str(payment["business_id"]),
        "sale_id": str(payment["sale_id"]),
        "invoice_number": payment["invoice_number"],
        "amount": float(_decimal_amount(payment["amount"])),
        "payment_method": payment["payment_method"],
        "payment_source": payment.get("payment_source", "invoice_snapshot"),
        "transaction_reference": payment.get("transaction_reference"),
        "notes": payment.get("notes"),
        "is_test_data": payment.get("is_test_data") is True,
        "test_run_id": payment.get("test_run_id"),
        "test_data_source": payment.get("test_data_source"),
        "synthetic_data_note": payment.get("synthetic_data_note"),
        "created_by": str(payment["created_by"]),
        "created_at": payment["created_at"],
    }


def insert_initial_payment_record(database, session, sale, created_by, now):
    amount = money(sale.get("amount_paid", 0))
    if amount <= 0:
        return None
    record = {
        "_id": ObjectId(),
        "business_id": sale["business_id"],
        "sale_id": sale["_id"],
        "invoice_number": sale["invoice_number"],
        "amount": Decimal128(amount),
        "payment_method": sale["payment_method"],
        "transaction_reference": None,
        "notes": None,
        "idempotency_key": f"sale:{sale['_id']}:initial-payment",
        "payment_source": "invoice_creation",
        "is_test_data": sale.get("is_test_data") is True,
        "created_by": created_by,
        "created_at": now,
    }
    for field in ("test_run_id", "test_data_source", "synthetic_data_note"):
        if sale.get(field):
            record[field] = sale[field]
    database.payment_transactions.insert_one(record, session=session)
    return record


def _find_idempotent_payment(database, business_id, idempotency_key):
    return database.payment_transactions.find_one({
        "business_id": business_id,
        "idempotency_key": idempotency_key,
    })


def _validate_replay(existing, sale_id, amount, payment_method):
    if (
        existing["sale_id"] != sale_id
        or _decimal_amount(existing["amount"]) != amount
        or existing["payment_method"] != payment_method
    ):
        raise ValueError("Idempotency key was already used for a different payment.")


def record_sale_payment(database, business_id, sale_id, created_by, data, idempotency_key):
    if not all(isinstance(value, ObjectId) for value in (business_id, sale_id, created_by)):
        raise ValueError("Invalid business, invoice or user ID.")
    key = (idempotency_key or "").strip()
    if not key or len(key) > 120:
        raise ValueError("A valid idempotency key is required.")
    amount = money(data.amount)
    if amount <= 0 or data.payment_method not in PAYMENT_METHODS:
        raise ValueError("Enter a positive payment and a supported payment method.")

    existing = _find_idempotent_payment(database, business_id, key)
    if existing:
        _validate_replay(existing, sale_id, amount, data.payment_method)
        sale = database.sales.find_one({"_id": sale_id, "business_id": business_id})
        return {"payment": serialize_payment(existing), "sale": sale, "replayed": True}

    now = datetime.now(timezone.utc)
    try:
        with database.client.start_session() as session:
            with session.start_transaction():
                existing = _find_idempotent_payment(database, business_id, key)
                if existing:
                    _validate_replay(existing, sale_id, amount, data.payment_method)
                    sale = database.sales.find_one({"_id": sale_id, "business_id": business_id}, session=session)
                    return {"payment": serialize_payment(existing), "sale": sale, "replayed": True}

                sale = database.sales.find_one({"_id": sale_id, "business_id": business_id}, session=session)
                if not sale:
                    raise LookupError("Invoice not found.")
                if sale.get("status") != "completed":
                    raise ValueError("Payments can only be recorded against completed invoices.")
                balance_due = money(sale.get("balance_due", 0))
                if amount > balance_due:
                    raise ValueError("Payment exceeds the invoice's outstanding balance.")

                new_paid = money(money(sale.get("amount_paid", 0)) + amount)
                new_due = money(balance_due - amount)
                new_status = "paid" if new_due == 0 else "partially_paid" if new_paid > 0 else "unpaid"
                update = database.sales.update_one(
                    {
                        "_id": sale_id,
                        "business_id": business_id,
                        "status": "completed",
                        "balance_due": sale.get("balance_due", 0),
                    },
                    {"$set": {
                        "amount_paid": float(new_paid),
                        "balance_due": float(new_due),
                        "payment_status": new_status,
                        "updated_at": now,
                    }},
                    session=session,
                )
                if update.modified_count != 1:
                    raise ValueError("Invoice balance changed. Refresh and try again.")

                record = {
                    "_id": ObjectId(),
                    "business_id": business_id,
                    "sale_id": sale_id,
                    "invoice_number": sale["invoice_number"],
                    "amount": Decimal128(amount),
                    "payment_method": data.payment_method,
                    "transaction_reference": data.transaction_reference,
                    "notes": data.notes,
                    "idempotency_key": key,
                    "payment_source": "manual_confirmation",
                    "is_test_data": sale.get("is_test_data") is True,
                    "created_by": created_by,
                    "created_at": now,
                }
                for field in ("test_run_id", "test_data_source", "synthetic_data_note"):
                    if sale.get(field):
                        record[field] = sale[field]
                database.payment_transactions.insert_one(record, session=session)
                updated_sale = database.sales.find_one({"_id": sale_id, "business_id": business_id}, session=session)
                return {"payment": serialize_payment(record), "sale": updated_sale, "replayed": False}
    except DuplicateKeyError:
        existing = _find_idempotent_payment(database, business_id, key)
        if existing:
            _validate_replay(existing, sale_id, amount, data.payment_method)
            sale = database.sales.find_one({"_id": sale_id, "business_id": business_id})
            return {"payment": serialize_payment(existing), "sale": sale, "replayed": True}
        raise


def list_sale_payments(database, business_id, sale_id):
    rows = list(database.payment_transactions.find({
        "business_id": business_id,
        "sale_id": sale_id,
    }).sort([("created_at", 1), ("_id", 1)]))
    return {"total": len(rows), "payments": [serialize_payment(row) for row in rows]}


def calculate_payment_method_breakdown(sales, payments_by_sale):
    """Aggregate actual recorded invoice payments with legacy invoice fallback.

    Older invoices have a single amount_paid/payment_method snapshot and no
    payment ledger. New invoices use payment_transactions; the ledger is used
    only when it reconciles to amount_paid, so no historic events are invented.
    The period cohort is invoice-created date, matching the existing summary.
    """
    totals = {method: Decimal("0.00") for method in ("upi", "cash", "card", "bank_transfer", "other")}
    paid_total = Decimal("0.00")
    complete = True
    for sale in sales:
        if sale.get("status") != "completed":
            continue
        expected = money(sale.get("amount_paid", 0))
        paid_total += expected
        events = payments_by_sale.get(sale["_id"], [])
        if events:
            event_total = sum((_decimal_amount(event["amount"]) for event in events), Decimal("0.00"))
            if event_total != expected:
                complete = False
                continue
            method_amounts = {}
            for event in events:
                method = event.get("payment_method")
                if method not in totals:
                    method = "other"
                method_amounts[method] = method_amounts.get(method, Decimal("0.00")) + _decimal_amount(event["amount"])
        else:
            amount = expected
            method = sale.get("payment_method", "other")
            if method not in totals:
                method = "other"
            method_amounts = {method: amount} if amount > 0 else {}
        for method, amount in method_amounts.items():
            totals[method] += amount

    if not complete or sum(totals.values(), Decimal("0.00")) != paid_total:
        return {"status": "unavailable", "total": float(paid_total), "methods": []}
    if paid_total <= 0:
        return {"status": "complete", "total": 0.0, "methods": []}
    methods = []
    for method in ("upi", "cash", "card", "bank_transfer", "other"):
        amount = money(totals[method])
        if amount <= 0:
            continue
        share = (amount * Decimal("100") / paid_total).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)
        methods.append({"method": method, "amount": float(amount), "share_percent": float(share)})
    return {"status": "complete", "total": float(paid_total), "methods": methods}
