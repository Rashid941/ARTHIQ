"""Create an idempotent, explicitly synthetic 7D dashboard test scenario.

The script uses the normal customer, sales, inventory, GST and payment service
paths. It creates no invoice dated today and never edits existing sales.
"""

import argparse
import re
from datetime import datetime, timedelta, timezone
from decimal import Decimal
from zoneinfo import ZoneInfo

from bson import ObjectId
from pymongo import MongoClient

from app.core.config import settings
from app.schemas.customer import CustomerCreateRequest
from app.schemas.sales import PaymentCreateRequest, SaleCreateRequest
from app.services.customer_service import create_customer
from app.services.payment_service import record_sale_payment
from app.services.sales_service import create_sale


RUN_ID = "arthiq-dashboard-integration-20261118"
BUSINESS_ID = ObjectId("6aea388c0858dcd67af9388e")
OWNER_ID = ObjectId("6aea388c0858dcd67af9388d")
SOURCE = "arthiq_dashboard_integration"
NOTE = "Synthetic development invoice/payment scenario for dashboard validation; not a genuine transaction."
SUPPLIER_STATE = "27"
PHONES = ["+919082385277", "+919987849699"]
CUSTOMER_DEFINITIONS = [
    ("ARTHIQ Test Ledger A", PHONES[0]),
    ("ARTHIQ Test Ledger B", None),
    ("ARTHIQ Test Ledger C", PHONES[1]),
    ("ARTHIQ Test Ledger D", None),
    ("ARTHIQ Test Paid Customer", None),
]


