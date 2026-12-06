import unittest
from types import SimpleNamespace

from bson import ObjectId

from app.services.outstanding_service import get_outstanding_ledger
from app.services.payment_service import calculate_payment_method_breakdown


class PaymentAggregationTests(unittest.TestCase):
    def test_legacy_method_snapshot_and_new_payment_events_reconcile(self):
        sale_legacy = {"_id": ObjectId(), "status": "completed", "amount_paid": 70.0, "payment_method": "cash"}
        sale_ledger = {"_id": ObjectId(), "status": "completed", "amount_paid": 100.0, "payment_method": "cash"}
        result = calculate_payment_method_breakdown(
            [sale_legacy, sale_ledger],
            {sale_ledger["_id"]: [
                {"amount": 40.0, "payment_method": "upi"},
                {"amount": 60.0, "payment_method": "card"},
            ]},
        )
        self.assertEqual(result["status"], "complete")
        self.assertEqual(result["total"], 170.0)
        self.assertEqual({row["method"]: row["amount"] for row in result["methods"]}, {"cash": 70.0, "upi": 40.0, "card": 60.0})
        self.assertEqual(sum(row["amount"] for row in result["methods"]), result["total"])

    def test_mismatched_payment_events_are_not_reported_as_complete(self):
        sale = {"_id": ObjectId(), "status": "completed", "amount_paid": 70.0, "payment_method": "cash"}
        result = calculate_payment_method_breakdown(
            [sale], {sale["_id"]: [{"amount": 50.0, "payment_method": "upi"}]}
        )
        self.assertEqual(result, {"status": "unavailable", "total": 70.0, "methods": []})


class _Cursor(list):
    def sort(self, *_args, **_kwargs):
        return self


class OutstandingLedgerTests(unittest.TestCase):
    def test_ledger_groups_customers_without_counting_paid_invoices(self):
        business_id, customer_id, sale_id = ObjectId(), ObjectId(), ObjectId()
        sale = {
            "_id": sale_id, "business_id": business_id, "customer_id": customer_id,
            "customer_name": "Synthetic Customer A", "invoice_number": "SYN-A-1",
            "total_amount": 500.0, "amount_paid": 150.0, "balance_due": 350.0,
            "payment_status": "partially_paid", "status": "completed",
            "created_at": "2026-11-16T00:00:00Z", "due_date": "2026-11-20",
            "is_test_data": True,
        }

        class Sales:
            def find(self, *_args, **_kwargs): return _Cursor([sale])

        class Customers:
            def find(self, *_args, **_kwargs): return _Cursor([{"_id": customer_id, "name": "Synthetic Customer A", "phone": "+919082385277", "is_test_data": True}])

        class Payments:
            def find(self, *_args, **_kwargs): return _Cursor([])

        result = get_outstanding_ledger(
            SimpleNamespace(sales=Sales(), customers=Customers(), payment_transactions=Payments()),
            business_id,
            test_data_only=True,
            include_phone=True,
        )
        self.assertEqual(result["outstanding_amount"], 350.0)
        self.assertEqual(result["customer_count"], 1)
        self.assertEqual(result["pending_invoice_count"], 1)
        self.assertEqual(result["customers"][0]["phone"], "+919082385277")


if __name__ == "__main__":
    unittest.main()
