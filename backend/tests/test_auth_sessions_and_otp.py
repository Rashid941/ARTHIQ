import re
import unittest
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from urllib.parse import parse_qs
from unittest.mock import MagicMock, patch

from bson import ObjectId
from fastapi import Request, Response

from app.api.auth import logout as logout_route
from app.schemas.auth import OtpVerifyRequest, RefreshTokenRequest, RegisterRequest
from app.services import auth_service, otp_service, session_service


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

    def find(self, query, projection=None):
        return [dict(document) for document in self.documents if self._matches(document, query)]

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

    def test_logout_route_revokes_refresh_session_and_clears_cookie(self):
        user_id = ObjectId()
        refresh_token = "refresh-token-for-logout-unit-test-0001"
        collection = _Collection()
        collection.documents.append({
            "_id": "session-logout-test",
            "user_id": user_id,
            "refresh_token_hash": session_service.hash_refresh_token(refresh_token),
            "remember_me": True,
            "expires_at": datetime.now(timezone.utc) + timedelta(hours=1),
            "revoked_at": None,
        })
        database = SimpleNamespace(auth_sessions=collection)
        request = Request({
            "type": "http",
            "http_version": "1.1",
            "method": "POST",
            "scheme": "http",
            "path": "/api/auth/logout",
            "raw_path": b"/api/auth/logout",
            "query_string": b"",
            "headers": [],
            "server": ("testserver", 80),
            "client": ("127.0.0.1", 12345),
        })
        response = Response()

        result = logout_route(
            RefreshTokenRequest(refresh_token=refresh_token),
            request,
            response,
            database,
        )

        self.assertTrue(result["logged_out"])
        self.assertFalse(session_service.auth_session_is_active(database, "session-logout-test", user_id))
        self.assertIn("max-age=0", response.headers["set-cookie"].lower())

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

    def test_sms_otp_uses_twilio_verify_and_keeps_code_out_of_database(self):
        with patch.object(otp_service.settings, "JWT_SECRET_KEY", "unit-test-secret-value-at-least-32-chars"), \
             patch.object(otp_service.settings, "AUTH_OTP_MAX_PER_DESTINATION_DAY", 5), \
             patch.object(otp_service.settings, "AUTH_OTP_MAX_PER_IP_DAY", 20), \
             patch.object(otp_service, "sms_provider_configured", return_value=True), \
             patch.object(
                 otp_service,
                 "_twilio_verify_request",
                 side_effect=[{"status": "pending"}, {"status": "approved"}],
             ) as twilio_request:
            response = otp_service.request_otp(
                self.database,
                destination="+919876543210",
                channel="sms",
                purpose="login",
                source_ip="127.0.0.1",
                app_hash="AbC123xyZ+9",
            )
            stored = self.database.auth_otp_challenges.documents[0]
            self.assertEqual(response["delivery_status"], "provider_accepted")
            self.assertEqual(stored["provider"], "twilio_verify")
            self.assertIsNone(stored["code_hash"])
            self.assertEqual(twilio_request.call_args_list[0].args[1]["AppHash"], "AbC123xyZ+9")
            verified = otp_service.verify_otp(
                self.database,
                verification_id=response["verification_id"],
                destination="+919876543210",
                purpose="login",
                code="123456",
            )
            self.assertEqual(verified["channel"], "sms")
            self.assertEqual(twilio_request.call_args_list[1].args[1], {
                "To": "+919876543210",
                "Code": "123456",
            })
            with self.assertRaisesRegex(ValueError, "invalid or expired"):
                otp_service.verify_otp(
                    self.database,
                    verification_id=response["verification_id"],
                    destination="+919876543210",
                    purpose="login",
                    code="123456",
                )

    def test_twilio_pending_verification_rejects_code_and_increments_attempts(self):
        with patch.object(otp_service.settings, "JWT_SECRET_KEY", "unit-test-secret-value-at-least-32-chars"), \
             patch.object(otp_service, "sms_provider_configured", return_value=True), \
             patch.object(
                 otp_service,
                 "_twilio_verify_request",
                 side_effect=[{"status": "pending"}, {"status": "pending"}],
             ):
            response = otp_service.request_otp(
                self.database,
                destination="+919876543210",
                channel="sms",
                purpose="login",
            )
            with self.assertRaisesRegex(ValueError, "invalid or expired"):
                otp_service.verify_otp(
                    self.database,
                    verification_id=response["verification_id"],
                    destination="+919876543210",
                    purpose="login",
                    code="123456",
                )

        self.assertEqual(self.database.auth_otp_challenges.documents[0]["attempts"], 1)

    def test_twilio_rate_limit_consumes_failed_challenge(self):
        with patch.object(otp_service.settings, "JWT_SECRET_KEY", "unit-test-secret-value-at-least-32-chars"), \
             patch.object(otp_service, "sms_provider_configured", return_value=True), \
             patch.object(
                 otp_service,
                 "_twilio_verify_request",
                 side_effect=otp_service.OtpRateLimited("provider limit"),
             ):
            with self.assertRaises(otp_service.OtpRateLimited):
                otp_service.request_otp(
                    self.database,
                    destination="+919876543210",
                    channel="sms",
                    purpose="login",
                )

        challenge = self.database.auth_otp_challenges.documents[0]
        self.assertEqual(challenge["delivery_status"], "rate_limited")
        self.assertIsNotNone(challenge["consumed_at"])

    def test_twilio_verify_request_uses_verify_endpoint_and_form_auth(self):
        response = MagicMock()
        response.status = 200
        response.read.return_value = b'{"status":"pending"}'
        response.__enter__.return_value = response
        with patch.object(otp_service.settings, "TWILIO_ACCOUNT_SID", "AC" + "1" * 32), \
             patch.object(otp_service.settings, "TWILIO_AUTH_TOKEN", "test-token"), \
             patch.object(otp_service.settings, "TWILIO_VERIFY_SERVICE_SID", "VA" + "2" * 32), \
             patch.object(otp_service.urllib.request, "urlopen", return_value=response) as urlopen:
            result = otp_service._twilio_verify_request(
                "Verifications",
                {"To": "+919876543210", "Channel": "sms", "AppHash": "AbC123xyZ+9"},
            )

        request = urlopen.call_args.args[0]
        self.assertEqual(result["status"], "pending")
        self.assertIn("https://verify.twilio.com/v2/Services/VA", request.full_url)
        self.assertEqual(
            parse_qs(request.data.decode("utf-8")),
            {"To": ["+919876543210"], "Channel": ["sms"], "AppHash": ["AbC123xyZ+9"]},
        )
        self.assertTrue(request.get_header("Authorization").startswith("Basic "))

    def test_email_otp_remains_locally_verified(self):
        delivered = []
        with patch.object(otp_service.settings, "JWT_SECRET_KEY", "unit-test-secret-value-at-least-32-chars"), \
             patch.object(otp_service, "email_provider_configured", return_value=True), \
             patch.object(otp_service, "_send_email", side_effect=lambda *_args: delivered.append(_args[2])):
            response = otp_service.request_otp(
                self.database,
                destination="owner@example.com",
                channel="email",
                purpose="password_reset",
            )
            code = re.search(r"code is (\d{6})", delivered[0]).group(1)
            verified = otp_service.verify_otp(
                self.database,
                verification_id=response["verification_id"],
                destination="owner@example.com",
                purpose="password_reset",
                code=code,
            )

        self.assertEqual(verified["provider"], "local")

    def test_email_otp_rejects_wrong_code_and_rate_limits_resend(self):
        delivered = []
        with patch.object(otp_service.settings, "JWT_SECRET_KEY", "unit-test-secret-value-at-least-32-chars"), \
             patch.object(otp_service.settings, "AUTH_OTP_RESEND_SECONDS", 60), \
             patch.object(otp_service, "email_provider_configured", return_value=True), \
             patch.object(otp_service, "_send_email", side_effect=lambda *_args: delivered.append(_args[2])) as send_email:
            response = otp_service.request_otp(
                self.database,
                destination="owner@example.com",
                channel="email",
                purpose="password_reset",
            )
            actual_code = re.search(r"code is (\d{6})", delivered[0]).group(1)
            wrong_code = "000000" if actual_code != "000000" else "000001"

            with self.assertRaisesRegex(ValueError, "invalid or expired"):
                otp_service.verify_otp(
                    self.database,
                    verification_id=response["verification_id"],
                    destination="owner@example.com",
                    purpose="password_reset",
                    code=wrong_code,
                )

            with self.assertRaises(otp_service.OtpRateLimited):
                otp_service.request_otp(
                    self.database,
                    destination="owner@example.com",
                    channel="email",
                    purpose="password_reset",
                )

        self.assertEqual(self.database.auth_otp_challenges.documents[0]["attempts"], 1)
        self.assertEqual(len(self.database.auth_otp_challenges.documents), 1)
        send_email.assert_called_once()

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
             patch.object(otp_service, "_twilio_verify_request", return_value={"status": "pending"}):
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

    def test_expired_challenge_is_rejected(self):
        now = datetime.now(timezone.utc)
        challenge_id = "expired-verification-challenge"
        destination = "owner@example.com"
        self.database.auth_otp_challenges.documents.append({
            "_id": challenge_id,
            "destination_key": otp_service._destination_digest(destination),
            "purpose": "password_reset",
            "expires_at": now - timedelta(seconds=1),
            "consumed_at": None,
            "delivery_status": "provider_accepted",
            "attempts": 0,
            "code_hash": otp_service._code_digest(challenge_id, "123456"),
        })

        with self.assertRaisesRegex(ValueError, "invalid or expired"):
            otp_service.verify_otp(
                self.database,
                verification_id=challenge_id,
                destination=destination,
                purpose="password_reset",
                code="123456",
            )

    def test_resend_is_rate_limited_without_creating_another_challenge(self):
        with patch.object(otp_service.settings, "JWT_SECRET_KEY", "unit-test-secret-value-at-least-32-chars"), \
             patch.object(otp_service.settings, "AUTH_OTP_RESEND_SECONDS", 60), \
             patch.object(otp_service, "sms_provider_configured", return_value=True), \
             patch.object(otp_service, "_twilio_verify_request", return_value={"status": "pending"}):
            otp_service.request_otp(
                self.database,
                destination="+919876543210",
                channel="sms",
                purpose="login",
            )
            with self.assertRaises(otp_service.OtpRateLimited):
                otp_service.request_otp(
                    self.database,
                    destination="+919876543210",
                    channel="sms",
                    purpose="login",
                )

        self.assertEqual(len(self.database.auth_otp_challenges.documents), 1)


