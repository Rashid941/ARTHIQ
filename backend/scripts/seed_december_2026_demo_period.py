"""Idempotently seed reconciled December 1–5 demo activity in ARTHIQ's demo shop.

Preview is the default. Pass --apply to write. This script refuses to run unless
the configured database is arthiq_db, DEBUG is enabled, the exact demo business
and its active owner are present, and every existing sale for that business is
already tagged as test data. It never changes records in another business.
"""

from __future__ import annotations

import argparse
from datetime import datetime, timezone
from decimal import Decimal
from zoneinfo import ZoneInfo

from bson import ObjectId
from pymongo import MongoClient

from app.core.config import settings
from app.schemas.customer import CustomerCreateRequest
from app.schemas.sales import PlaceOfSupplyEvidence, SaleCreateRequest, SaleReturnRequest
from app.services.customer_service import create_customer
from app.services.sales_service import create_sale, process_sale_return


EXPECTED_DATABASE = "arthiq_db"
DEMO_BUSINESS_ID = ObjectId("6aea388c0858dcd67af9388e")
DEMO_BUSINESS_NAME = "ARTHIQ Demo Clothing Store"
DEMO_CUSTOMER_NAME = "December Demo Customer 01"
RUN_ID = "arthiq_demo_period_dec2026_through_05"
SOURCE = "arthiq_dashboard_integration"
TIME_ZONE = ZoneInfo("Asia/Kolkata")
SYNTHETIC_NOTE = (
    "Synthetic ARTHIQ demo invoice for December workflow validation; "
    "not a genuine customer transaction or observed business result."
)
GST_SCENARIO_NOTE = (
    "Illustrative same-state test scenario only; not verified tax or delivery evidence."
)

PLAN = (
    {"day": 1, "quantity": 1, "amount_paid": 599.00, "payment_method": "cash"},
    {"day": 2, "quantity": 1, "amount_paid": 599.00, "payment_method": "cash"},
    {"day": 3, "quantity": 1, "amount_paid": 0.00, "payment_method": "credit"},
    {"day": 4, "quantity": 1, "amount_paid": 299.50, "payment_method": "upi"},
    {"day": 5, "quantity": 2, "amount_paid": 1198.00, "payment_method": "cash"},
)


def to_decimal(value) -> Decimal:
    if hasattr(value, "to_decimal"):
        return value.to_decimal()
    return Decimal(str(value or 0))


def inventory_quantity(database, product_id: ObjectId) -> float:
    balance = database.inventory_balances.find_one({
        "business_id": DEMO_BUSINESS_ID,
        "product_id": product_id,
    })
    if not balance:
        raise RuntimeError("The demo product has no inventory balance; seed stopped.")
    return float(balance["quantity"])


