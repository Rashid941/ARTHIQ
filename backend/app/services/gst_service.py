"""GST component helpers for the currently supported domestic-goods flow.

These calculations preserve the existing invoice GST total. They do not
determine legal place of supply from addresses; callers must record the
applicable place-of-supply basis and state on the invoice.
"""

from decimal import Decimal
import re

from app.services.money_utils import money


SUPPORTED_PLACE_OF_SUPPLY_BASES = {
    "movement_ends_for_delivery",
    "third_party_bill_to_ship_to",
    "no_movement_delivery_location",
    "installation_or_assembly_site",
    "on_board_conveyance",
}

# These territories use UTGST rather than SGST for local supplies. Until
# UTGST-specific components are added, keep their local split unavailable.
INTRA_UTGST_STATE_CODES = {"04", "26", "31", "35", "38"}
UNSUPPORTED_TERRITORY_CODES = {"25", "97"}
STATE_CODE_PATTERN = re.compile(r"^(0[1-9]|[12][0-9]|3[0-8]|97)$")


def normalize_state_code(value):
    if value is None:
        return None
    if not isinstance(value, str):
        raise ValueError("GST state code must be a two-digit string.")
    normalized = value.strip()
    if not STATE_CODE_PATTERN.fullmatch(normalized):
        raise ValueError("GST state code must be a valid two-digit code.")
    return normalized


def determine_gst_treatment(
    supplier_state_code,
    place_of_supply_state_code,
    place_of_supply_basis,
    supply_classification,
    place_of_supply_evidence=None,
):
    """Return a calculable treatment only for explicit supported context.

    Comparing state codes is the final classification step, after a caller
    supplies a place-of-supply basis. Special/unknown supply cases remain
    unavailable because this retail implementation does not resolve them.
    """
    try:
        supplier_state = normalize_state_code(supplier_state_code)
        place_state = normalize_state_code(place_of_supply_state_code)
    except ValueError:
        return "unavailable"

    if (
        not supplier_state
        or not place_state
        or place_of_supply_basis not in SUPPORTED_PLACE_OF_SUPPLY_BASES
        or supply_classification != "ordinary_domestic_goods"
    ):
        return "unavailable"

    evidence = place_of_supply_evidence or {}
    if hasattr(evidence, "model_dump"):
        evidence = evidence.model_dump(exclude_none=True)
    if not isinstance(evidence, dict) or not evidence.get("evidence_source"):
        return "unavailable"

    supported_basis = False
    if place_of_supply_basis == "movement_ends_for_delivery":
        supported_basis = (
            evidence.get("movement_involved") is True
            and evidence.get("delivery_state_code") == place_state
        )
    elif place_of_supply_basis == "third_party_bill_to_ship_to":
        supported_basis = (
            evidence.get("movement_involved") is True
            and evidence.get("third_party_directed_delivery") is True
            and evidence.get("third_party_principal_state_code") == place_state
        )
    elif place_of_supply_basis == "no_movement_delivery_location":
        supported_basis = (
            evidence.get("movement_involved") is False
            and evidence.get("goods_location_at_delivery_state_code") == place_state
        )
    elif place_of_supply_basis == "installation_or_assembly_site":
        supported_basis = (
            evidence.get("installation_site_state_code") == place_state
        )
    elif place_of_supply_basis == "on_board_conveyance":
        supported_basis = (
            evidence.get("conveyance_boarding_state_code") == place_state
        )

    if not supported_basis:
        return "unavailable"

    if supplier_state in UNSUPPORTED_TERRITORY_CODES or place_state in UNSUPPORTED_TERRITORY_CODES:
        return "unavailable"

    if (
        place_of_supply_basis
        == "unregistered_recipient_address_missing_supplier_location"
        and place_state != supplier_state
    ):
        return "unavailable"

    if supplier_state != place_state:
        return "inter_state"
    if supplier_state in INTRA_UTGST_STATE_CODES:
        return "unavailable"
    return "intra_state"


