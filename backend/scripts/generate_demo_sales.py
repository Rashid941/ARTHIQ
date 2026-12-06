"""
ARTHIQ synthetic sales data generator.

Development utility only. It writes explicitly tagged synthetic documents
to the existing `sales` collection and does not call create_sale(), modify
inventory, create inventory movements, or create audit logs.

Run from C:\ARTHIQ\backend with the project virtual environment activated.

Examples:
    python scripts/generate_demo_sales.py preview --business-id <ID> --created-by <USER_ID>
    python scripts/generate_demo_sales.py generate --business-id <ID> --created-by <USER_ID> --confirm
    python scripts/generate_demo_sales.py verify --business-id <ID> --test-run-id <RUN_ID>
    python scripts/generate_demo_sales.py cleanup --business-id <ID> --test-run-id <RUN_ID> --confirm
"""

from __future__ import annotations

import argparse
import random
import sys
import uuid
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from pathlib import Path
from zoneinfo import ZoneInfo

from bson import ObjectId
from pymongo.errors import PyMongoError

# Make `app.*` imports work when this script is launched from the backend root.
BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.core.database import connect_to_database, get_database, close_database_connection
from app.services.invoice_service import generate_invoice_number
from app.services.sales_service import calculate_sale_totals, money


INDIA_TZ = ZoneInfo("Asia/Kolkata")
DEFAULT_RUN_ID = "arthiq_demo_sales_" + datetime.now(INDIA_TZ).strftime("%Y%m%d_%H%M%S")
SOURCE_TAG = "development_seed"
DAYS_TO_GENERATE = 30
SEED = 20261117


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


def as_object_id(value: str, label: str) -> ObjectId:
    if not ObjectId.is_valid(value):
        raise ValueError(f"Invalid {label}: {value}")
    return ObjectId(value)


def local_day_start_utc(day: date) -> datetime:
    return datetime.combine(day, time.min, tzinfo=INDIA_TZ).astimezone(timezone.utc)


def build_plan(database, business_id: ObjectId, created_by: ObjectId, run_id: str):
    products = list(
        database.products.find(
            {"business_id": business_id, "is_active": True}
        ).sort("_id", 1)
    )

    if not products:
        raise RuntimeError("No active products found for this business.")

    # Require usable prices and tax rates; don't invent product records.
    usable_products = []
    for product in products:
        try:
            selling_price = money(product.get("selling_price"))
            tax_rate = Decimal(str(product.get("tax_rate", 0)))
        except Exception:
            continue

        if selling_price > 0 and Decimal("0") <= tax_rate <= Decimal("100"):
            usable_products.append(product)

    if not usable_products:
        raise RuntimeError(
            "No active products have a valid positive selling_price and tax_rate."
        )

    today = datetime.now(INDIA_TZ).date()
    first_day = today - timedelta(days=DAYS_TO_GENERATE - 1)
    rng = random.Random(SEED)

    planned = []
    for offset in range(DAYS_TO_GENERATE):
        day = first_day + timedelta(days=offset)

        # Small daily variation. Today's count is not hardcoded to the
        # visual reference; it is derived from this deterministic seed.
        invoice_count = rng.randint(2, 5)
        if day == today:
            invoice_count = 4

        for invoice_index in range(invoice_count):
            product = rng.choice(usable_products)
            quantity = rng.choice([1, 1, 1, 2, 2, 3])
            unit_price = money(product["selling_price"])
            tax_rate = Decimal(str(product.get("tax_rate", 0)))
            gross_amount = money(unit_price * Decimal(quantity))

            item = {
                "product_id": product["_id"],
                "product_name": product["name"],
                "sku": product.get("sku"),
                "quantity": float(quantity),
                "unit": product.get("unit", "pcs"),
                "unit_price": float(unit_price),
                "purchase_price": float(money(product.get("purchase_price") or 0)),
                "tax_rate": float(tax_rate),
                "gross_amount": gross_amount,
                "discount_amount": Decimal("0.00"),
                "invoice_discount_allocated": Decimal("0.00"),
                "taxable_value": Decimal("0.00"),
                "tax_amount": Decimal("0.00"),
                "total_amount": Decimal("0.00"),
            }

            calculated_items = [item]
            totals = calculate_sale_totals(
                calculated_items,
                Decimal("0.00"),
            )
            total_amount = totals["total_amount"]

            # All generated demo invoices are fully paid, so the dashboard's
            # settled-invoice count is meaningful and balances reconcile.
            payment_method = rng.choice(["cash", "upi", "bank_transfer"])
            amount_paid = total_amount
            balance_due = money(total_amount - amount_paid)

            # Spread invoice timestamps through the local business day.
            minute_of_day = rng.randint(9 * 60, 21 * 60 + 30)
            local_created = datetime.combine(
                day, time.min, tzinfo=INDIA_TZ
            ) + timedelta(minutes=minute_of_day, seconds=invoice_index * 17)
            created_at = local_created.astimezone(timezone.utc)

            planned.append(
                {
                    "business_id": business_id,
                    "created_by": created_by,
                    "created_at": created_at,
                    "items": calculated_items,
                    "totals": totals,
                    "total_amount": total_amount,
                    "amount_paid": amount_paid,
                    "balance_due": balance_due,
                    "payment_method": payment_method,
                    "run_id": run_id,
                }
            )

    return {
        "products": usable_products,
        "planned": planned,
        "first_day": first_day,
        "last_day": today,
    }


