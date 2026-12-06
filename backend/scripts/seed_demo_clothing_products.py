"""
ARTHIQ Demo Clothing Store - safe product catalogue seeder.

Run from C:\ARTHIQ\backend with the project virtual environment activated.

Commands:
  python scripts/seed_demo_clothing_products.py preview --business-id ... --created-by ...
  python scripts/seed_demo_clothing_products.py seed --business-id ... --created-by ... --confirm

This script:
- Uses the existing product_service.create_product() function.
- Adds only product catalogue records.
- Does NOT create or modify inventory balances, stock movements, purchases, or sales.
- Uses deterministic SKUs and skips products whose SKU already exists.
"""

import argparse
import sys
from pathlib import Path

# When executed as `python scripts/<file>.py`, Python places the scripts
# directory (not the backend project root) at sys.path[0]. Add the backend
# root so imports such as `from app.core.database import ...` resolve.
PROJECT_ROOT = Path(__file__).resolve().parents[1]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

from bson import ObjectId
from pymongo.errors import PyMongoError

from app.core.database import (
    close_database_connection,
    connect_to_database,
    get_database,
)
from app.services.product_service import create_product


BUSINESS_ID_DEFAULT = "6aea388c0858dcd67af9388e"
CREATED_BY_DEFAULT = "6aea388c0858dcd67af9388d"

# Illustrative demo catalogue. These are synthetic catalogue records,
# not real supplier quotes or verified market prices.
PRODUCTS = [
    {
        "name": "Classic Cotton Crew Neck T-Shirt",
        "sku": "DEMO-CLTH-TSH-001",
        "category": "Men's Wear",
        "description": "Demo catalogue item - regular fit cotton crew neck T-shirt.",
        "unit": "pcs",
        "purchase_price": 220.00,
        "selling_price": 399.00,
        "tax_rate": 5.0,
    },
    {
        "name": "Premium Polo T-Shirt",
        "sku": "DEMO-CLTH-TSH-002",
        "category": "Men's Wear",
        "description": "Demo catalogue item - short sleeve polo T-shirt.",
        "unit": "pcs",
        "purchase_price": 340.00,
        "selling_price": 599.00,
        "tax_rate": 5.0,
    },
    {
        "name": "Slim Fit Casual Shirt",
        "sku": "DEMO-CLTH-SHT-001",
        "category": "Men's Wear",
        "description": "Demo catalogue item - slim fit casual button-down shirt.",
        "unit": "pcs",
        "purchase_price": 430.00,
        "selling_price": 799.00,
        "tax_rate": 5.0,
    },
    {
        "name": "Regular Fit Denim Jeans",
        "sku": "DEMO-CLTH-DNM-001",
        "category": "Men's Wear",
        "description": "Demo catalogue item - regular fit denim jeans.",
        "unit": "pcs",
        "purchase_price": 520.00,
        "selling_price": 899.00,
        "tax_rate": 5.0,
    },
    {
        "name": "Women's Cotton Kurti",
        "sku": "DEMO-CLTH-KRT-001",
        "category": "Women's Wear",
        "description": "Demo catalogue item - everyday cotton kurti.",
        "unit": "pcs",
        "purchase_price": 280.00,
        "selling_price": 499.00,
        "tax_rate": 5.0,
    },
    {
        "name": "Women's Printed Top",
        "sku": "DEMO-CLTH-TOP-001",
        "category": "Women's Wear",
        "description": "Demo catalogue item - casual printed top.",
        "unit": "pcs",
        "purchase_price": 310.00,
        "selling_price": 549.00,
        "tax_rate": 5.0,
    },
    {
        "name": "Women's Leggings",
        "sku": "DEMO-CLTH-LGG-001",
        "category": "Women's Wear",
        "description": "Demo catalogue item - stretch cotton leggings.",
        "unit": "pcs",
        "purchase_price": 180.00,
        "selling_price": 349.00,
        "tax_rate": 5.0,
    },
    {
        "name": "Casual Cotton Dress",
        "sku": "DEMO-CLTH-DRS-001",
        "category": "Women's Wear",
        "description": "Demo catalogue item - casual cotton day dress.",
        "unit": "pcs",
        "purchase_price": 560.00,
        "selling_price": 999.00,
        "tax_rate": 5.0,
    },
    {
        "name": "Unisex Cotton Socks Pack",
        "sku": "DEMO-CLTH-ACC-001",
        "category": "Accessories",
        "description": "Demo catalogue item - pack of three cotton socks.",
        "unit": "pack",
        "purchase_price": 95.00,
        "selling_price": 199.00,
        "tax_rate": 5.0,
    },
    {
        "name": "Canvas Casual Cap",
        "sku": "DEMO-CLTH-ACC-002",
        "category": "Accessories",
        "description": "Demo catalogue item - adjustable canvas cap.",
        "unit": "pcs",
        "purchase_price": 140.00,
        "selling_price": 299.00,
        "tax_rate": 5.0,
    },
]


def parse_object_id(value: str, label: str) -> ObjectId:
    if not ObjectId.is_valid(value):
        raise ValueError(f"Invalid {label}: {value}")
    return ObjectId(value)