def preflight(database):
    if not settings.DEBUG:
        raise RuntimeError("DEBUG must be enabled before creating demo records.")
    if settings.DATABASE_NAME != EXPECTED_DATABASE:
        raise RuntimeError(f"Expected isolated demo database {EXPECTED_DATABASE}; no writes made.")

    business = database.businesses.find_one({"_id": DEMO_BUSINESS_ID, "is_active": True})
    if not business or business.get("business_name") != DEMO_BUSINESS_NAME:
        raise RuntimeError("The exact active demo business was not verified; no writes made.")

    owner_memberships = list(database.business_memberships.find({
        "business_id": DEMO_BUSINESS_ID,
        "role": "owner",
        "$or": [
            {"status": "active"},
            {"status": {"$exists": False}, "is_active": True},
        ],
    }))
    if len(owner_memberships) != 1:
        raise RuntimeError("Expected exactly one active demo owner; no writes made.")
    owner = database.users.find_one({"_id": owner_memberships[0]["user_id"], "is_active": True})
    if not owner:
        raise RuntimeError("The demo owner account was not active; no writes made.")

    untagged_sales = database.sales.count_documents({
        "business_id": DEMO_BUSINESS_ID,
        "is_test_data": {"$ne": True},
    })
    if untagged_sales:
        raise RuntimeError("The demo business has untagged sales; no writes made.")

    products = list(database.products.find({
        "business_id": DEMO_BUSINESS_ID,
        "name": "Cotton Shirt",
        "is_active": True,
    }))
    if len(products) != 1:
        raise RuntimeError("Expected one active Cotton Shirt demo product; no writes made.")
    product = products[0]
    current_stock = inventory_quantity(database, product["_id"])

    customers = list(database.customers.find({
        "business_id": DEMO_BUSINESS_ID,
        "name": DEMO_CUSTOMER_NAME,
    }))
    if len(customers) > 1:
        raise RuntimeError("Multiple customers match the December seed customer; no writes made.")
    customer = customers[0] if customers else None
    if customer and (customer.get("test_run_id") != RUN_ID or customer.get("is_test_data") is not True):
        raise RuntimeError("The December seed customer is not tagged as this run; no writes made.")

    run_sales = list(database.sales.find({
        "business_id": DEMO_BUSINESS_ID,
        "customer_id": customer["_id"] if customer else None,
        "test_run_id": RUN_ID,
    }).sort("invoice_number", 1)) if customer else []
    if len(run_sales) > len(PLAN):
        raise RuntimeError("More seed invoices exist than this plan allows; no writes made.")

    prepared = []
    for index, entry in enumerate(PLAN):
        customer_name = DEMO_CUSTOMER_NAME
        sale = run_sales[index] if index < len(run_sales) else None
        if sale:
            line_items = sale.get("items") or []
            if (
                sale.get("is_test_data") is not True
                or len(line_items) != 1
                or float(line_items[0].get("quantity", 0)) != entry["quantity"]
                or float(sale.get("amount_paid", 0)) != entry["amount_paid"]
                or sale.get("payment_method") != entry["payment_method"]
            ):
                raise RuntimeError(f"Existing seed invoice {sale.get('invoice_number')} does not match its planned entry; no writes made.")

        return_row = None
        if sale and entry["day"] == 5:
            return_row = database.sale_returns.find_one({
                "business_id": DEMO_BUSINESS_ID,
                "sale_id": sale["_id"],
                "test_run_id": RUN_ID,
            })
            if return_row and return_row.get("is_test_data") is not True:
                raise RuntimeError("The planned return is not tagged as demo data; no writes made.")

        prepared.append({**entry, "customer_name": customer_name, "customer": customer, "sale": sale, "return": return_row})

    pending_stock_out = sum(row["quantity"] for row in prepared if row["sale"] is None)
    pending_return_stock_in = sum(
        1 for row in prepared if row["day"] == 5 and row["sale"] and row["return"] is None
    )
    if current_stock < pending_stock_out:
        raise RuntimeError("Insufficient demo inventory for the missing seed invoices; no writes made.")

    return {
        "business": business,
        "owner_id": owner["_id"],
        "product": product,
        "stock_before": current_stock,
        "stock_expected_after": current_stock - pending_stock_out + pending_return_stock_in,
        "rows": prepared,
    }


def seed(database, state):
    product = state["product"]
    owner_id = state["owner_id"]
    sales = []
    returns = []

    for row in state["rows"]:
        created_at = datetime(2026, 12, row["day"], 12, 0, tzinfo=TIME_ZONE)
        customer = row["customer"]
        if customer is None:
            customer = create_customer(
                database,
                DEMO_BUSINESS_ID,
                owner_id,
                CustomerCreateRequest(
                    name=row["customer_name"],
                    phone=None,
                    is_test_data=True,
                    test_run_id=RUN_ID,
                    test_data_source=SOURCE,
                    synthetic_data_note=SYNTHETIC_NOTE,
                ),
                test_data_enabled=True,
            )
            customer_id = ObjectId(customer["id"])
        else:
            customer_id = customer["_id"]

        sale = row["sale"]
        if sale is None:
            sale = create_sale(
                database,
                DEMO_BUSINESS_ID,
                owner_id,
                SaleCreateRequest(
                    customer_id=str(customer_id),
                    items=[{"product_id": str(product["_id"]), "quantity": row["quantity"]}],
                    payment_method=row["payment_method"],
                    amount_paid=row["amount_paid"],
                    is_test_data=True,
                    test_run_id=RUN_ID,
                    test_data_source=SOURCE,
                    synthetic_data_note=SYNTHETIC_NOTE,
                    synthetic_created_at=created_at,
                    synthetic_supplier_state_code="27",
                    place_of_supply_state_code="27",
                    place_of_supply_basis="no_movement_delivery_location",
                    place_of_supply_evidence=PlaceOfSupplyEvidence(
                        movement_involved=False,
                        goods_location_at_delivery_state_code="27",
                        evidence_source="synthetic_scenario",
                        synthetic_scenario_note=GST_SCENARIO_NOTE,
                    ),
                    gst_supply_classification="ordinary_domestic_goods",
                ),
                created_at_override=created_at,
            )
            sale_id = ObjectId(sale["id"])
        else:
            sale_id = sale["_id"]

        align_seed_invoice_timestamps(database, sale_id, created_at)

        sales.append(sale_id)
        if row["day"] == 5:
            existing_return = row["return"]
            if existing_return is None:
                returned = process_sale_return(
                    database,
                    DEMO_BUSINESS_ID,
                    sale_id,
                    owner_id,
                    SaleReturnRequest(
                        items=[{"product_id": str(product["_id"]), "quantity": 1}],
                        reason="Synthetic partial return for December ledger workflow validation.",
                    ),
                    idempotency_key=f"{RUN_ID}:return:{sale_id}",
                )
                returns.append(ObjectId(returned["id"]))
            else:
                returns.append(existing_return["_id"])

    return sales, returns


