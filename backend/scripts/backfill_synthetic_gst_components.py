"""Idempotently add clearly synthetic GST context/snapshots to dev sales.

This utility never changes invoice monetary fields. It defaults to dry-run and
requires --apply. Run only against an explicitly configured development DB.
"""

import argparse
from copy import deepcopy
from decimal import Decimal

from bson import ObjectId
from pymongo import MongoClient

from app.core.config import settings
from app.services.gst_service import calculate_invoice_gst_components
from app.services.money_utils import money


SOURCE = "arthiq_dashboard_integration"
SUPPLIER_STATE = "27"  # Synthetic Maharashtra supplier scenario; not profile data.


def synthetic_context(index, invoice_number):
    # Deterministic, explicitly illustrative test cases. Alternate intra/inter.
    interstate = index % 2 == 1
    place_state = "29" if interstate else SUPPLIER_STATE
    treatment = "inter_state" if interstate else "intra_state"
    note = (
        "Synthetic GST validation scenario only; supplier and place-of-supply "
        "facts were assigned for development testing, not verified business or legal evidence."
    )
    return {
        "gst_supplier_state_code": SUPPLIER_STATE,
        "gst_supplier_state_is_synthetic": True,
        "place_of_supply_state_code": place_state,
        "place_of_supply_basis": "movement_ends_for_delivery",
        "place_of_supply_evidence": {
            "movement_involved": True,
            "delivery_state_code": place_state,
            "evidence_source": "synthetic_scenario",
            "synthetic_scenario_note": note,
        },
        "gst_supply_classification": "ordinary_domestic_goods",
        "gst_test_scenario": f"synthetic_{treatment}_{invoice_number}",
        "synthetic_data_note": note,
    }


def make_updates(sale, index, run_id):
    context = synthetic_context(index, sale["invoice_number"])
    # Never replace an existing complete GST snapshot or existing explicit
    # provenance. Existing incomplete snapshots are treated as unverifiable.
    if sale.get("gst_breakdown_status") == "complete":
        return None
    calculated_items = deepcopy(sale.get("items", []))
    result = calculate_invoice_gst_components(
        calculated_items,
        context["gst_supplier_state_code"],
        context["place_of_supply_state_code"],
        context["place_of_supply_basis"],
        context["gst_supply_classification"],
        context["place_of_supply_evidence"],
    )
    line_tax = money(sum((money(item.get("tax_amount", 0)) for item in sale.get("items", [])), Decimal("0.00")))
    if line_tax != money(sale.get("tax_amount", 0)):
        raise ValueError(f"{sale['invoice_number']}: line tax does not reconcile to invoice tax")
    if result["gst_breakdown_status"] != "complete":
        raise ValueError(f"{sale['invoice_number']}: synthetic supported scenario did not calculate")
    component_total = money(sum((Decimal(str(result["gst_component_totals"][key])) for key in ("cgst_amount", "sgst_amount", "igst_amount")), Decimal("0.00")))
    if component_total != money(sale.get("tax_amount", 0)):
        raise ValueError(f"{sale['invoice_number']}: components do not reconcile")

    fields = {**context, **result}
    fields["items"] = result_items = []
    # Copy only the component snapshots into the original line objects.
    for old, new in zip(sale.get("items", []), calculated_items):
        line = dict(old)
        line["gst_components"] = new.get("gst_components")
        line["gst_components_returned"] = new.get("gst_components_returned")
        result_items.append(line)

    # Provenance is explicit for the owner's confirmed synthetic development
    # dataset. Keep existing run/source/note values when already present.
    fields["is_test_data"] = True
    fields["test_run_id"] = sale.get("test_run_id") or run_id
    fields["test_data_source"] = sale.get("test_data_source") or SOURCE
    fields["synthetic_data_note"] = sale.get("synthetic_data_note") or context["synthetic_data_note"]
    return fields


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--apply", action="store_true", help="persist snapshots; otherwise preview only")
    parser.add_argument("--business-id", help="limit to one business ObjectId")
    parser.add_argument("--run-id", default="arthiq-dashboard-gst-backfill-20261118")
    args = parser.parse_args()
    if args.business_id and not ObjectId.is_valid(args.business_id):
        raise SystemExit("Invalid --business-id")
    if settings.DATABASE_NAME != "arthiq_db":
        raise SystemExit("Refusing unexpected configured database name")

    client = MongoClient(settings.MONGODB_URL, serverSelectionTimeoutMS=5000, appname="ARTHIQ-synthetic-gst-backfill")
    client.admin.command("ping")
    database = client[settings.DATABASE_NAME]
    # Limit future runs to explicitly tagged synthetic records. The initial
    # one-time run used the owner's confirmation that the then-current dataset
    # was synthetic; future sales must never be swept into that assumption.
    query = {"is_test_data": True}
    if args.business_id:
        query["business_id"] = ObjectId(args.business_id)
    sales = list(database.sales.find(query).sort([("business_id", 1), ("created_at", 1), ("invoice_number", 1)]))
    updates = []
    for index, sale in enumerate(sales):
        fields = make_updates(sale, index, args.run_id)
        if fields:
            updates.append((sale, fields))
    summary = {"examined": len(sales), "to_update": len(updates), "apply": args.apply}
    print(summary)
    if args.apply:
        modified = 0
        for sale, fields in updates:
            result = database.sales.update_one(
                {"_id": sale["_id"], "business_id": sale["business_id"], "gst_breakdown_status": {"$ne": "complete"}},
                {"$set": fields},
            )
            modified += result.modified_count
        print({"modified": modified, "database": settings.DATABASE_NAME})
    client.close()


if __name__ == "__main__":
    main()
