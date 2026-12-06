from bson import ObjectId
from bson.errors import InvalidId


def validate_business_id(business_id: str) -> ObjectId:
    """
    Convert and validate a business ID.

    Business IDs are stored as MongoDB ObjectIds.
    """

    try:
        return ObjectId(business_id)

    except (InvalidId, TypeError):
        raise ValueError("Invalid business ID.")


def business_filter(business_id: str) -> dict:
    """
    Generate a mandatory business-level query filter.
    """

    validated_id = validate_business_id(business_id)

    return {
        "business_id": validated_id
    }