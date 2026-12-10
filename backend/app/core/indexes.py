
from pymongo import ASCENDING, DESCENDING


# Collections and their initial indexes.
# All business-owned records must include business_id.

INDEX_DEFINITIONS = {
    "businesses": [
        ([("created_at", DESCENDING)], {}),
    ],

    "users": [
        ([("email_normalized", ASCENDING)], {"unique": True}),
        (
            [("phone", ASCENDING)],
            {
                "unique": True,
                "name": "uniq_user_phone_e164",
                "partialFilterExpression": {"phone": {"$type": "string"}},
            },
        ),
    ],

    "auth_sessions": [
        ([ ("refresh_token_hash", ASCENDING) ], {"unique": True, "name": "uniq_auth_refresh_hash"}),
        ([ ("user_id", ASCENDING), ("expires_at", DESCENDING) ], {"name": "auth_sessions_by_user_expiry"}),
    ],

    "auth_otp_challenges": [
        ([ ("destination_key", ASCENDING), ("purpose", ASCENDING), ("created_at", DESCENDING) ], {"name": "otp_throttle_by_destination"}),
        ([ ("source_key", ASCENDING), ("created_at", DESCENDING) ], {"name": "otp_throttle_by_source"}),
        ([ ("expires_at", ASCENDING) ], {"expireAfterSeconds": 86400, "name": "auth_otp_expiry_ttl"}),
    ],

    "auth_otp_rate_limit_slots": [
        (
            [("namespace", ASCENDING), ("slot_index", ASCENDING), ("expires_at", ASCENDING)],
            {"name": "auth_otp_rate_limit_slots_by_namespace"},
        ),
        ([("expires_at", ASCENDING)], {"expireAfterSeconds": 0, "name": "auth_otp_rate_limit_slot_ttl"}),
    ],

    "phone_verification_proofs": [
        ([ ("token_hash", ASCENDING) ], {"unique": True, "name": "uniq_phone_verification_proof"}),
        ([ ("expires_at", ASCENDING) ], {"expireAfterSeconds": 86400, "name": "phone_verification_proof_ttl"}),
    ],

    "business_memberships": [
        (
            [
                ("business_id", ASCENDING),
                ("user_id", ASCENDING),
            ],
            {"unique": True},
        ),
        ([("user_id", ASCENDING)], {}),
    ],

    "products": [
        (
            [
                ("business_id", ASCENDING),
                ("name", ASCENDING),
            ],
            {},
        ),
        (
            [
                ("business_id", ASCENDING),
                ("sku", ASCENDING),
            ],
            {},
        ),
        (
            [
                ("business_id", ASCENDING),
                ("is_active", ASCENDING),
            ],
            {},
        ),
        (
            [
                ("business_id", ASCENDING),
                ("is_active", ASCENDING),
                ("sku", ASCENDING),
            ],
            {
                "unique": True,
                "name": "uniq_active_sku_per_business",
                "partialFilterExpression": {
                    "is_active": True,
                    "sku": {
                        "$type": "string",
                        "$gt": "",
                    },
                },
            },
        ),
        (
            [
                ("business_id", ASCENDING),
                ("is_active", ASCENDING),
                ("barcode", ASCENDING),
            ],
            {
                "unique": True,
                "name": "uniq_active_barcode_per_business",
                "partialFilterExpression": {
                    "is_active": True,
                    "barcode": {
                        "$type": "string",
                        "$gt": "",
                    },
                },
            },
        ),
    ],

    "customers": [
        ([("business_id", ASCENDING), ("name", ASCENDING)], {}),
        ([("business_id", ASCENDING), ("phone", ASCENDING)], {}),
    ],

    "suppliers": [
        ([("business_id", ASCENDING), ("name", ASCENDING)], {}),
    ],

    # ================================================
    # SALES AND INVOICES
    # ================================================

    "sales": [
        (
            [("business_id", ASCENDING), ("created_at", DESCENDING)],
            {},
        ),
        (
            [("business_id", ASCENDING), ("invoice_number", ASCENDING)],
            {
                "unique": True,
                "name": "uniq_invoice_number_per_business",
            },
        ),
    ],

    "payment_transactions": [
        (
            [("business_id", ASCENDING), ("idempotency_key", ASCENDING)],
            {"unique": True, "name": "uniq_payment_idempotency_per_business"},
        ),
        (
            [("business_id", ASCENDING), ("sale_id", ASCENDING), ("created_at", ASCENDING)],
            {"name": "payments_by_invoice_timeline"},
        ),
    ],

    "sale_returns": [
        (
            [("business_id", ASCENDING), ("idempotency_key", ASCENDING)],
            {
                "unique": True,
                "name": "uniq_sale_return_idempotency_per_business",
                "partialFilterExpression": {"idempotency_key": {"$type": "string"}},
            },
        ),
        (
            [("business_id", ASCENDING), ("sale_id", ASCENDING), ("created_at", ASCENDING)],
            {"name": "returns_by_invoice_timeline"},
        ),
    ],

    # ================================================
    # INVOICE COUNTERS
    # ================================================

    "invoice_counters": [
        (
            [("business_id", ASCENDING)],
            {
                "unique": True,
                "name": "uniq_invoice_counter_per_business",
            },
        ),
    ],

    "purchases": [
        ([("business_id", ASCENDING), ("created_at", DESCENDING)], {}),
    ],

    # ================================================
    # INVENTORY BALANCES
    # ================================================

    "inventory_balances": [
        (
            [
                ("business_id", ASCENDING),
                ("product_id", ASCENDING),
            ],
            {
                "unique": True,
                "name": "uniq_inventory_balance_per_product",
            },
        ),
        (
            [
                ("business_id", ASCENDING),
                ("quantity", ASCENDING),
            ],
            {},
        ),
        (
            [
                ("business_id", ASCENDING),
                ("product_name", ASCENDING),
            ],
            {},
        ),
    ],

    # ================================================
    # INVENTORY MOVEMENTS
    # ================================================

    "inventory_movements": [
        (
            [
                ("business_id", ASCENDING),
                ("product_id", ASCENDING),
                ("created_at", DESCENDING),
            ],
            {},
        ),
        (
            [
                ("business_id", ASCENDING),
                ("movement_type", ASCENDING),
                ("created_at", DESCENDING),
            ],
            {},
        ),
        (
            [
                ("business_id", ASCENDING),
                ("created_at", DESCENDING),
            ],
            {},
        ),
    ],

    "transactions": [
        ([("business_id", ASCENDING), ("created_at", DESCENDING)], {}),
        ([("business_id", ASCENDING), ("transaction_type", ASCENDING)], {}),
    ],

    "import_jobs": [
        ([("business_id", ASCENDING), ("created_at", DESCENDING)], {}),
    ],

    "audit_logs": [
        ([("business_id", ASCENDING), ("created_at", DESCENDING)], {}),
    ],

    "staff_invitations": [
        ([("token_hash", ASCENDING)], {"unique": True}),
        (
            [
                ("business_id", ASCENDING),
                ("email_normalized", ASCENDING),
                ("status", ASCENDING),
            ],
            {},
        ),
        ([("expires_at", ASCENDING)], {}),
    ],

    "public_invoice_links": [
        ([ ("token_hash", ASCENDING) ], {"unique": True, "name": "uniq_public_invoice_token_hash"}),
        ([ ("business_id", ASCENDING), ("sale_id", ASCENDING), ("revoked_at", ASCENDING) ], {}),
    ],

    "public_invoice_rate_limits": [
        ([ ("expires_at", ASCENDING) ], {"expireAfterSeconds": 0, "name": "public_invoice_rate_limit_ttl"}),
    ],
}


def create_database_indexes(database):
    """Create database indexes safely during application startup."""

    for collection_name, indexes in INDEX_DEFINITIONS.items():
        collection = database[collection_name]

        for keys, options in indexes:
            collection.create_index(keys, **options)

    print("ARTHIQ: Database indexes created successfully.")