def make_sale_request(product_id, customer_id, customer_run_id, payment_method, amount_paid, place_state, *, line_discount=0, invoice_discount=0, due_date):
    evidence = {
        "movement_involved": True,
        "delivery_state_code": place_state,
        "evidence_source": "synthetic_scenario",
        "synthetic_scenario_note": NOTE,
    }
    return SaleCreateRequest(
        customer_id=str(customer_id),
        items=[{"product_id": str(product_id), "quantity": 1, "discount_amount": line_discount}],
        invoice_discount=invoice_discount,
        payment_method=payment_method,
        amount_paid=amount_paid,
        due_date=due_date,
        place_of_supply_state_code=place_state,
        place_of_supply_basis="movement_ends_for_delivery",
        place_of_supply_evidence=evidence,
        gst_supply_classification="ordinary_domestic_goods",
        is_test_data=True,
        test_run_id=customer_run_id,
        test_data_source=SOURCE,
        synthetic_data_note=NOTE,
        synthetic_supplier_state_code=SUPPLIER_STATE,
    )


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true", help="persist scenario; default prints a plan only")
    args = parser.parse_args()
    if not settings.DEBUG or settings.DATABASE_NAME != "arthiq_db":
        raise SystemExit("Refusing to write outside the configured development database/debug mode.")

    client = MongoClient(settings.MONGODB_URL, serverSelectionTimeoutMS=5000, appname="ARTHIQ-dashboard-test-scenario")
    client.admin.command("ping")
    database = client[settings.DATABASE_NAME]

    business = database.businesses.find_one({"_id": BUSINESS_ID, "is_active": True})
    owner = database.users.find_one({"_id": OWNER_ID, "is_active": True})
    membership = database.business_memberships.find_one({"business_id": BUSINESS_ID, "user_id": OWNER_ID, "role": "owner"})
    stock = database.inventory_balances.find_one({"business_id": BUSINESS_ID, "quantity": {"$gte": 6}})
    if not (business and owner and membership and stock):
        client.close()
        raise SystemExit("Required active business, owner membership or six units of inventory was not found.")
    product_id = stock["product_id"]
    product = database.products.find_one({"_id": product_id, "business_id": BUSINESS_ID, "is_active": True})
    if not product:
        client.close()
        raise SystemExit("Inventory product is inactive or missing.")

    run_pattern = {"$regex": "^" + re.escape(RUN_ID)}
    existing_customers = database.customers.count_documents({"business_id": BUSINESS_ID, "test_run_id": run_pattern})
    existing_sales = database.sales.count_documents({"business_id": BUSINESS_ID, "test_run_id": run_pattern})
    existing_payments = database.payment_transactions.count_documents({"business_id": BUSINESS_ID, "test_run_id": run_pattern})
    if existing_sales >= 6:
        print({"already_generated": True, "customers": existing_customers, "sales": existing_sales, "payments": existing_payments})
        client.close()
        return
    if existing_sales:
        client.close()
        raise SystemExit("Partial invoice generation detected; refusing to add duplicate fixture sales.")

    plan = {
        "database": settings.DATABASE_NAME,
        "business_id": str(BUSINESS_ID),
        "run_id": RUN_ID,
        "customers": len(CUSTOMER_DEFINITIONS),
        "invoices": 6,
        "customer_ledgers_with_pending_balance": 4,
        "invoice_dates": "prior 6 days only; no invoice dated today",
        "item": product.get("name"),
        "stock_before": float(stock["quantity"]),
        "apply": args.apply,
    }
    print(plan)
    if not args.apply:
        client.close()
        return

    customers = []
    customer_run_ids = []
    for index, (name, phone) in enumerate(CUSTOMER_DEFINITIONS):
        existing_customer = database.customers.find_one({"business_id": BUSINESS_ID, "name": name, "is_test_data": True, "test_data_source": SOURCE})
        customer_run_id = existing_customer.get("test_run_id") if existing_customer else f"{RUN_ID}:customer-{index + 1}"
        customer = existing_customer or create_customer(
            database, BUSINESS_ID, OWNER_ID,
            CustomerCreateRequest(
                name=name, phone=phone, notes="Synthetic dashboard testing customer.",
                is_test_data=True, test_run_id=customer_run_id,
                test_data_source=SOURCE, synthetic_data_note=NOTE,
            ),
            test_data_enabled=True,
        )
        customers.append(customer["_id"] if "_id" in customer else ObjectId(customer["id"]))
        customer_run_ids.append(customer_run_id)

    local = ZoneInfo("Asia/Kolkata")
    now_local = datetime.now(local)
    # A1 (partial cash then UPI), A2 unpaid, B unpaid, C partial card, D unpaid, E fully paid card.
    invoices = [
        (0, "cash", 199, "27", 19, 10, 1, 4),
        (0, "credit", 0, "29", 0, 0, 2, 6),
        (1, "credit", 0, "29", 0, 20, 3, 2),
        (2, "card", 250, "27", 10, 0, 4, 5),
        (3, "credit", 0, "27", 0, 0, 5, 3),
        (4, "card", 599, "29", 0, 0, 6, 7),
    ]
    created_sales = []
    for customer_index, method, paid, pos_state, line_discount, invoice_discount, days_ago, due_in in invoices:
        created_local = (now_local - timedelta(days=days_ago)).replace(hour=10, minute=0, second=0, microsecond=0)
        if created_local.date() == now_local.date():
            raise RuntimeError("Refusing to create a synthetic invoice dated today.")
        due_date = now_local.date() + timedelta(days=due_in)
        request = make_sale_request(
            product_id, customers[customer_index], customer_run_ids[customer_index], method, paid, pos_state,
            line_discount=line_discount, invoice_discount=invoice_discount,
            due_date=due_date,
        )
        created = create_sale(database, BUSINESS_ID, OWNER_ID, request, created_at_override=created_local.astimezone(timezone.utc))
        created_sales.append(created)

    # A second, explicitly synthetic payment event against A1 demonstrates
    # multiple payment methods without changing its invoice-created period.
    first_sale = database.sales.find_one({"_id": ObjectId(created_sales[0]["id"]), "business_id": BUSINESS_ID, "test_run_id": customer_run_ids[0]})
    if not first_sale:
        raise RuntimeError("Created partial synthetic invoice could not be reloaded.")
    record_sale_payment(
        database,
        BUSINESS_ID,
        first_sale["_id"],
        OWNER_ID,
        PaymentCreateRequest(amount=Decimal("100.00"), payment_method="upi", notes="Synthetic test payment."),
        f"{RUN_ID}:a1:upi-1",
    )

    print({
        "created_customers": len(customers),
        "created_invoices": len(created_sales),
        "created_later_payment_events": 1,
        "stock_after": float(database.inventory_balances.find_one({"business_id": BUSINESS_ID, "product_id": product_id})["quantity"]),
        "synthetic_only": True,
    })
    client.close()


if __name__ == "__main__":
    main()
