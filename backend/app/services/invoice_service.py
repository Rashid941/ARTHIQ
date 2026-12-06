
from datetime import datetime, timezone

from bson import ObjectId
from pymongo import ReturnDocument


def utc_now():
    return datetime.now(timezone.utc)


def generate_invoice_number(
    database,
    business_id: ObjectId,
    session,
    prefix: str = "INV",
):
    """
    Generate a sequential invoice number for one business.

    Must be called inside the active MongoDB transaction.
    """

    if not isinstance(business_id, ObjectId):
        raise ValueError("Invalid business ID.")

    counter = database.invoice_counters.find_one_and_update(
        {"business_id": business_id},
        {
            "$inc": {"sequence": 1},
            "$set": {"updated_at": utc_now()},
            "$setOnInsert": {
                "created_at": utc_now(),
            },
        },
        upsert=True,
        return_document=ReturnDocument.AFTER,
        session=session,
    )

    if not counter:
        raise RuntimeError("Unable to generate invoice number.")

    sequence = counter["sequence"]

    return f"{prefix}-{sequence:06d}"
