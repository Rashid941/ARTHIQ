import unittest
from datetime import datetime, timezone

from bson import ObjectId

from pydantic import ValidationError
from unittest.mock import patch

from app.schemas.business import BusinessUpdateRequest
from app.schemas.sales import SaleCreateRequest, SaleResponse
from app.api.sales import create_business_sale
from app.services.sales_service import serialize_sale


class InvoiceProfileCompatibilityTests(unittest.TestCase):
    def test_legacy_business_update_without_invoice_profile_remains_valid(self):
        request = BusinessUpdateRequest.model_validate({"business_name": "Kajri Clothing Store"})
        self.assertIsNone(request.invoice_profile)

    def test_business_invoice_profile_accepts_business_specific_values(self):
        request = BusinessUpdateRequest.model_validate({
            "invoice_profile": {
                "address": "Mumbai",
                "invoice_prefix": "KCL",
                "upi_payee_name": "Kajri Store",
                "upi_id": "kajri@example",
                "upi_qr_data_uri": "data:image/png;base64,AA==",
            }
        })
        self.assertEqual(request.invoice_profile.invoice_prefix, "KCL")

    def test_invoice_profile_rejects_non_image_data_uri(self):
        with self.assertRaises(ValidationError):
            BusinessUpdateRequest.model_validate({
                "invoice_profile": {"upi_qr_data_uri": "data:text/plain;base64,AA=="}
            })

    def test_old_invoice_serializes_without_current_profile_lookup(self):
        legacy = {
            "_id": ObjectId(), "business_id": ObjectId(),
            "invoice_number": "INV-000001", "items": [], "subtotal": 0, "item_discount": 0,
            "invoice_discount": 0, "total_discount": 0, "taxable_value": 0, "tax_amount": 0,
            "total_amount": 0, "amount_paid": 0, "balance_due": 0, "payment_method": "credit",
            "payment_status": "unpaid", "status": "completed", "created_by": ObjectId(),
            "created_at": datetime.now(timezone.utc),
            "updated_at": datetime.now(timezone.utc),
        }
        result = serialize_sale(legacy)
        self.assertIsNone(result["business_snapshot"])
        SaleResponse.model_validate(result)

    def test_synthetic_invoice_timestamp_is_forwarded_to_sale_service(self):
        business_id = ObjectId()
        user_id = ObjectId()
        created_at = datetime(2026, 11, 18, 6, 30, tzinfo=timezone.utc)
        payload = SaleCreateRequest.model_validate({
            "items": [{"product_id": str(ObjectId()), "quantity": 1}],
            "is_test_data": True,
            "test_run_id": "invoice-api-test",
            "test_data_source": "arthiq_dashboard_integration",
            "synthetic_data_note": "Synthetic-only test invoice timestamp forwarding.",
            "synthetic_created_at": created_at.isoformat(),
        })
        expected = {"id": str(ObjectId()), "invoice_number": "INV-TEST"}

        with patch("app.api.sales.require_sales_permission", return_value=(business_id, {})), \
             patch("app.api.sales.create_sale", return_value=expected) as create_sale:
            result = create_business_sale(
                str(business_id), payload, database=object(), current_user_id=user_id
            )

        self.assertEqual(result, expected)
        self.assertEqual(create_sale.call_args.kwargs["created_at_override"], created_at)


if __name__ == "__main__":
    unittest.main()