def calculate_gst_components(taxable_value, tax_amount, tax_rate, treatment):
    """Calculate one line's components while reconciling to existing tax.

    CGST is rounded half-up from the line taxable value and half-rate; SGST
    receives the residual paise so CGST + SGST equals the existing rounded
    line tax_amount exactly. IGST preserves the existing line tax_amount.
    """
    taxable = money(taxable_value)
    tax = money(tax_amount)
    rate = Decimal(str(tax_rate))

    if not rate.is_finite() or rate < 0 or rate > 100:
        raise ValueError("Invalid product tax rate.")
    if taxable < 0 or tax < 0:
        raise ValueError("GST taxable value and tax amount cannot be negative.")

    if rate == 0 and tax == 0:
        return {
            "tax_type": "zero",
            "cgst_rate": 0.0,
            "cgst_amount": 0.0,
            "sgst_rate": 0.0,
            "sgst_amount": 0.0,
            "igst_rate": 0.0,
            "igst_amount": 0.0,
        }

    if treatment == "inter_state":
        components = {
            "tax_type": "igst",
            "cgst_rate": 0.0,
            "cgst_amount": 0.0,
            "sgst_rate": 0.0,
            "sgst_amount": 0.0,
            "igst_rate": float(rate),
            "igst_amount": float(tax),
        }
    elif treatment == "intra_state":
        half_rate = rate / Decimal("2")
        cgst = money(taxable * half_rate / Decimal("100"))
        sgst = money(tax - cgst)
        if sgst < 0:
            raise ValueError("GST component rounding produced a negative amount.")
        components = {
            "tax_type": "cgst_sgst",
            "cgst_rate": float(half_rate),
            "cgst_amount": float(cgst),
            "sgst_rate": float(half_rate),
            "sgst_amount": float(sgst),
            "igst_rate": 0.0,
            "igst_amount": 0.0,
        }
    else:
        return None

    component_total = money(
        Decimal(str(components["cgst_amount"]))
        + Decimal(str(components["sgst_amount"]))
        + Decimal(str(components["igst_amount"]))
    )
    if component_total != tax:
        raise ValueError("GST components do not reconcile to line tax_amount.")
    return components


def calculate_invoice_gst_components(
    items,
    supplier_state_code,
    place_of_supply_state_code,
    place_of_supply_basis,
    supply_classification,
    place_of_supply_evidence=None,
):
    """Attach independently calculated components to invoice line dicts."""
    taxable_items = [
        item for item in items
        if Decimal(str(item.get("tax_rate", 0))) > 0
    ]
    if not taxable_items:
        treatment = "no_tax"
    else:
        treatment = determine_gst_treatment(
            supplier_state_code,
            place_of_supply_state_code,
            place_of_supply_basis,
            supply_classification,
            place_of_supply_evidence,
        )

    totals = {
        "cgst_amount": Decimal("0.00"),
        "sgst_amount": Decimal("0.00"),
        "igst_amount": Decimal("0.00"),
    }
    complete = True
    for item in items:
        line_components = calculate_gst_components(
            item.get("taxable_value", 0),
            item.get("tax_amount", 0),
            item.get("tax_rate", 0),
            treatment,
        )
        item["gst_components"] = line_components
        item["gst_components_returned"] = (
            {"cgst_amount": 0.0, "sgst_amount": 0.0, "igst_amount": 0.0}
            if line_components is not None
            else None
        )
        if line_components is None:
            complete = False
            continue
        for field in totals:
            totals[field] += Decimal(str(line_components[field]))

    line_tax_total = money(
        sum((money(item.get("tax_amount", 0)) for item in items), Decimal("0.00"))
    )
    component_total = money(sum(totals.values(), Decimal("0.00")))
    if complete and component_total != line_tax_total:
        raise ValueError("Invoice GST components do not reconcile to tax_amount.")

    return {
        "gst_treatment": treatment if complete else "unavailable",
        "gst_breakdown_status": "complete" if complete else "unavailable",
        "gst_component_totals": (
            {field: float(money(value)) for field, value in totals.items()}
            if complete
            else None
        ),
        "gst_calculation_version": 1 if complete else None,
    }


def calculate_return_component_reversal(
    original_components,
    sold_quantity,
    already_returned_quantity,
    return_quantity,
    previously_reversed,
):
    """Return cumulative component amounts from the original invoice line."""
    sold = Decimal(str(sold_quantity))
    already = Decimal(str(already_returned_quantity))
    returned = Decimal(str(return_quantity))
    if sold <= 0 or already < 0 or returned <= 0 or already + returned > sold:
        raise ValueError("Invalid quantities for GST return reversal.")

    reversal = {}
    updated_reversed = {}
    for field in ("cgst_amount", "sgst_amount", "igst_amount"):
        original = money(original_components.get(field, 0))
        previous = money((previously_reversed or {}).get(field, 0))
        cumulative_quantity = already + returned
        cumulative = (
            original
            if cumulative_quantity == sold
            else money(original * cumulative_quantity / sold)
        )
        component_return = money(cumulative - previous)
        if component_return < 0 or cumulative > original:
            raise ValueError("GST return reversal exceeds original components.")
        reversal[field] = float(component_return)
        updated_reversed[field] = float(cumulative)

    return reversal, updated_reversed
