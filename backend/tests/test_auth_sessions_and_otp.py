import re
import unittest
from datetime import datetime, timezone
from types import SimpleNamespace
from unittest.mock import patch

from bson import ObjectId

from app.schemas.auth import RegisterRequest
from app.services import otp_service, session_service


class _Collection:
    def __init__(self):
        self.documents = []

    @staticmethod
    def _matches(document, query):
        for key, expected in query.items():
            actual = document.get(key)
            if isinstance(expected, dict):
                for operator, value in expected.items():
                    if operator == "$gte" and not (actual is not None and actual >= value):
                        return False
                    if operator == "$gt" and not (actual is not None and actual > value):
                        return False
                    if operator == "$lt" and not (actual is not None and actual < value):
                        return False
            elif actual != expected:
                return False
        return True

    def insert_one(self, document):
        self.documents.append(dict(document))
        return SimpleNamespace(inserted_id=document.get("_id"))

    def find_one(self, query, projection=None):
        for document in self.documents:
            if self._matches(document, query):
                return dict(document)
        return None

    def count_documents(self, query):
        return sum(self._matches(document, query) for document in self.documents)

    def update_one(self, query, update):
        for document in self.documents:
            if not self._matches(document, query):
                continue
            for key, value in update.get("$set", {}).items():
                document[key] = value
            for key, value in update.get("$inc", {}).items():
                document[key] = document.get(key, 0) + value
            return SimpleNamespace(modified_count=1)
        return SimpleNamespace(modified_count=0)


class AuthSessionTests(unittest.TestCase):
    def test_refresh_token_is_hashed_and_session_lifetime_follows_remember_me(self):
        collection = _Collection()
        database = SimpleNamespace(auth_sessions=collection)
        user_id = ObjectId()
        with patch.object(session_service.settings, "JWT_SECRET_KEY", "unit-test-secret-value-at-least-32-chars"), \
             patch.object(session_service, "create_access_token", return_value=("access-token", 900)):
            response = session_service.create_auth_session(database, user_id, remember_me=True)

        saved = collection.documents[0]
        self.assertNotEqual(response["refresh_token"], saved["refresh_token_hash"])
        self.assertEqual(session_service.hash_refresh_token(response["refresh_token"]), saved["refresh_token_hash"])
        self.assertTrue(saved["remember_me"])
        self.assertGreater(saved["expires_at"], datetime.now(timezone.utc))
        self.assertTrue(response["remember_me"])

    def test_refresh_rotation_revokes_old_session_and_preserves_remember_choice(self):
        user_id = ObjectId()
        old_token = "old-refresh-token-for-unit-test"
        collection = _Collection()
        collection.documents.append({
            "_id": "session-1",
            "user_id": user_id,
            "refresh_token_hash": session_service.hash_refresh_token(old_token),
            "remember_me": True,
            "expires_at": datetime.now(timezone.utc).replace(year=datetime.now(timezone.utc).year + 1),
            "revoked_at": None,
        })
        database = SimpleNamespace(auth_sessions=collection)
        with patch.object(session_service, "create_auth_session", return_value={"access_token": "rotated"}) as create:
            result = session_service.renew_auth_session(database, old_token)

        self.assertEqual(result["access_token"], "rotated")
        self.assertIsNotNone(collection.documents[0]["revoked_at"])
        create.assert_called_once_with(database, user_id, True)


class OtpServiceTests(unittest.TestCase):
    def setUp(self):
        self.database = SimpleNamespace(
            auth_otp_challenges=_Collection(),
            phone_verification_proofs=_Collection(),
        )

    def test_sms_code_is_provider_delivered_hashed_and_single_use(self):
        delivered = []
        with patch.object(otp_service.settings, "JWT_SECRET_KEY", "unit-test-secret-value-at-least-32-chars"), \
             patch.object(otp_service.settings, "AUTH_OTP_MAX_PER_DESTINATION_DAY", 5), \
             patch.object(otp_service.settings, "AUTH_OTP_MAX_PER_IP_DAY", 20), \
             patch.object(otp_service, "sms_provider_configured", return_value=True), \
             patch.object(otp_service, "_send_sms", side_effect=lambda destination, message: delivered.append(message)):
            response = otp_service.request_otp(
                self.database,
                destination="+919876543210",
                channel="sms",
                purpose="login",
                source_ip="127.0.0.1",
                app_hash="AbC123xyZ+9",
            )
            code = re.search(r"code is (\d{6})", delivered[0]).group(1)
            stored = self.database.auth_otp_challenges.documents[0]
            self.assertEqual(response["delivery_status"], "provider_accepted")
            self.assertNotIn(code, str(stored))
            self.assertTrue(delivered[0].endswith("AbC123xyZ+9"))
            verified = otp_service.verify_otp(
                self.database,
                verification_id=response["verification_id"],
                destination="+919876543210",
                purpose="login",
                code=code,
            )
            self.assertEqual(verified["channel"], "sms")
            with self.assertRaisesRegex(ValueError, "invalid or expired"):
                otp_service.verify_otp(
                    self.database,
                    verification_id=response["verification_id"],
                    destination="+919876543210",
                    purpose="login",
                    code=code,
                )

    def test_missing_sms_provider_fails_closed_without_creating_challenge(self):
        with patch.object(otp_service.settings, "JWT_SECRET_KEY", "unit-test-secret-value-at-least-32-chars"), \
             patch.object(otp_service, "sms_provider_configured", return_value=False):
            with self.assertRaises(otp_service.OtpProviderNotConfigured):
                otp_service.request_otp(
                    self.database,
                    destination="+919876543210",
                    channel="sms",
                    purpose="signup",
                )
        self.assertEqual(self.database.auth_otp_challenges.documents, [])

    def test_failed_attempts_increment_atomically_and_phone_proof_is_one_time(self):
        with patch.object(otp_service.settings, "JWT_SECRET_KEY", "unit-test-secret-value-at-least-32-chars"), \
             patch.object(otp_service.settings, "AUTH_OTP_MAX_PER_DESTINATION_DAY", 5), \
             patch.object(otp_service, "sms_provider_configured", return_value=True), \
             patch.object(otp_service, "_send_sms") as send_sms:
            response = otp_service.request_otp(
                self.database,
                destination="+919876543210",
                channel="sms",
                purpose="signup",
            )
            with self.assertRaisesRegex(ValueError, "invalid or expired"):
                otp_service.verify_otp(
                    self.database,
                    verification_id=response["verification_id"],
                    destination="+919876543210",
                    purpose="signup",
                    code="000000",
                )
            self.assertEqual(self.database.auth_otp_challenges.documents[0]["attempts"], 1)

        proof = otp_service.issue_phone_verification_token(self.database, "+919876543210")
        self.assertTrue(otp_service.consume_phone_verification_token(self.database, proof, "+919876543210"))
        self.assertFalse(otp_service.consume_phone_verification_token(self.database, proof, "+919876543210"))


class SignupConsentTests(unittest.TestCase):
    def test_signup_requires_explicit_account_creation_consent(self):
        payload = {
            "owner_name": "Test Owner",
            "email": "owner@example.com",
            "password": "a-safe-test-password",
            "phone": "+919876543210",
            "phone_verification_token": "x" * 48,
            "account_consent": False,
            "business_name": "Example Shop",
            "business_type": "Retail",
        }
        with self.assertRaisesRegex(Exception, "consent"):
            RegisterRequest.model_validate(payload)


if __name__ == "__main__":
    unittest.main()