def align_seed_invoice_timestamps(database, sale_id, created_at):
    owned_sale = {
        "_id": sale_id,
        "business_id": DEMO_BUSINESS_ID,
        "test_run_id": RUN_ID,
        "is_test_data": True,
    }
    sale = database.sales.find_one(owned_sale)
    if not sale:
        raise RuntimeError("A tagged seed invoice disappeared; no timestamp update was made.")

    current = sale.get("created_at")
    if current and current.tzinfo is None:
        current = current.replace(tzinfo=timezone.utc)
    if current and current.astimezone(TIME_ZONE).date() == created_at.date():
        return

    database.sales.update_one(owned_sale, {"$set": {
        "created_at": created_at,
        "invoice_issued_at": created_at,
    }})
    database.payment_transactions.update_many({
        "business_id": DEMO_BUSINESS_ID,
        "sale_id": sale_id,
        "test_run_id": RUN_ID,
        "is_test_data": True,
    }, {"$set": {"created_at": created_at}})
    database.inventory_movements.update_many({
        "business_id": DEMO_BUSINESS_ID,
        "reference_type": "sale",
        "reference_id": sale_id,
        "test_run_id": RUN_ID,
        "is_test_data": True,
    }, {"$set": {"created_at": created_at}})
    database.audit_logs.update_many({
        "business_id": DEMO_BUSINESS_ID,
        "entity_type": "sales",
        "entity_id": sale_id,
        "action": "sale_created",
        "test_run_id": RUN_ID,
        "is_test_data": True,
    }, {"$set": {"created_at": created_at}})


