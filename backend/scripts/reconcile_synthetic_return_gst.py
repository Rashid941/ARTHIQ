"""Reconcile existing synthetic return tax reversals from saved invoice GST.

This utility only fills GST component snapshots on explicitly synthetic rows;
invoice/refund monetary values and return/cancellation status are untouched.
Defaults to preview and requires --apply.
"""

import argparse
from decimal import Decimal

from bson import ObjectId
from pymongo import MongoClient

from app.core.config import settings
from app.services.gst_service import calculate_return_component_reversal
from app.services.money_utils import money


def build_return_reconciliation(database, sale):
    if sale.get("is_test_data") is not True:
        raise ValueError("Refusing to process a sale without synthetic provenance.")
    lines = {str(item.get("product_id")): item for item in sale.get("items", [])}
    returned_quantity = {product_id: Decimal("0") for product_id in lines}
    reversed_components = {
        product_id: {key: 0.0 for key in ("cgst_amount", "sgst_amount", "igst_amount")}
        for product_id in lines
    }
    line_totals = {}
    return_updates = []
    returns = database.sale_returns.find({
        "business_id": sale["business_id"],
        "sale_id": sale["_id"],
    }).sort([("created_at", 1), ("_id", 1)])

    for record in returns:
        updated_items = []
        changed = False
        for returned in record.get("items", []):
            product_id = str(returned.get("product_id"))
            line = lines.get(product_id)
            if not line or not isinstance(line.get("gst_components"), dict):
                raise ValueError(f"{sale.get('invoice_number')}: saved line GST missing for return")
            quantity = Decimal(str(returned.get("quantity", 0)))
            before = returned_quantity[product_id]
            reversal, cumulative = calculate_return_component_reversal(
                line["gst_components"], line.get("quantity", 0), before, quantity,
                reversed_components[product_id],
            )
            existing = returned.get("gst_component_reversal")
            if existing is not None and any(
                money(existing.get(key, 0)) != money(reversal[key])
                for key in reversal
            ):
                raise ValueError(f"{sale.get('invoice_number')}: existing return GST differs from calculated reversal")
            updated = dict(returned)
            updated["gst_component_reversal"] = reversal
            updated_items.append(updated)
            changed = changed or existing is None
            returned_quantity[product_id] = before + quantity
            reversed_components[product_id] = cumulative
        if changed:
            return_updates.append((record, updated_items))

    for product_id, line in lines.items():
        actual_returned = Decimal(str(line.get("returned_quantity", 0) or 0))
        if actual_returned != returned_quantity[product_id]:
            raise ValueError(f"{sale.get('invoice_number')}: returned quantity does not match saved return records")
        line_totals[product_id] = reversed_components[product_id]

    updated_lines = []
    line_changed = False
    for product_id, line in lines.items():
        copied = dict(line)
        expected = line_totals[product_id]
        existing = copied.get("gst_components_returned")
        if existing is None or any(money(existing.get(k, 0)) != money(expected[k]) for k in expected):
            copied["gst_components_returned"] = expected
            line_changed = True
        updated_lines.append(copied)
    return updated_lines if line_changed else None, return_updates


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true")
    parser.add_argument("--business-id")
    args = parser.parse_args()
    if args.business_id and not ObjectId.is_valid(args.business_id):
        raise SystemExit("Invalid --business-id")
    if settings.DATABASE_NAME != "arthiq_db":
        raise SystemExit("Refusing unexpected configured database name")
    client = MongoClient(settings.MONGODB_URL, serverSelectionTimeoutMS=5000, appname="ARTHIQ-synthetic-return-gst")
    client.admin.command("ping")
    database = client[settings.DATABASE_NAME]
    query = {"is_test_data": True}
    if args.business_id:
        query["business_id"] = ObjectId(args.business_id)
    checked = 0
    sale_updates = 0
    return_updates = 0
    for sale in database.sales.find(query):
        lines, updates = build_return_reconciliation(database, sale)
        checked += 1
        if lines is not None:
            sale_updates += 1
            if args.apply:
                database.sales.update_one(
                    {"_id": sale["_id"], "business_id": sale["business_id"], "is_test_data": True},
                    {"$set": {"items": lines}},
                )
        for record, items in updates:
            return_updates += 1
            if args.apply:
                database.sale_returns.update_one(
                    {"_id": record["_id"], "business_id": record["business_id"], "sale_id": sale["_id"]},
                    {"$set": {"items": items, "is_test_data": True, "test_data_source": "arthiq_dashboard_integration", "test_run_id": sale.get("test_run_id"), "synthetic_data_note": sale.get("synthetic_data_note")}},
                )
    print({"synthetic_sales_checked": checked, "sales_with_return_component_update": sale_updates, "return_records_with_component_update": return_updates, "apply": args.apply})
    client.close()


if __name__ == "__main__":
    main()