def print_preview(plan, business_id: ObjectId, run_id: str) -> None:
    planned = plan["planned"]
    today = datetime.now(INDIA_TZ).date()
    today_records = [
        row for row in planned
        if row["created_at"].astimezone(INDIA_TZ).date() == today
    ]

    today_total = sum(
        (row["total_amount"] for row in today_records),
        Decimal("0.00"),
    )
    overall_total = sum(
        (row["total_amount"] for row in planned),
        Decimal("0.00"),
    )

    print("\nARTHIQ SYNTHETIC SALES PREVIEW")
    print("-" * 48)
    print(f"Business ID       : {business_id}")
    print(f"Test run ID       : {run_id}")
    print(f"Active products   : {len(plan['products'])}")
    print(f"Date range        : {plan['first_day']} to {plan['last_day']}")
    print(f"Planned invoices  : {len(planned)}")
    print(f"Today's invoices  : {len(today_records)}")
    print(f"Today's sales     : Rs. {today_total:,.2f}")
    print(f"30-day sales      : Rs. {overall_total:,.2f}")
    print("\nNo database records have been written.")
    print("Note: amounts are calculated from actual active product prices.")
    print("They are not forced to match illustrative UI targets.")


def make_sale_document(database, row, invoice_number: str):
    saved_items = []
    for item in row["items"]:
        saved_items.append(
            {
                "product_id": str(item["product_id"]),
                "product_name": item["product_name"],
                "sku": item.get("sku"),
                "quantity": item["quantity"],
                "returned_quantity": 0.0,
                "unit": item["unit"],
                "unit_price": item["unit_price"],
                "tax_rate": item["tax_rate"],
                "gross_amount": float(item["gross_amount"]),
                "discount_amount": float(item["discount_amount"]),
                "taxable_value": float(item["taxable_value"]),
                "tax_amount": float(item["tax_amount"]),
                "total_amount": float(item["total_amount"]),
                "purchase_price": item["purchase_price"],
            }
        )

    totals = row["totals"]
    now = utc_now()
    sale_id = ObjectId()

    return {
        "_id": sale_id,
        "business_id": row["business_id"],
        "invoice_number": invoice_number,
        "customer_id": None,
        "customer_name": "ARTHIQ Demo Customer",
        "items": saved_items,
        "subtotal": float(totals["subtotal"]),
        "item_discount": float(totals["item_discount"]),
        "invoice_discount": float(totals["invoice_discount"]),
        "total_discount": float(totals["total_discount"]),
        "taxable_value": float(totals["taxable_value"]),
        "tax_amount": float(totals["tax_amount"]),
        "total_amount": float(row["total_amount"]),
        "amount_paid": float(row["amount_paid"]),
        "balance_due": float(row["balance_due"]),
        "total_returned_amount": 0.0,
        "refund_due": 0.0,
        "return_count": 0,
        "payment_method": row["payment_method"],
        "payment_status": "paid",
        "status": "completed",
        "notes": f"SYNTHETIC TEST DATA | run_id={row['run_id']}",
        "created_by": row["created_by"],
        "created_at": row["created_at"],
        "updated_at": now,
        "is_test_data": True,
        "test_run_id": row["run_id"],
        "test_data_source": SOURCE_TAG,
    }