def validate_context(database, business_id: ObjectId, created_by: ObjectId):
    business = database.businesses.find_one({
        "_id": business_id,
        "is_active": True,
    })
    if not business:
        raise LookupError("Active business was not found.")

    user = database.users.find_one({
        "_id": created_by,
        "is_active": True,
    })
    if not user:
        raise LookupError("Active user was not found.")

    membership = database.business_memberships.find_one({
        "business_id": business_id,
        "user_id": created_by,
        "is_active": True,
        "role": "owner",
    })
    if not membership:
        raise PermissionError(
            "The supplied user is not an active owner of this business."
        )

    return business


def inspect_products(database, business_id: ObjectId):
    existing = list(database.products.find(
        {"business_id": business_id, "is_active": True},
        {
            "name": 1,
            "sku": 1,
            "category": 1,
            "purchase_price": 1,
            "selling_price": 1,
            "tax_rate": 1,
        },
    ).sort("name", 1))

    existing_skus = {
        str(item.get("sku", "")).strip().upper()
        for item in existing
        if item.get("sku")
    }

    print("\nEXISTING ACTIVE PRODUCTS")
    print("-" * 78)
    if not existing:
        print("No active products found.")
    for item in existing:
        print(
            f"{item.get('name', 'Unnamed')} | SKU: {item.get('sku') or '-'} | "
            f"Category: {item.get('category') or '-'} | "
            f"Sell: Rs. {item.get('selling_price', 0)}"
        )

    planned = []
    skipped = []
    for product in PRODUCTS:
        if product["sku"].upper() in existing_skus:
            skipped.append(product)
        else:
            planned.append(product)

    print("\nPROPOSED CATALOGUE ADDITIONS")
    print("-" * 78)
    for item in planned:
        print(
            f"{item['name']} | {item['sku']} | {item['category']} | "
            f"Purchase Rs. {item['purchase_price']:.2f} | "
            f"Selling Rs. {item['selling_price']:.2f} | GST {item['tax_rate']}%"
        )

    if skipped:
        print("\nALREADY PRESENT - WILL SKIP")
        for item in skipped:
            print(f"{item['name']} | {item['sku']}")

    print("-" * 78)
    print(f"Existing active products : {len(existing)}")
    print(f"New products planned     : {len(planned)}")
    print(f"Duplicate SKUs skipped   : {len(skipped)}")
    print("Inventory changes       : NONE")
    return planned


def seed_products(database, business_id: ObjectId, created_by: ObjectId, planned):
    inserted = []
    for item in planned:
        # Recheck SKU immediately before insert; product_service also performs
        # duplicate validation and MongoDB unique indexes remain authoritative.
        if database.products.find_one({
            "business_id": business_id,
            "sku": item["sku"],
            "is_active": True,
        }):
            print(f"SKIP (SKU now exists): {item['sku']}")
            continue

        created = create_product(
            database=database,
            business_id=business_id,
            created_by=created_by,
            data=item,
        )
        inserted.append(created)
        print(
            f"CREATED: {created['name']} | SKU: {created['sku']} | "
            f"Product ID: {created['id']}"
        )

    print("\nSEED SUMMARY")
    print("-" * 50)
    print(f"Products inserted: {len(inserted)}")
    print("Inventory balances created: 0")
    print("Inventory movements created: 0")
    print("Sales invoices created: 0")
    return inserted


def main():
    parser = argparse.ArgumentParser(
        description="Safely seed demo clothing products for ARTHIQ."
    )
    parser.add_argument("action", choices=["preview", "seed"])
    parser.add_argument("--business-id", default=BUSINESS_ID_DEFAULT)
    parser.add_argument("--created-by", default=CREATED_BY_DEFAULT)
    parser.add_argument("--confirm", action="store_true")
    args = parser.parse_args()

    if args.action == "seed" and not args.confirm:
        parser.error("seed requires --confirm")

    business_id = parse_object_id(args.business_id, "business ID")
    created_by = parse_object_id(args.created_by, "created-by user ID")

    try:
        connect_to_database()
        database = get_database()
        business = validate_context(database, business_id, created_by)

        print("\nARTHIQ DEMO CLOTHING CATALOGUE")
        print("=" * 78)
        print(f"Business: {business.get('business_name', str(business_id))}")
        print(f"Business ID: {business_id}")
        print(f"Created by: {created_by}")
        print("Record type: Synthetic demo product catalogue")

        planned = inspect_products(database, business_id)

        if args.action == "preview":
            print("\nPREVIEW ONLY - no product records were written.")
            return

        if not planned:
            print("\nNothing to insert. All planned SKUs already exist.")
            return

        inserted = seed_products(database, business_id, created_by, planned)
        print("\nCatalogue seeding completed.")
        print("Note: product records are synthetic demo catalogue data.")
        print("No stock quantities have been assumed or added.")

    except (ValueError, LookupError, PermissionError, PyMongoError) as error:
        print(f"\nERROR: {error}")
        raise SystemExit(1)
    finally:
        close_database_connection()


if __name__ == "__main__":
    main()
