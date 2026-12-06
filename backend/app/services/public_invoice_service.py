import hashlib
import hmac
import secrets
from datetime import datetime, timedelta, timezone

from pymongo import ReturnDocument


PUBLIC_LINK_COLLECTION = "public_invoice_links"
PUBLIC_RATE_LIMIT_COLLECTION = "public_invoice_rate_limits"
PUBLIC_RATE_LIMIT_PER_MINUTE = 60


def utc_now():
    return datetime.now(timezone.utc)


def hash_public_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def issue_public_invoice_link(database, sale: dict, created_by, expires_in_days: int | None):
    token = secrets.token_urlsafe(32)
    now = utc_now()
    expires_at = now + timedelta(days=expires_in_days) if expires_in_days else None
    # Reissuing a link invalidates previously issued links for this same invoice.
    database[PUBLIC_LINK_COLLECTION].update_many(
        {"business_id": sale["business_id"], "sale_id": sale["_id"], "revoked_at": None},
        {"$set": {"revoked_at": now}},
    )
    document = {
        "business_id": sale["business_id"],
        "sale_id": sale["_id"],
        "token_hash": hash_public_token(token),
        "created_by": created_by,
        "created_at": now,
        "expires_at": expires_at,
        "revoked_at": None,
    }
    if sale.get("is_test_data") is True:
        document.update({
            "is_test_data": True,
            "test_run_id": sale.get("test_run_id"),
            "test_data_source": sale.get("test_data_source"),
            "synthetic_data_note": sale.get("synthetic_data_note") or "Synthetic development invoice",
        })
    database[PUBLIC_LINK_COLLECTION].insert_one(document)
    return {"token": token, "path": f"/i/{token}", "expires_at": expires_at}


def revoke_public_invoice_links(database, business_id, sale_id) -> bool:
    result = database[PUBLIC_LINK_COLLECTION].update_many(
        {"business_id": business_id, "sale_id": sale_id, "revoked_at": None},
        {"$set": {"revoked_at": utc_now()}},
    )
    return result.modified_count > 0


def consume_public_invoice_rate_limit(database, client_host: str, secret: str, now=None) -> bool:
    """Atomic per-minute limit, storing only an HMAC of the caller address."""
    instant = now or utc_now()
    minute = instant.strftime("%Y%m%d%H%M")
    address_hash = hmac.new(secret.encode("utf-8"), client_host.encode("utf-8"), hashlib.sha256).hexdigest()
    bucket_id = f"{address_hash}:{minute}"
    bucket = database[PUBLIC_RATE_LIMIT_COLLECTION].find_one_and_update(
        {"_id": bucket_id},
        {
            "$inc": {"count": 1},
            "$setOnInsert": {"expires_at": instant + timedelta(minutes=2)},
        },
        upsert=True,
        return_document=ReturnDocument.AFTER,
    )
    return bool(bucket and bucket.get("count", 0) <= PUBLIC_RATE_LIMIT_PER_MINUTE)


def public_invoice_payload(sale: dict) -> dict:
    """Whitelist issued snapshot and financial fields; never serialize Mongo IDs."""
    business = sale.get("business_snapshot") or {}
    customer = sale.get("customer_snapshot") or {}
    items = []
    for item in sale.get("items", []):
        items.append({
            key: item.get(key)
            for key in (
                "product_name", "sku", "quantity", "unit", "unit_price", "tax_rate",
                "discount_amount", "taxable_value", "tax_amount", "total_amount", "gst_components",
            )
        })
    allowed_business = (
        "business_name", "address", "phone", "email", "gstin", "upi_payee_name", "upi_id",
        "upi_qr_data_uri", "payment_instructions", "logo_data_uri", "authorized_signatory_name",
        "signature_data_uri",
    )
    allowed_customer = ("name", "phone", "address", "gstin")
    return {
        "invoice_number": sale["invoice_number"],
        "invoice_type": sale.get("invoice_type", "invoice"),
        "invoice_issued_at": sale.get("invoice_issued_at", sale["created_at"]),
        "created_at": sale["created_at"],
        "status": sale.get("status", "completed"),
        "payment_status": sale.get("payment_status", "unpaid"),
        "business_snapshot": {key: business.get(key) for key in allowed_business},
        "customer_snapshot": {key: customer.get(key) for key in allowed_customer},
        "customer_name": sale.get("customer_name"),
        "items": items,
        "subtotal": sale.get("subtotal", 0),
        "total_discount": sale.get("total_discount", 0),
        "taxable_value": sale.get("taxable_value", 0),
        "tax_amount": sale.get("tax_amount", 0),
        "total_amount": sale.get("total_amount", 0),
        "amount_paid": sale.get("amount_paid", 0),
        "balance_due": sale.get("balance_due", 0),
        "gst_breakdown_status": sale.get("gst_breakdown_status", "unavailable"),
        "gst_component_totals": sale.get("gst_component_totals"),
        "is_test_data": sale.get("is_test_data") is True,
        "synthetic_data_note": sale.get("synthetic_data_note") if sale.get("is_test_data") is True else None,
    }


def resolve_public_invoice(database, token: str, now=None):
    if not token or len(token) < 32 or len(token) > 128:
        return None
    instant = now or utc_now()
    link = database[PUBLIC_LINK_COLLECTION].find_one({
        "token_hash": hash_public_token(token),
        "revoked_at": None,
        "$or": [{"expires_at": None}, {"expires_at": {"$gt": instant}}],
    })
    if not link:
        return None
    sale = database.sales.find_one({
        "_id": link["sale_id"],
        "business_id": link["business_id"],
    })
    if not sale:
        return None
    return public_invoice_payload(sale)