def generate(database, business_id, created_by, run_id, plan):
    if database.sales.find_one(
        {"business_id": business_id, "test_run_id": run_id}
    ):
        raise RuntimeError(
            f"Test run '{run_id}' already exists. Use a new run ID or verify it."
        )

    inserted_ids = []
    try:
        with database.client.start_session() as session:
            with session.start_transaction():
                # Recheck within the transaction before inserting.
                if database.sales.find_one(
                    {"business_id": business_id, "test_run_id": run_id},
                    session=session,
                ):
                    raise RuntimeError(f"Test run '{run_id}' already exists.")

                for row in plan["planned"]:
                    invoice_number = generate_invoice_number(
                        database=database,
                        business_id=business_id,
                        session=session,
                    )
                    document = make_sale_document(database, row, invoice_number)
                    database.sales.insert_one(document, session=session)
                    inserted_ids.append(document["_id"])

    except Exception:
        # Transaction rollback should remove all inserts and counter increments.
        raise

    print(f"Generated {len(inserted_ids)} synthetic invoices.")
    print(f"Business ID : {business_id}")
    print(f"Test run ID : {run_id}")
    print("Inventory balances and inventory movements were not modified.")
    print("No audit log entries were created by this development utility.")


def verify(database, business_id, run_id):
    query = {
        "business_id": business_id,
        "test_run_id": run_id,
        "is_test_data": True,
        "status": "completed",
    }
    records = list(database.sales.find(query).sort("created_at", 1))

    if not records:
        print("No matching synthetic invoices found.")
        return

    total_sales = sum(float(item.get("total_amount", 0)) for item in records)
    total_gst = sum(float(item.get("tax_amount", 0)) for item in records)
    total_paid = sum(float(item.get("amount_paid", 0)) for item in records)
    outstanding = sum(float(item.get("balance_due", 0)) for item in records)

    print("\nSYNTHETIC DATA VERIFICATION")
    print("-" * 48)
    print(f"Invoice count : {len(records)}")
    print(f"Gross sales   : Rs. {total_sales:,.2f}")
    print(f"GST           : Rs. {total_gst:,.2f}")
    print(f"Paid          : Rs. {total_paid:,.2f}")
    print(f"Outstanding   : Rs. {outstanding:,.2f}")
    print("All records are tagged with is_test_data=True.")


def cleanup(database, business_id, run_id):
    query = {
        "business_id": business_id,
        "test_run_id": run_id,
        "is_test_data": True,
        "test_data_source": SOURCE_TAG,
    }
    count = database.sales.count_documents(query)

    if count == 0:
        print("No matching synthetic records found. Nothing deleted.")
        return

    with database.client.start_session() as session:
        with session.start_transaction():
            result = database.sales.delete_many(query, session=session)

    print(f"Deleted {result.deleted_count} synthetic invoices.")
    print("No genuine invoices or inventory records were targeted.")


def parse_args():
    parser = argparse.ArgumentParser(
        description="Generate and manage ARTHIQ synthetic sales test data."
    )
    subparsers = parser.add_subparsers(dest="command", required=True)

    for command in ("preview", "generate"):
        sub = subparsers.add_parser(command)
        sub.add_argument("--business-id", required=True)
        sub.add_argument("--created-by", required=True)
        sub.add_argument("--test-run-id", default=DEFAULT_RUN_ID)
        if command == "generate":
            sub.add_argument(
                "--confirm",
                action="store_true",
                help="Required explicit confirmation before MongoDB writes.",
            )

    for command in ("verify", "cleanup"):
        sub = subparsers.add_parser(command)
        sub.add_argument("--business-id", required=True)
        sub.add_argument("--test-run-id", required=True)
        if command == "cleanup":
            sub.add_argument(
                "--confirm",
                action="store_true",
                help="Required explicit confirmation before deletion.",
            )

    return parser.parse_args()


def main():
    args = parse_args()
    business_id = as_object_id(args.business_id, "business ID")
    run_id = args.test_run_id.strip()

    if not run_id or len(run_id) > 100:
        raise ValueError("test-run-id must contain 1 to 100 characters.")

    if args.command in ("preview", "generate"):
        created_by = as_object_id(args.created_by, "created-by user ID")

    if args.command == "generate" and not args.confirm:
        raise RuntimeError("Generation blocked. Re-run with --confirm.")

    if args.command == "cleanup" and not args.confirm:
        raise RuntimeError("Cleanup blocked. Re-run with --confirm.")

    connect_to_database()
    try:
        database = get_database()

        if args.command in ("preview", "generate"):
            plan = build_plan(database, business_id, created_by, run_id)
            print_preview(plan, business_id, run_id)

            if args.command == "generate":
                generate(database, business_id, created_by, run_id, plan)

        elif args.command == "verify":
            verify(database, business_id, run_id)

        elif args.command == "cleanup":
            cleanup(database, business_id, run_id)

    finally:
        close_database_connection()


if __name__ == "__main__":
    try:
        main()
    except (ValueError, LookupError, RuntimeError, PyMongoError) as error:
        print(f"\nERROR: {error}", file=sys.stderr)
        raise SystemExit(1)
