import unittest
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import MagicMock, patch

from bson import ObjectId

from app.schemas.public_invoice import PublicInvoiceResponse
from app.services.public_invoice_service import (
    hash_public_token,
    issue_public_invoice_link,
    public_invoice_payload,
    resolve_public_invoice,
)
from app.services.whatsapp_cloud import MetaWhatsAppCloudProvider, MetaWhatsAppConfig, create_whatsapp_provider


class FakeDatabase(dict):
    def __getattr__(self, key):
        return self[key]


class PublicInvoiceTests(unittest.TestCase):
    def setUp(self):
        self.business_id = ObjectId()
        self.sale_id = ObjectId()
        self.sale = {
            "_id": self.sale_id,
            "business_id": self.business_id,
            "invoice_number": "INV-000124",
            "created_at": datetime(2026, 11, 19, tzinfo=timezone.utc),
            "invoice_issued_at": datetime(2026, 11, 19, tzinfo=timezone.utc),
            "status": "completed",
            "payment_status": "unpaid",
            "business_snapshot": {"business_name": "Synthetic Store", "upi_id": "store@example"},
            "customer_snapshot": {"name": "Synthetic Customer", "phone": "+919999999999", "address": "Test Address"},
            "customer_name": "Synthetic Customer",
            "items": [{"product_id": str(ObjectId()), "product_name": "Shirt", "quantity": 1, "unit": "pcs", "unit_price": 599, "tax_rate": 5, "discount_amount": 0, "taxable_value": 570.48, "tax_amount": 28.52, "total_amount": 599}],
            "subtotal": 599, "total_discount": 0, "taxable_value": 570.48, "tax_amount": 28.52,
            "total_amount": 599, "amount_paid": 0, "balance_due": 599,
            "gst_breakdown_status": "complete", "gst_component_totals": {"cgst_amount": 14.26, "sgst_amount": 14.26, "igst_amount": 0},
            "is_test_data": True, "test_run_id": "public-link-tests", "test_data_source": "arthiq_dashboard_integration",
            "synthetic_data_note": "Synthetic development scenario",
        }

    def test_public_payload_is_whitelisted_and_schema_has_no_internal_identifiers(self):
        payload = public_invoice_payload(self.sale)
        validated = PublicInvoiceResponse.model_validate(payload).model_dump()
        self.assertNotIn("id", validated)
        self.assertNotIn("business_id", validated)
        self.assertNotIn("customer_id", validated)
        self.assertEqual(validated["customer_snapshot"]["phone"], "+919999999999")
        self.assertNotIn("product_id", validated["items"][0])
        self.assertTrue(validated["is_test_data"])
        self.assertEqual(validated["gst_component_totals"]["cgst_amount"], 14.26)

    def test_issued_link_persists_only_token_hash_and_test_provenance(self):
        collection = MagicMock()
        database = {"public_invoice_links": collection}
        issued = issue_public_invoice_link(database, self.sale, ObjectId(), 30)
        document = collection.insert_one.call_args.args[0]
        collection.update_many.assert_called_once()
        self.assertEqual(document["token_hash"], hash_public_token(issued["token"]))
        self.assertNotIn(issued["token"], document.values())
        self.assertEqual(document["test_run_id"], "public-link-tests")
        self.assertEqual(document["test_data_source"], "arthiq_dashboard_integration")
        self.assertTrue(issued["path"].startswith("/i/"))
        self.assertGreater(issued["expires_at"], datetime.now(timezone.utc))

    def test_public_resolution_is_scoped_to_saved_business_and_sale_ids(self):
        token = "t" * 43
        links = MagicMock()
        links.find_one.return_value = {"business_id": self.business_id, "sale_id": self.sale_id}
        sales = MagicMock()
        sales.find_one.return_value = self.sale
        database = FakeDatabase(public_invoice_links=links, sales=sales)
        result = resolve_public_invoice(database, token)
        self.assertEqual(result["invoice_number"], "INV-000124")
        self.assertEqual(sales.find_one.call_args.args[0], {"_id": self.sale_id, "business_id": self.business_id})

    def test_invalid_token_does_not_query_database(self):
        links = MagicMock()
        self.assertIsNone(resolve_public_invoice({"public_invoice_links": links, "sales": MagicMock()}, "short"))
        links.find_one.assert_not_called()

    def test_expiration_or_revocation_filter_is_required(self):
        collection = MagicMock()
        database = FakeDatabase(public_invoice_links=collection, sales=MagicMock())
        resolve_public_invoice(database, "x" * 43)
        query = collection.find_one.call_args.args[0]
        self.assertEqual(query["revoked_at"], None)
        self.assertIn("$or", query)

    def test_missing_expired_or_revoked_token_resolves_to_unavailable(self):
        links = MagicMock()
        links.find_one.return_value = None
        sales = MagicMock()
        database = FakeDatabase(public_invoice_links=links, sales=sales)
        self.assertIsNone(resolve_public_invoice(database, "x" * 43))
        sales.find_one.assert_not_called()

    def test_revoke_marks_the_link_without_deleting_audit_record(self):
        from app.services.public_invoice_service import revoke_public_invoice_links
        links = MagicMock()
        links.update_many.return_value.modified_count = 1
        database = {"public_invoice_links": links}
        self.assertTrue(revoke_public_invoice_links(database, self.business_id, self.sale_id))
        self.assertIn("$set", links.update_many.call_args.args[1])
        self.assertIn("revoked_at", links.update_many.call_args.args[1]["$set"])