class AuthProfileTests(unittest.TestCase):
    def test_profile_returns_backend_verification_state_and_only_a_masked_phone(self):
        user_id = ObjectId()
        users = _Collection()
        users.documents.append({
            "_id": user_id,
            "owner_name": "Test Owner",
            "email": "owner@example.com",
            "phone": "+919876543210",
            "email_verified": False,
            "phone_verified": True,
            "is_active": True,
            "password_hash": "must-not-be-returned",
        })
        database = SimpleNamespace(
            users=users,
            business_memberships=_Collection(),
            businesses=_Collection(),
        )

        with patch.object(auth_service, "get_database", return_value=database):
            profile = auth_service.get_user_profile(user_id)

        self.assertFalse(profile["email_verified"])
        self.assertTrue(profile["phone_verified"])
        self.assertEqual(profile["phone_masked"], "***3210")
        self.assertNotIn("phone", profile)
        self.assertNotIn("password_hash", profile)

    def test_missing_verification_fields_remain_unknown(self):
        user_id = ObjectId()
        users = _Collection()
        users.documents.append({
            "_id": user_id,
            "owner_name": "Test Owner",
            "email": "owner@example.com",
            "is_active": True,
        })
        database = SimpleNamespace(
            users=users,
            business_memberships=_Collection(),
            businesses=_Collection(),
        )

        with patch.object(auth_service, "get_database", return_value=database):
            profile = auth_service.get_user_profile(user_id)

        self.assertIsNone(profile["email_verified"])
        self.assertIsNone(profile["phone_verified"])
        self.assertIsNone(profile["phone_masked"])

    def test_email_login_enforces_verification_only_when_provider_is_available(self):
        user_id = ObjectId()
        users = _Collection()
        users.documents.append({
            "_id": user_id,
            "email_normalized": "owner@example.com",
            "password_hash": "test-hash",
            "email_verified": False,
            "is_active": True,
        })
        database = SimpleNamespace(users=users)

        with patch.object(auth_service, "get_database", return_value=database), \
             patch.object(auth_service, "verify_password", return_value=True), \
             patch.object(auth_service, "email_provider_configured", return_value=False):
            self.assertEqual(
                auth_service.authenticate_user("owner@example.com", "test-password")["user_id"],
                str(user_id),
            )

        with patch.object(auth_service, "get_database", return_value=database), \
             patch.object(auth_service, "verify_password", return_value=True), \
             patch.object(auth_service, "email_provider_configured", return_value=True):
            with self.assertRaisesRegex(ValueError, "Verify your email address"):
                auth_service.authenticate_user("owner@example.com", "test-password")

    def test_invalid_password_is_rejected(self):
        users = _Collection()
        users.documents.append({
            "_id": ObjectId(),
            "email_normalized": "owner@example.com",
            "password_hash": "test-hash",
            "is_active": True,
        })
        database = SimpleNamespace(users=users)

        with patch.object(auth_service, "get_database", return_value=database), \
             patch.object(auth_service, "verify_password", return_value=False):
            with self.assertRaisesRegex(ValueError, "Invalid email or password"):
                auth_service.authenticate_user("owner@example.com", "incorrect-test-password")


class OtpSchemaTests(unittest.TestCase):
    def test_manual_otp_must_be_exactly_six_digits(self):
        common = {
            "verification_id": "verification-id-for-unit-test",
            "destination": "+919876543210",
            "channel": "sms",
            "purpose": "login",
        }
        OtpVerifyRequest.model_validate({**common, "code": "123456"})

        for code in ("12345", "1234567", "12a456"):
            with self.subTest(code_length=len(code)):
                with self.assertRaises(Exception):
                    OtpVerifyRequest.model_validate({**common, "code": code})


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
