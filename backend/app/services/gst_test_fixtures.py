"""Deterministic, explicitly synthetic GST fixtures for isolated testing."""

from decimal import Decimal

from app.services.gst_service import (
    calculate_invoice_gst_components,
    calculate_return_component_reversal,
)
from app.services.sales_service import calculate_sale_totals


FIXTURE_SOURCE = "gst_isolated_test_fixture"


def _line(name, unit_price, rate, quantity=1, line_discount="0.00"):
    price = Decimal(str(unit_price))
    qty = Decimal(str(quantity))
    gross = price * qty
    return {
        "product_name": name,
        "quantity": float(qty),
        "unit_price": float(price),
        "tax_rate": float(Decimal(str(rate))),
        "gross_amount": gross,
        "discount_amount": Decimal(str(line_discount)),
        "invoice_discount_allocated": Decimal("0.00"),
        "taxable_value": Decimal("0.00"),
        "tax_amount": Decimal("0.00"),
        "total_amount": Decimal("0.00"),
    }


def _evidence(basis, state="27"):
    if basis == "movement_ends_for_delivery":
        return {"movement_involved": True, "delivery_state_code": state, "evidence_source": "delivery_address"}
    if basis == "third_party_bill_to_ship_to":
        return {"movement_involved": True, "third_party_directed_delivery": True, "third_party_principal_state_code": state, "evidence_source": "third_party_instruction"}
    if basis == "no_movement_delivery_location":
        return {"movement_involved": False, "goods_location_at_delivery_state_code": state, "evidence_source": "shopkeeper_confirmation"}
    return None


def build_gst_test_fixtures(test_run_id):
    """Build a deterministic, non-production fixture set with all provenance tags."""
    definitions = [
        ("intra_state", [_line("Synthetic intra item", "118.00", 18)], "27", "27", "no_movement_delivery_location", _evidence("no_movement_delivery_location"), "ordinary_domestic_goods", "completed", None),
        ("inter_state", [_line("Synthetic delivered item", "118.00", 18)], "27", "29", "movement_ends_for_delivery", _evidence("movement_ends_for_delivery", "29"), "ordinary_domestic_goods", "completed", None),
        ("multiple_tax_rates", [_line("Synthetic 5 percent item", "105.00", 5), _line("Synthetic 18 percent item", "118.00", 18)], "27", "27", "no_movement_delivery_location", _evidence("no_movement_delivery_location"), "ordinary_domestic_goods", "completed", None),
        ("gst_inclusive", [_line("Inclusive synthetic item", "1180.00", 18)], "27", "27", "no_movement_delivery_location", _evidence("no_movement_delivery_location"), "ordinary_domestic_goods", "completed", None),
        ("invoice_discount", [_line("Discounted synthetic item", "1180.00", 18), _line("Second synthetic item", "105.00", 5)], "27", "27", "no_movement_delivery_location", _evidence("no_movement_delivery_location"), "ordinary_domestic_goods", "completed", "100.00"),
        ("line_discount", [_line("Line-discount synthetic item", "1180.00", 18, line_discount="59.00")], "27", "27", "no_movement_delivery_location", _evidence("no_movement_delivery_location"), "ordinary_domestic_goods", "completed", None),
        ("residual_paise", [_line("Rounding synthetic item", "0.03", 18)], "27", "27", "no_movement_delivery_location", _evidence("no_movement_delivery_location"), "ordinary_domestic_goods", "completed", None),
        ("zero_tax", [_line("Zero-tax synthetic item", "100.00", 0)], "27", "27", "no_movement_delivery_location", _evidence("no_movement_delivery_location"), "ordinary_domestic_goods", "completed", None),
        ("cancelled_invoice", [_line("Cancelled synthetic item", "118.00", 18)], "27", "27", "no_movement_delivery_location", _evidence("no_movement_delivery_location"), "ordinary_domestic_goods", "cancelled", None),
        ("partial_return", [_line("Partial-return synthetic item", "118.00", 18, quantity=3)], "27", "27", "no_movement_delivery_location", _evidence("no_movement_delivery_location"), "ordinary_domestic_goods", "completed", None),
        ("full_return", [_line("Full-return synthetic item", "118.00", 18)], "27", "27", "no_movement_delivery_location", _evidence("no_movement_delivery_location"), "ordinary_domestic_goods", "completed", None),
        ("legacy_breakdown_unavailable", [_line("Legacy synthetic item", "118.00", 18)], None, None, None, None, None, "completed", None),
        ("missing_place_of_supply", [_line("Missing-context synthetic item", "118.00", 18)], "27", None, None, None, "ordinary_domestic_goods", "completed", None),
        ("inconsistent_place_of_supply", [_line("Inconsistent-context synthetic item", "118.00", 18)], "27", "29", "movement_ends_for_delivery", _evidence("movement_ends_for_delivery", "27"), "ordinary_domestic_goods", "completed", None),
    ]

    fixtures = []
    for scenario, items, supplier, pos, basis, evidence, classification, status, invoice_discount in definitions:
        totals = calculate_sale_totals(items, Decimal(invoice_discount or "0.00"))
        gst = calculate_invoice_gst_components(
            items,
            supplier_state_code=supplier,
            place_of_supply_state_code=pos,
            place_of_supply_basis=basis,
            supply_classification=classification,
            place_of_supply_evidence=evidence,
        ) if scenario != "legacy_breakdown_unavailable" else {
            "gst_treatment": "unavailable", "gst_breakdown_status": "unavailable",
            "gst_component_totals": None, "gst_calculation_version": None,
        }
        fixture_items = []
        for item in items:
            row = dict(item)
            for key in ("gross_amount", "discount_amount", "invoice_discount_allocated", "taxable_value", "tax_amount", "total_amount"):
                row[key] = float(row[key])
            fixture_items.append(row)
        fixture = {
            "scenario": scenario,
            "is_test_data": True,
            "test_run_id": test_run_id,
            "test_data_source": FIXTURE_SOURCE,
            "status": status,
            "items": fixture_items,
            "subtotal": float(totals["subtotal"]),
            "invoice_discount": float(totals["invoice_discount"]),
            "taxable_value": float(totals["taxable_value"]),
            "tax_amount": float(totals["tax_amount"]),
            "total_amount": float(totals["total_amount"]),
            "gst_supplier_state_code": supplier,
            "place_of_supply_state_code": pos,
            "place_of_supply_basis": basis,
            "place_of_supply_evidence": evidence,
            **gst,
        }
        if scenario in {"partial_return", "full_return"}:
            sold_quantity = sum(item["quantity"] for item in items)
            return_quantity = 1 if scenario == "partial_return" else sold_quantity
            reversal, _ = calculate_return_component_reversal(
                fixture_items[0]["gst_components"],
                sold_quantity=sold_quantity,
                already_returned_quantity=0,
                return_quantity=return_quantity,
                previously_reversed={"cgst_amount": 0, "sgst_amount": 0, "igst_amount": 0},
            )
            fixture["return_fixture"] = {
                "returned_quantity": return_quantity,
                "mode": scenario,
                "original_line_components": fixture_items[0].get("gst_components"),
                "component_reversal": reversal,
            }
        fixtures.append(fixture)
    return fixtures