class MetaWhatsAppPayloadTests(unittest.TestCase):
    def test_cloud_provider_reads_environment_backed_settings_without_exposing_secrets(self):
        configured = SimpleNamespace(
            WHATSAPP_ACCESS_TOKEN="test-secret",
            WHATSAPP_PHONE_NUMBER_ID="phone-id",
            WHATSAPP_TEMPLATE_NAME="invoice_template",
            WHATSAPP_TEMPLATE_LANGUAGE="en",
            WHATSAPP_GRAPH_API_VERSION="v99.0",
            WHATSAPP_APP_SECRET="app-secret",
        )
        with patch("app.core.config.settings", configured):
            provider = create_whatsapp_provider()
        self.assertTrue(provider.is_configured)
        self.assertEqual(provider.messages_endpoint(), "https://graph.facebook.com/v99.0/phone-id/messages")
        self.assertNotIn("test-secret", repr(provider.messages_endpoint()))

    def test_unconfigured_provider_fails_closed(self):
        provider = MetaWhatsAppCloudProvider()
        self.assertFalse(provider.is_configured)
        with self.assertRaisesRegex(RuntimeError, "not connected"):
            provider.build_invoice_template_payload("919999999999", ["Invoice"], "token")

    def test_configured_provider_builds_media_template_with_dynamic_url_button(self):
        provider = MetaWhatsAppCloudProvider(MetaWhatsAppConfig(
            access_token="configured-only-for-test", phone_number_id="123", template_name="invoice_ready",
            template_language="en", graph_api_version="v27.0",
        ))
        payload = provider.build_invoice_template_payload("919999999999", ["Test Store", "INV-000124"], "opaque-token", "https://cdn.example.test/invoice.png")
        self.assertEqual(payload["type"], "template")
        self.assertEqual(payload["template"]["components"][0]["parameters"][0]["image"]["link"], "https://cdn.example.test/invoice.png")
        button = payload["template"]["components"][-1]
        self.assertEqual(button["sub_type"], "url")
        self.assertEqual(button["parameters"][0]["text"], "opaque-token")

    def test_webhook_signature_verification_fails_closed(self):
        provider = MetaWhatsAppCloudProvider()
        self.assertFalse(provider.verify_webhook_signature(b"{}", "sha256=invalid", None))

    def test_delivery_status_parser_omits_recipient_and_message_content(self):
        events = MetaWhatsAppCloudProvider.extract_delivery_status_events({
            "entry": [{"changes": [{"value": {"statuses": [{
                "id": "wamid.test", "status": "delivered", "timestamp": "123", "recipient_id": "919999999999",
            }]}}]}],
        })
        self.assertEqual(events, [{"message_id": "wamid.test", "status": "delivered", "timestamp": "123"}])
        self.assertNotIn("recipient_id", events[0])


if __name__ == "__main__":
    unittest.main()
