
from pymongo import MongoClient
from app.core.config import settings


def main():
    client = MongoClient(
        settings.MONGODB_URL,
        serverSelectionTimeoutMS=15000,
    )

    try:
        client.admin.command("ping")
        print("MongoDB connection successful.")

        database = client[settings.DATABASE_NAME]
        products = database.products

        checks = {
            "SKU": [
                {
                    "$match": {
                        "is_active": True,
                        "sku": {
                            "$type": "string",
                            "$ne": "",
                        },
                    }
                },
                {
                    "$group": {
                        "_id": {
                            "business_id": "$business_id",
                            "sku": "$sku",
                        },
                        "count": {"$sum": 1},
                        "products": {"$push": "$name"},
                    }
                },
                {"$match": {"count": {"$gt": 1}}},
            ],
            "BARCODE": [
                {
                    "$match": {
                        "is_active": True,
                        "barcode": {
                            "$type": "string",
                            "$ne": "",
                        },
                    }
                },
                {
                    "$group": {
                        "_id": {
                            "business_id": "$business_id",
                            "barcode": "$barcode",
                        },
                        "count": {"$sum": 1},
                        "products": {"$push": "$name"},
                    }
                },
                {"$match": {"count": {"$gt": 1}}},
            ],
        }

        for identifier, pipeline in checks.items():
            print(f"\n--- {identifier} DUPLICATE CHECK ---")

            duplicates = list(products.aggregate(pipeline))

            if not duplicates:
                print("No duplicates found.")
            else:
                for item in duplicates:
                    print(item)

        print("\nDuplicate check completed.")

    finally:
        client.close()


if __name__ == "__main__":
    main()