def verify(database, state, expected_stock):
    sales = list(database.sales.find({
        "business_id": DEMO_BUSINESS_ID,
        "test_run_id": RUN_ID,
        "is_test_data": True,
    }).sort("created_at", 1))
    if len(sales) != len(PLAN):
        raise RuntimeError(f"Expected {len(PLAN)} tagged invoices, found {len(sales)}.")

    expected_days = {row["day"] for row in PLAN}
    found_days = {row["created_at"].astimezone(TIME_ZONE).day for row in sales}
    if found_days != expected_days:
        raise RuntimeError(f"Invoice dates did not reconcile: expected days {sorted(expected_days)}, found {sorted(found_days)}.")

    payment_rows = list(database.payment_transactions.find({
        "business_id": DEMO_BUSINESS_ID,
        "test_run_id": RUN_ID,
        "is_test_data": True,
    }))
    payment_total = sum((to_decimal(row.get("amount")) for row in payment_rows), Decimal("0.00"))

    return_rows = list(database.sale_returns.find({
        "business_id": DEMO_BUSINESS_ID,
        "test_run_id": RUN_ID,
        "is_test_data": True,
    }))
    if len(return_rows) != 1:
        raise RuntimeError(f"Expected one tagged partial return, found {len(return_rows)}.")

    movement_rows = list(database.inventory_movements.find({
        "business_id": DEMO_BUSINESS_ID,
        "test_run_id": RUN_ID,
        "is_test_data": True,
    }))
    stock_out = sum(float(row["quantity"]) for row in movement_rows if row.get("movement_type") == "stock_out")
    stock_in = sum(float(row["quantity"]) for row in movement_rows if row.get("movement_type") == "stock_in")
    stock_after = inventory_quantity(database, state["product"]["_id"])
    if round(stock_after, 6) != round(expected_stock, 6) or stock_out != 6 or stock_in != 1:
        raise RuntimeError("Inventory balances and tagged sale/return movements did not reconcile.")

    sale_total = sum(Decimal(str(row["total_amount"])) for row in sales)
    sale_tax = sum(Decimal(str(row["tax_amount"])) for row in sales)
    due_total = sum(Decimal(str(row.get("balance_due", 0))) for row in sales)
    refund_due = sum(Decimal(str(row.get("refund_due", 0))) for row in sales)
    return_total = sum(Decimal(str(item.get("total_return_value", 0))) for item in return_rows)
    reversal = sum(
        Decimal(str(item.get("gst_component_reversal", {}).get(key, 0)))
        for return_row in return_rows
        for item in return_row.get("items", [])
        for key in ("cgst_amount", "sgst_amount", "igst_amount")
    )

    if any(row.get("is_test_data") is not True for row in payment_rows + return_rows + movement_rows):
        raise RuntimeError("A related ledger row lost its test-data provenance.")
    if sale_total != Decimal("3594.00") or sale_tax != Decimal("171.13"):
        raise RuntimeError(f"Sales/GST totals did not reconcile: sales={sale_total}, GST={sale_tax}.")
    if payment_total != Decimal("2695.50") or due_total != Decimal("898.50"):
        raise RuntimeError(f"Payments/outstanding did not reconcile: paid={payment_total}, due={due_total}.")
    if return_total != Decimal("599.00") or refund_due != Decimal("599.00") or reversal != Decimal("28.53"):
        raise RuntimeError(f"Return/refund/GST reversal did not reconcile: return={return_total}, refund_due={refund_due}, GST reversed={reversal}.")

    return {
        "sales": len(sales),
        "payments": len(payment_rows),
        "sales_total": sale_total,
        "payments_total": payment_total,
        "outstanding": due_total,
        "sale_gst": sale_tax,
        "return_value": return_total,
        "gst_reversed": reversal,
        "refund_due": refund_due,
        "stock_before": state["stock_before"],
        "stock_after": stock_after,
        "stock_out": stock_out,
        "stock_in": stock_in,
        "invoices": [row["invoice_number"] for row in sales],
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="Write tagged demo records after all preflight checks pass.")
    args = parser.parse_args()

    client = MongoClient(
        settings.MONGODB_URL,
        serverSelectionTimeoutMS=5000,
        connectTimeoutMS=10000,
        appname="ARTHIQ-December-Demo-Seed",
    )
    try:
        client.admin.command("ping")
        database = client[settings.DATABASE_NAME]
        state = preflight(database)
        missing_sales = [row for row in state["rows"] if row["sale"] is None]
        existing_returns = [row for row in state["rows"] if row["day"] == 5 and row["return"]]
        print(f"Target: {DEMO_BUSINESS_NAME} in {settings.DATABASE_NAME}")
        print(f"Run: {RUN_ID} | Dates: 2026-12-01 through 2026-12-05 (Asia/Kolkata)")
        print(f"Source product: {state['product']['name']} | unit price INR {float(state['product']['selling_price']):.2f} | current stock {state['stock_before']:.2f}")
        print(f"Planned invoices: {len(state['rows'])}; missing invoices: {len(missing_sales)}; existing tagged returns: {len(existing_returns)}")
        print("Data remains tagged as demo/test activity. No recipient phone numbers or real refund transfers are created.")

        if not args.apply:
            print("Preview only. Re-run with --apply to seed the isolated demo business.")
            return

        seed(database, state)
        verified = verify(database, state, state["stock_expected_after"])
        print("Applied and reconciled successfully:")
        print(f"  invoices: {verified['sales']} | payments: {verified['payments']} | sales INR {verified['sales_total']:.2f} | recorded paid INR {verified['payments_total']:.2f}")
        print(f"  outstanding INR {verified['outstanding']:.2f} | GST INR {verified['sale_gst']:.2f} | GST reversed INR {verified['gst_reversed']:.2f}")
        print(f"  return value INR {verified['return_value']:.2f} | refund due INR {verified['refund_due']:.2f} (not transferred)")
        print(f"  stock: {verified['stock_before']:.2f} - {verified['stock_out']:.2f} + {verified['stock_in']:.2f} = {verified['stock_after']:.2f}")
        print(f"  invoice IDs: {', '.join(verified['invoices'])}")
    finally:
        client.close()


if __name__ == "__main__":
    main()
