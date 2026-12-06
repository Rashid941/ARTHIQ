import unittest
import copy
from decimal import Decimal
from types import SimpleNamespace

from bson import ObjectId

from app.schemas.business import BusinessUpdateRequest
from app.schemas.sales import SaleCreateRequest, SaleReturnRequest, SalesSummaryResponse
from app.services.gst_test_fixtures import build_gst_test_fixtures
from app.services.gst_service import (
    calculate_gst_components,
    calculate_invoice_gst_components,
    calculate_return_component_reversal,
    determine_gst_treatment,
)
from app.services.sales_service import (
    calculate_sale_totals,
    create_sale,
    get_sales_summary,
    process_sale_return,
)


class GstComponentTests(unittest.TestCase):
    def test_intra_state_components_reconcile(self):
        result = calculate_gst_components("1000.00", "180.00", "18", "intra_state")
        self.assertEqual(result["cgst_amount"], 90.0)
        self.assertEqual(result["sgst_amount"], 90.0)
        self.assertEqual(result["igst_amount"], 0.0)
        self.assertEqual(
            Decimal(str(result["cgst_amount"]))
            + Decimal(str(result["sgst_amount"])),
            Decimal("180.00"),
        )

    def test_inter_state_components_use_existing_line_tax(self):
        result = calculate_gst_components("1000.00", "180.00", "18", "inter_state")
        self.assertEqual(result["igst_amount"], 180.0)
        self.assertEqual(result["cgst_amount"] + result["sgst_amount"], 0.0)

    def test_rounding_residual_is_deterministic(self):
        result = calculate_gst_components("0.03", "0.01", "18", "intra_state")
        self.assertEqual(result["cgst_amount"], 0.0)
        self.assertEqual(result["sgst_amount"], 0.01)
        self.assertEqual(
            Decimal(str(result["cgst_amount"]))
            + Decimal(str(result["sgst_amount"])),
            Decimal("0.01"),
        )

    def test_zero_rounded_tax_on_taxable_line_keeps_a_reconciled_breakdown(self):
        items = [{
            "gross_amount": Decimal("0.03"),
            "discount_amount": Decimal("0.00"),
            "tax_rate": 18.0,
        }]
        totals = calculate_sale_totals(items, Decimal("0.00"))
        result = calculate_invoice_gst_components(
            items,
            "27",
            "27",
            "no_movement_delivery_location",
            "ordinary_domestic_goods",
            {
                "movement_involved": False,
                "goods_location_at_delivery_state_code": "27",
                "evidence_source": "shopkeeper_confirmation",
            },
        )
        self.assertEqual(totals["tax_amount"], Decimal("0.00"))
        self.assertEqual(result["gst_breakdown_status"], "complete")
        self.assertEqual(result["gst_component_totals"]["cgst_amount"], 0.0)
        self.assertEqual(result["gst_component_totals"]["sgst_amount"], 0.0)

    def test_multiple_rates_and_invoice_discount_reconcile(self):
        items = [
            {"gross_amount": Decimal("1050.00"), "discount_amount": Decimal("0.00"), "tax_rate": 5.0},
            {"gross_amount": Decimal("1180.00"), "discount_amount": Decimal("0.00"), "tax_rate": 18.0},
        ]
        totals = calculate_sale_totals(items, Decimal("223.00"))
        self.assertEqual(items[0]["invoice_discount_allocated"], Decimal("105.00"))
        self.assertEqual(items[1]["invoice_discount_allocated"], Decimal("118.00"))
        self.assertEqual(totals["taxable_value"], Decimal("1800.00"))
        self.assertEqual(totals["tax_amount"], Decimal("207.00"))

        result = calculate_invoice_gst_components(
            items,
            "27",
            "27",
            "no_movement_delivery_location",
            "ordinary_domestic_goods",
            {
                "movement_involved": False,
                "goods_location_at_delivery_state_code": "27",
                "evidence_source": "shopkeeper_confirmation",
            },
        )
        self.assertEqual(result["gst_breakdown_status"], "complete")
        self.assertEqual(result["gst_component_totals"]["cgst_amount"], 103.5)
        self.assertEqual(result["gst_component_totals"]["sgst_amount"], 103.5)
        self.assertEqual(
            Decimal(str(result["gst_component_totals"]["cgst_amount"]))
            + Decimal(str(result["gst_component_totals"]["sgst_amount"])),
            totals["tax_amount"],
        )

    def test_place_of_supply_requires_supported_context(self):
        self.assertEqual(
            determine_gst_treatment(
                "27", "29", "movement_ends_for_delivery", "ordinary_domestic_goods",
                {"movement_involved": True, "delivery_state_code": "29", "evidence_source": "delivery_address"},
            ),
            "inter_state",
        )
        self.assertEqual(
            determine_gst_treatment("27", "29", "movement_ends_for_delivery", "ordinary_domestic_goods"),
            "unavailable",
        )
        self.assertEqual(
            determine_gst_treatment(
                "27", "29", "movement_ends_for_delivery", "ordinary_domestic_goods",
                {"movement_involved": True, "delivery_state_code": "27", "evidence_source": "delivery_address"},
            ),
            "unavailable",
        )
        self.assertEqual(
            determine_gst_treatment("27", "27", "unsupported_special_case", "ordinary_domestic_goods"),
            "unavailable",
        )
        self.assertEqual(
            determine_gst_treatment("27", "29", "unregistered_recipient_address_missing_supplier_location", "ordinary_domestic_goods"),
            "unavailable",
        )
        self.assertEqual(
            determine_gst_treatment(
                "04", "04", "no_movement_delivery_location", "ordinary_domestic_goods",
                {"movement_involved": False, "goods_location_at_delivery_state_code": "04", "evidence_source": "shopkeeper_confirmation"},
            ),
            "unavailable",
        )
        self.assertEqual(
            determine_gst_treatment(
                "27", "97", "movement_ends_for_delivery", "ordinary_domestic_goods",
                {"movement_involved": True, "delivery_state_code": "97", "evidence_source": "delivery_address"},
            ),
            "unavailable",
        )

    def test_zero_rate_is_zero_component_without_claiming_a_split(self):
        result = calculate_gst_components("100.00", "0.00", "0", "unavailable")
        self.assertEqual(result["tax_type"], "zero")
        self.assertEqual(result["igst_amount"], 0.0)

    def test_return_component_reversals_use_original_and_final_remainder(self):
        original = {"cgst_amount": 4.01, "sgst_amount": 4.01, "igst_amount": 0}
        first, returned = calculate_return_component_reversal(
            original, 3, 0, 1, {"cgst_amount": 0, "sgst_amount": 0, "igst_amount": 0}
        )
        second, returned = calculate_return_component_reversal(original, 3, 1, 1, returned)
        final, returned = calculate_return_component_reversal(original, 3, 2, 1, returned)
        self.assertEqual(
            round(first["cgst_amount"] + second["cgst_amount"] + final["cgst_amount"], 2),
            4.01,
        )
        self.assertEqual(returned["cgst_amount"], 4.01)

    def test_old_sale_request_and_business_documents_remain_compatible(self):
        request = SaleCreateRequest(items=[{"product_id": str(ObjectId()), "quantity": 1}])
        self.assertIsNone(request.place_of_supply_state_code)
        business_update = BusinessUpdateRequest(business_name="Example Store")
        self.assertIsNone(business_update.gst_supplier_state_code)
        legacy_summary = SalesSummaryResponse(
            business_id=str(ObjectId()),
            total_invoices=0,
            cancelled_invoices=0,
            total_sales=0,
            total_gst=0,
            total_paid=0,
            total_outstanding=0,
            paid_invoices=0,
            partially_paid_invoices=0,
            unpaid_invoices=0,
        )
        self.assertEqual(legacy_summary.gst_breakdown_status, "unavailable")

    def test_create_sale_persists_components_and_keeps_inventory_transaction_flow(self):
        class Session:
            def __enter__(self): return self
            def __exit__(self, *_args): return False
            def start_transaction(self): return self

        class Client:
            def start_session(self): return Session()

        class Collection:
            def __init__(self, rows=None): self.rows = rows or []; self.inserted = []
            def find_one(self, query, _projection=None, **_kwargs):
                for row in self.rows:
                    if all(row.get(key) == value for key, value in query.items()): return dict(row)
                return None
            def find_one_and_update(self, query, update, **_kwargs):
                if self.rows and "quantity" in query:
                    row = self.rows[0]
                    if row["quantity"] < query["quantity"]["$gte"]: return None
                    row["quantity"] += update["$inc"]["quantity"]
                    row.update(update.get("$set", {}))
                    return dict(row)
                sequence = (self.rows[0]["sequence"] if self.rows else 0) + update["$inc"]["sequence"]
                counter = {"sequence": sequence}
                self.rows = [counter]
                return counter
            def insert_one(self, document, **_kwargs): self.inserted.append(dict(document))

        business_id = ObjectId()
        user_id = ObjectId()
        customer_id = ObjectId()
        product_id = ObjectId()
        product = {
            "_id": product_id, "business_id": business_id, "is_active": True,
            "name": "Synthetic unit test item", "selling_price": 118,
            "purchase_price": 60, "tax_rate": 18, "unit": "pcs",
        }
        balance = {"business_id": business_id, "product_id": product_id, "quantity": 5.0}
        database = SimpleNamespace(
            client=Client(),
            products=Collection([product]),
            businesses=Collection([{"_id": business_id, "business_name": "Synthetic Test Store", "business_type": "Retail", "gst_supplier_state_code": "27", "gst_supplier_state_confirmed": True, "invoice_profile": {"address": "Synthetic address", "invoice_prefix": "SYN"}}]),
            customers=Collection([{"_id": customer_id, "business_id": business_id, "is_active": True, "name": "Synthetic Customer", "phone": "+919876543210", "address": "Test Road", "gstin": None}]),
            invoice_counters=Collection(),
            inventory_balances=Collection([balance]),
            inventory_movements=Collection(),
            sales=Collection(),
            audit_logs=Collection(),
        )
        request = SaleCreateRequest(
            customer_id=str(customer_id),
            items=[{"product_id": str(product_id), "quantity": 1}],
            payment_method="credit",
            place_of_supply_state_code="27",
            place_of_supply_basis="no_movement_delivery_location",
            place_of_supply_evidence={
                "movement_involved": False,
                "goods_location_at_delivery_state_code": "27",
                "evidence_source": "shopkeeper_confirmation",
            },
            gst_supply_classification="ordinary_domestic_goods",
        )
        sale = create_sale(database, business_id, user_id, request)
        persisted = database.sales.inserted[0]
        self.assertEqual(sale["gst_breakdown_status"], "complete")
        self.assertEqual(sale["tax_amount"], 18.0)
        self.assertEqual(persisted["gst_component_totals"]["cgst_amount"], 9.0)
        self.assertEqual(persisted["gst_component_totals"]["sgst_amount"], 9.0)
        self.assertEqual(persisted["place_of_supply_evidence"]["movement_involved"], False)
        self.assertEqual(persisted["business_snapshot"]["business_name"], "Synthetic Test Store")
        self.assertEqual(persisted["business_snapshot"]["address"], "Synthetic address")
        self.assertEqual(persisted["business_snapshot"]["invoice_prefix"], "SYN")
        self.assertEqual(persisted["customer_snapshot"]["phone"], "+919876543210")
        self.assertEqual(database.inventory_balances.rows[0]["quantity"], 4.0)
        self.assertEqual(len(database.inventory_movements.inserted), 1)

    def test_sale_return_reverses_saved_gst_components_and_restores_stock(self):
        class Session:
            def __enter__(self): return self
            def __exit__(self, *_args): return False
            def start_transaction(self): return self

        class Client:
            def start_session(self): return Session()

        class UpdateResult:
            modified_count = 1

        class Collection:
            def __init__(self, rows=None): self.rows = rows or []; self.inserted = []
            def find_one(self, query, _projection=None, **_kwargs):
                for row in self.rows:
                    if all(row.get(key) == value for key, value in query.items() if key != "status") and ("status" not in query or row.get("status") == query["status"]): return copy.deepcopy(row)
                return None
            def find_one_and_update(self, _query, update, **_kwargs):
                row = self.rows[0]
                row["quantity"] += update["$inc"]["quantity"]
                row.update(update.get("$set", {}))
                return copy.deepcopy(row)
            def update_one(self, _query, update, **_kwargs):
                row = self.rows[0]
                for key, value in update.get("$set", {}).items():
                    if key.startswith("items.$[returnedItem]."):
                        item_field = key.removeprefix("items.$[returnedItem].")
                        item = row["items"][0]
                        if item_field.startswith("gst_components_returned."):
                            component = item_field.split(".", 1)[1]
                            item.setdefault("gst_components_returned", {})[component] = value
                        else:
                            item[item_field] = value
                    else:
                        row[key] = value
                for key, value in update.get("$inc", {}).items(): row[key] = row.get(key, 0) + value
                return UpdateResult()
            def insert_one(self, document, **_kwargs):
                persisted = copy.deepcopy(document)
                self.inserted.append(persisted)
                self.rows.append(persisted)

        business_id, sale_id, user_id, product_id = ObjectId(), ObjectId(), ObjectId(), ObjectId()
        sale = {
            "_id": sale_id, "business_id": business_id, "invoice_number": "SYNTH-RETURN-1",
            "is_test_data": True, "test_run_id": "return-provenance-test",
            "test_data_source": "unit_test", "synthetic_data_note": "Synthetic fixture only.",
            "status": "completed", "items": [{
                "product_id": str(product_id), "product_name": "Synthetic return item", "quantity": 3.0,
                "returned_quantity": 0.0, "unit": "pcs", "unit_price": 118.0,
                "total_amount": 354.0, "gst_components": {"cgst_amount": 27.0, "sgst_amount": 27.0, "igst_amount": 0.0},
                "gst_components_returned": {"cgst_amount": 0.0, "sgst_amount": 0.0, "igst_amount": 0.0},
            }],
            "amount_paid": 354.0, "balance_due": 0.0, "total_returned_amount": 0.0,
            "refund_due": 0.0, "return_count": 0, "payment_status": "paid",
        }
        inventory = {"business_id": business_id, "product_id": product_id, "quantity": 2.0}
        database = SimpleNamespace(
            client=Client(), sales=Collection([sale]), inventory_balances=Collection([inventory]),
            inventory_movements=Collection(), sale_returns=Collection(), audit_logs=Collection(),
        )
        request = SaleReturnRequest(items=[{"product_id": str(product_id), "quantity": 1}], reason="Customer return")
        response = process_sale_return(database, business_id, sale_id, user_id, request, "return-request-1")
        self.assertEqual(response["items"][0]["gst_component_reversal"]["cgst_amount"], 9.0)
        self.assertEqual(database.sales.rows[0]["items"][0]["gst_components_returned"]["cgst_amount"], 9.0)
        self.assertEqual(database.inventory_balances.rows[0]["quantity"], 3.0)
        self.assertEqual(len(database.sale_returns.inserted), 1)
        provenance = {
            "is_test_data": True,
            "test_run_id": "return-provenance-test",
            "test_data_source": "unit_test",
            "synthetic_data_note": "Synthetic fixture only.",
        }
        self.assertEqual({key: database.sale_returns.inserted[0][key] for key in provenance}, provenance)
        self.assertEqual({key: database.inventory_movements.inserted[0][key] for key in provenance}, provenance)
        self.assertEqual({key: database.audit_logs.inserted[0][key] for key in provenance}, provenance)
        self.assertEqual({key: response[key] for key in provenance}, provenance)
        self.assertEqual(database.sale_returns.inserted[0]["idempotency_key"], "return-request-1")
        replay = process_sale_return(database, business_id, sale_id, user_id, request, "return-request-1")
        self.assertEqual(replay["id"], response["id"])
        self.assertEqual(database.inventory_balances.rows[0]["quantity"], 3.0)
        self.assertEqual(len(database.sale_returns.inserted), 1)
        changed_request = SaleReturnRequest(items=[{"product_id": str(product_id), "quantity": 1}], reason="Different reason")
        with self.assertRaises(ValueError):
            process_sale_return(database, business_id, sale_id, user_id, changed_request, "return-request-1")

    def test_summary_reports_coverage_without_changing_existing_total_gst(self):
        aggregate_result = {
            "total_invoices": 2,
            "cancelled_invoices": 1,
            "total_sales": 1180.0,
            "total_gst": 180.0,
            "synthetic_test_invoice_count": 0,
            "provenance_unverified_invoice_count": 2,
            "total_paid": 1180.0,
            "total_outstanding": 0.0,
            "paid_invoices": 2,
            "partially_paid_invoices": 0,
            "unpaid_invoices": 0,
            "gst_component_invoice_count": 1,
            "gst_cgst_total": 90.0,
            "gst_sgst_total": 90.0,
            "gst_igst_total": 0.0,
        }

        class SalesCollection:
            def aggregate(self, _pipeline):
                return [aggregate_result]
            def find(self, *_args, **_kwargs):
                return []

        class PaymentCollection:
            def find(self, *_args, **_kwargs):
                return []

        database = SimpleNamespace(sales=SalesCollection(), payment_transactions=PaymentCollection())
        response = get_sales_summary(database, ObjectId())
        self.assertEqual(response["total_gst"], 180.0)
        self.assertEqual(response["gst_breakdown_status"], "partial")
        self.assertIsNone(response["gst_component_totals"])
        self.assertEqual(response["gst_breakdown_coverage"]["covered_invoice_count"], 1)
        self.assertEqual(response["gst_breakdown_coverage"]["unavailable_invoice_count"], 1)
        parsed = SalesSummaryResponse.model_validate(response)
        self.assertEqual(parsed.total_gst, 180.0)
        self.assertEqual(parsed.gst_breakdown_status, "partial")
        self.assertEqual(parsed.provenance_unverified_invoice_count, 2)

    def test_isolated_fixture_dataset_has_provenance_and_expected_scenarios(self):
        fixtures = build_gst_test_fixtures("test-run-1")
        scenarios = {fixture["scenario"] for fixture in fixtures}
        self.assertTrue(all(fixture["is_test_data"] is True for fixture in fixtures))
        self.assertTrue(all(fixture["test_run_id"] == "test-run-1" for fixture in fixtures))
        self.assertEqual(len(fixtures), 14)
        self.assertTrue({
            "intra_state", "inter_state", "multiple_tax_rates", "gst_inclusive",
            "invoice_discount", "line_discount", "residual_paise", "zero_tax",
            "cancelled_invoice", "partial_return", "full_return",
            "legacy_breakdown_unavailable", "missing_place_of_supply",
            "inconsistent_place_of_supply",
        }.issubset(scenarios))
        for fixture in fixtures:
            if fixture["gst_breakdown_status"] == "complete":
                component_totals = fixture["gst_component_totals"]
                self.assertAlmostEqual(
                    component_totals["cgst_amount"]
                    + component_totals["sgst_amount"]
                    + component_totals["igst_amount"],
                    fixture["tax_amount"],
                    places=2,
                )
        self.assertEqual(
            next(f for f in fixtures if f["scenario"] == "residual_paise")["gst_breakdown_status"],
            "complete",
        )
        partial = next(f for f in fixtures if f["scenario"] == "partial_return")
        self.assertEqual(partial["return_fixture"]["component_reversal"]["cgst_amount"], 9.0)
        full = next(f for f in fixtures if f["scenario"] == "full_return")
        self.assertEqual(full["return_fixture"]["component_reversal"]["cgst_amount"], 9.0)


if __name__ == "__main__":
    unittest.main()
