
from app.core.database import (
    connect_to_database,
    get_database,
    close_database_connection,
)


def main():
    try:
        connect_to_database()
        db = get_database()

        pipeline = [
            {
                "$group": {
                    "_id": {
                        "business_id": "$business_id",
                        "invoice_number": "$invoice_number",
                    },
                    "count": {"$sum": 1},
                }
            },
            {
                "$match": {
                    "count": {"$gt": 1}
                }
            },
        ]

        duplicates = list(db.sales.aggregate(pipeline))

        print("\nDuplicate invoices:", duplicates)

        if not duplicates:
            print("SUCCESS: No duplicate invoice numbers found.")
        else:
            print("WARNING: Duplicate invoice numbers exist.")

    finally:
        close_database_connection()


if __name__ == "__main__":
    main()
