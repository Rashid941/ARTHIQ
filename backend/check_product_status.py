
from pymongo import MongoClient
from urllib.parse import urlsplit
from app.core.config import settings

uri = settings.MONGODB_URL
parsed = urlsplit(uri)

print("DATABASE:", settings.DATABASE_NAME)
print("MONGODB HOST:", parsed.hostname)

client = MongoClient(
    uri,
    serverSelectionTimeoutMS=15000
)

try:
    print("PING:", client.admin.command("ping"))

    db = client[settings.DATABASE_NAME]

    print("PRODUCT COUNT:", db.products.count_documents({}))

    print("\nRECENT PRODUCT IDs:")

    for product in db.products.find(
        {},
        {"name": 1, "sku": 1}
    ).limit(10):
        print({
            "id": str(product["_id"]),
            "name": product.get("name"),
            "sku": product.get("sku"),
        })

finally:
    client.close()
