import io
import re
import threading
import unittest
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
import urllib.error
from urllib.parse import parse_qs
from unittest.mock import MagicMock, patch

from bson import ObjectId
from fastapi import HTTPException, Request, Response
from pydantic import ValidationError

from app.api import auth as auth_api
from app.api.auth import logout as logout_route
from app.core.security import verify_password
from app.schemas.auth import (
    OtpRequest,
    OtpVerifyRequest,
    PhoneLinkRequest,
    PhoneLinkVerifyRequest,
    RefreshTokenRequest,
    RegisterRequest,
)
from app.services import auth_service, otp_service, phone_link_service, session_service


class _Collection:
    def __init__(self):
        self.documents = []
        self._lock = threading.Lock()

    @staticmethod
    def _matches(document, query):
        for key, expected in query.items():
            actual = document.get(key)
            if isinstance(expected, dict):
                for operator, value in expected.items():
                    if operator == "$gte" and not (actual is not None and actual >= value):
                        return False
                    if operator == "$lte" and not (actual is not None and actual <= value):
                        return False
                    if operator == "$gt" and not (actual is not None and actual > value):
                        return False
                    if operator == "$lt" and not (actual is not None and actual < value):
                        return False
                    if operator == "$in" and actual not in value:
                        return False
                    if operator == "$ne" and actual == value:
                        return False
                    if operator == "$exists" and (key in document) != value:
                        return False
            elif actual != expected:
                return False
        return True

    def insert_one(self, document):
        with self._lock:
            self.documents.append(dict(document))
        return SimpleNamespace(inserted_id=document.get("_id"))

    def find_one(self, query, projection=None):
        with self._lock:
            for document in self.documents:
                if self._matches(document, query):
                    return dict(document)
        return None

    def find_one_and_update(self, query, update, return_document=None, sort=None):
        with self._lock:
            matches = [document for document in self.documents if self._matches(document, query)]
            if sort:
                for key, direction in reversed(sort):
                    matches.sort(key=lambda document: document.get(key), reverse=direction < 0)
            for document in matches:
                before = dict(document)
                for key, value in update.get("$set", {}).items():
                    document[key] = value
                for key, value in update.get("$inc", {}).items():
                    document[key] = document.get(key, 0) + value
                return dict(document) if return_document else before
        return None

    def find(self, query, projection=None):
        with self._lock:
            return [dict(document) for document in self.documents if self._matches(document, query)]

    def count_documents(self, query):
        with self._lock:
            return sum(self._matches(document, query) for document in self.documents)

    def update_one(self, query, update, upsert=False):
        with self._lock:
            for document in self.documents:
                if not self._matches(document, query):
                    continue
                for key, value in update.get("$set", {}).items():
                    document[key] = value
                for key, value in update.get("$inc", {}).items():
                    document[key] = document.get(key, 0) + value
                for key in update.get("$unset", {}):
                    document.pop(key, None)
                return SimpleNamespace(modified_count=1, upserted_id=None)
            if not upsert:
                return SimpleNamespace(modified_count=0, upserted_id=None)
            document = {
                key: value
                for key, value in query.items()
                if not key.startswith("$") and not isinstance(value, dict)
            }
            document.update(update.get("$setOnInsert", {}))
            for key, value in update.get("$set", {}).items():
                document[key] = value
            for key, value in update.get("$inc", {}).items():
                document[key] = document.get(key, 0) + value
            for key in update.get("$unset", {}):
                document.pop(key, None)
            self.documents.append(document)
            return SimpleNamespace(modified_count=0, upserted_id=document.get("_id"))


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
            auth_otp_rate_limit_slots=_Collection(),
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
             patch.object(otp_service.settings, "AUTH_OTP_EXPIRY_MINUTES", 5), \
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
            stored = self.database.auth_otp_challenges.documents[0]
            with self.assertRaisesRegex(ValueError, "invalid or expired"):
                otp_service.verify_otp(
                    self.database,
                    verification_id=response["verification_id"],
                    destination="owner@example.com",
                    purpose="password_reset",
                    code=code,
                )

        self.assertEqual(verified["provider"], "local")
        self.assertEqual(response["expires_in"], 300)
        self.assertEqual(stored["expires_at"] - stored["created_at"], timedelta(minutes=5))
        self.assertEqual(len(stored["code_hash"]), 64)
        self.assertNotIn("code", stored)
        self.assertNotIn(code, stored.values())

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

    def test_email_otp_stops_after_five_incorrect_attempts(self):
        delivered = []
        with patch.object(otp_service.settings, "JWT_SECRET_KEY", "unit-test-secret-value-at-least-32-chars"), \
             patch.object(otp_service.settings, "AUTH_OTP_MAX_ATTEMPTS", 5), \
             patch.object(otp_service, "email_provider_configured", return_value=True), \
             patch.object(otp_service, "_send_email", side_effect=lambda *_args: delivered.append(_args[2])):
            response = otp_service.request_otp(
                self.database,
                destination="owner@example.com",
                channel="email",
                purpose="password_reset",
            )
            actual_code = re.search(r"code is (\d{6})", delivered[0]).group(1)
            wrong_code = "000000" if actual_code != "000000" else "000001"

            for attempt in range(5):
                with self.subTest(attempt=attempt + 1):
                    with self.assertRaisesRegex(ValueError, "invalid or expired"):
                        otp_service.verify_otp(
                            self.database,
                            verification_id=response["verification_id"],
                            destination="owner@example.com",
                            purpose="password_reset",
                            code=wrong_code,
                        )

            self.assertEqual(self.database.auth_otp_challenges.documents[0]["attempts"], 5)
            with self.assertRaisesRegex(ValueError, "invalid or expired"):
                otp_service.verify_otp(
                    self.database,
                    verification_id=response["verification_id"],
                    destination="owner@example.com",
                    purpose="password_reset",
                    code=actual_code,
                )

        self.assertEqual(self.database.auth_otp_challenges.documents[0]["attempts"], 5)

    def test_unknown_reset_challenge_is_not_delivered_or_verifiable(self):
        with patch.object(otp_service.settings, "JWT_SECRET_KEY", "unit-test-secret-value-at-least-32-chars"), \
             patch.object(otp_service, "email_provider_configured", return_value=True), \
             patch.object(otp_service, "_send_email") as send_email:
            response = otp_service.request_otp(
                self.database,
                destination="unknown@example.com",
                channel="email",
                purpose="password_reset",
                deliver=False,
            )
            stored = self.database.auth_otp_challenges.documents[0]
            with self.assertRaisesRegex(ValueError, "invalid or expired"):
                otp_service.verify_otp(
                    self.database,
                    verification_id=response["verification_id"],
                    destination="unknown@example.com",
                    purpose="password_reset",
                    code="123456",
                )

        self.assertEqual(response["delivery_status"], "not_sent")
        self.assertEqual(stored["delivery_status"], "not_sent")
        self.assertIsNotNone(stored["code_hash"])
        self.assertNotIn("code", stored)
        send_email.assert_not_called()

    def _run_concurrent_sms_requests(
        self,
        destinations,
        source_ips,
        *,
        destination_limit,
        source_limit,
        resend_seconds,
    ):
        start = threading.Barrier(len(destinations))
        with patch.object(otp_service.settings, "JWT_SECRET_KEY", "unit-test-secret-value-at-least-32-chars"), \
             patch.object(otp_service.settings, "AUTH_OTP_MAX_PER_DESTINATION_DAY", destination_limit), \
             patch.object(otp_service.settings, "AUTH_OTP_MAX_PER_IP_DAY", source_limit), \
             patch.object(otp_service.settings, "AUTH_OTP_RESEND_SECONDS", resend_seconds), \
             patch.object(otp_service, "sms_provider_configured", return_value=True), \
             patch.object(otp_service, "_start_twilio_verification", return_value=None) as send_sms:
            def request(index):
                start.wait(timeout=5)
                try:
                    otp_service.request_otp(
                        self.database,
                        destination=destinations[index],
                        channel="sms",
                        purpose="login",
                        source_ip=source_ips[index],
                    )
                    return True
                except otp_service.OtpRateLimited:
                    return False

            with ThreadPoolExecutor(max_workers=len(destinations)) as executor:
                accepted = list(executor.map(request, range(len(destinations))))

        return sum(accepted), send_sms.call_count

    def test_concurrent_requests_cannot_exceed_destination_daily_limit(self):
        requests = 12
        accepted, provider_calls = self._run_concurrent_sms_requests(
            ["+16502530000"] * requests,
            [f"192.0.2.{index + 1}" for index in range(requests)],
            destination_limit=3,
            source_limit=20,
            resend_seconds=0,
        )

        self.assertEqual(accepted, 3)
        self.assertEqual(provider_calls, 3)
        self.assertEqual(len(self.database.auth_otp_challenges.documents), 3)

    def test_concurrent_requests_cannot_exceed_source_daily_limit(self):
        requests = 12
        accepted, provider_calls = self._run_concurrent_sms_requests(
            [f"+1650253{index:04d}" for index in range(requests)],
            ["192.0.2.1"] * requests,
            destination_limit=20,
            source_limit=2,
            resend_seconds=0,
        )

        self.assertEqual(accepted, 2)
        self.assertEqual(provider_calls, 2)
        self.assertEqual(len(self.database.auth_otp_challenges.documents), 2)

    def test_concurrent_requests_cannot_bypass_resend_cooldown(self):
        requests = 8
        accepted, provider_calls = self._run_concurrent_sms_requests(
            ["+16502530000"] * requests,
            [f"192.0.2.{index + 1}" for index in range(requests)],
            destination_limit=20,
            source_limit=20,
            resend_seconds=60,
        )

        self.assertEqual(accepted, 1)
        self.assertEqual(provider_calls, 1)
        self.assertEqual(len(self.database.auth_otp_challenges.documents), 1)

    def test_daily_limit_reserves_capacity_for_legacy_challenges(self):
        destination = "+16502530000"
        with patch.object(otp_service.settings, "JWT_SECRET_KEY", "unit-test-secret-value-at-least-32-chars"):
            self.database.auth_otp_challenges.insert_one({
                "_id": "legacy-challenge",
                "destination_key": otp_service._destination_digest(destination),
                "created_at": datetime.now(timezone.utc) - timedelta(hours=1),
            })

        accepted, provider_calls = self._run_concurrent_sms_requests(
            [destination] * 5,
            [f"192.0.2.{index + 1}" for index in range(5)],
            destination_limit=2,
            source_limit=10,
            resend_seconds=0,
        )

        self.assertEqual(accepted, 1)
        self.assertEqual(provider_calls, 1)

    def test_daily_destination_and_ip_limits_are_enforced(self):
        with patch.object(otp_service.settings, "JWT_SECRET_KEY", "unit-test-secret-value-at-least-32-chars"), \
             patch.object(otp_service.settings, "AUTH_OTP_MAX_PER_DESTINATION_DAY", 1), \
             patch.object(otp_service.settings, "AUTH_OTP_MAX_PER_IP_DAY", 20), \
             patch.object(otp_service.settings, "AUTH_OTP_RESEND_SECONDS", 0), \
             patch.object(otp_service, "email_provider_configured", return_value=True):
            otp_service.request_otp(
                self.database,
                destination="owner@example.com",
                channel="email",
                purpose="password_reset",
                source_ip="127.0.0.1",
                deliver=False,
            )
            with self.assertRaises(otp_service.OtpRateLimited):
                otp_service.request_otp(
                    self.database,
                    destination="owner@example.com",
                    channel="email",
                    purpose="password_reset",
                    source_ip="127.0.0.2",
                    deliver=False,
                )

        self.database = SimpleNamespace(
            auth_otp_challenges=_Collection(),
            auth_otp_rate_limit_slots=_Collection(),
            phone_verification_proofs=_Collection(),
        )
        with patch.object(otp_service.settings, "JWT_SECRET_KEY", "unit-test-secret-value-at-least-32-chars"), \
             patch.object(otp_service.settings, "AUTH_OTP_MAX_PER_DESTINATION_DAY", 5), \
             patch.object(otp_service.settings, "AUTH_OTP_MAX_PER_IP_DAY", 1), \
             patch.object(otp_service.settings, "AUTH_OTP_RESEND_SECONDS", 0), \
             patch.object(otp_service, "email_provider_configured", return_value=True):
            otp_service.request_otp(
                self.database,
                destination="owner@example.com",
                channel="email",
                purpose="password_reset",
                source_ip="127.0.0.1",
                deliver=False,
            )
            with self.assertRaises(otp_service.OtpRateLimited):
                otp_service.request_otp(
                    self.database,
                    destination="other@example.com",
                    channel="email",
                    purpose="password_reset",
                    source_ip="127.0.0.1",
                    deliver=False,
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

    def test_phone_link_challenge_is_account_bound_and_single_use(self):
        user_id = ObjectId()
        with patch.object(otp_service.settings, "JWT_SECRET_KEY", "unit-test-secret-value-at-least-32-chars"), \
             patch.object(otp_service, "sms_provider_configured", return_value=True), \
             patch.object(
                 otp_service,
                 "_twilio_verify_request",
                 side_effect=[
                     {"status": "pending", "sid": "VE" + "a" * 32},
                     {"status": "approved"},
                 ],
             ) as twilio_request:
            response = otp_service.request_otp(
                self.database,
                destination="+16502530000",
                channel="sms",
                purpose="phone_link",
                account_id=str(user_id),
            )
            stored = self.database.auth_otp_challenges.documents[0]
            self.assertEqual(stored["account_id"], str(user_id))
            self.assertEqual(stored["provider_verification_sid"], "VE" + "a" * 32)
            self.assertNotIn("destination", stored)
            self.assertIsNone(stored["code_hash"])

            with self.assertRaisesRegex(ValueError, "invalid or expired"):
                otp_service.verify_otp(
                    self.database,
                    verification_id=response["verification_id"],
                    destination="+16502530000",
                    purpose="phone_link",
                    code="123456",
                    account_id=str(ObjectId()),
                )
            self.assertEqual(twilio_request.call_count, 1)

            verified = otp_service.verify_otp(
                self.database,
                verification_id=response["verification_id"],
                destination="+16502530000",
                purpose="phone_link",
                code="123456",
                account_id=str(user_id),
            )
            self.assertEqual(verified["account_id"], str(user_id))

            with self.assertRaisesRegex(ValueError, "invalid or expired"):
                otp_service.verify_otp(
                    self.database,
                    verification_id=response["verification_id"],
                    destination="+16502530000",
                    purpose="phone_link",
                    code="123456",
                    account_id=str(user_id),
                )

        self.assertEqual(twilio_request.call_count, 2)

    def test_phone_link_requires_account_binding(self):
        with patch.object(otp_service.settings, "JWT_SECRET_KEY", "unit-test-secret-value-at-least-32-chars"):
            with self.assertRaisesRegex(ValueError, "bound to an account"):
                otp_service.request_otp(
                    self.database,
                    destination="+16502530000",
                    channel="sms",
                    purpose="phone_link",
                    deliver=False,
                )
            with self.assertRaisesRegex(ValueError, "requires an account"):
                otp_service.verify_otp(
                    self.database,
                    verification_id="phone-link-verification-id-0001",
                    destination="+16502530000",
                    purpose="phone_link",
                    code="123456",
                )

        self.assertEqual(self.database.auth_otp_challenges.documents, [])

    def test_phone_link_attempt_limit_and_resend_cooldown_are_enforced(self):
        user_id = str(ObjectId())
        with patch.object(otp_service.settings, "JWT_SECRET_KEY", "unit-test-secret-value-at-least-32-chars"), \
             patch.object(otp_service.settings, "AUTH_OTP_MAX_ATTEMPTS", 5), \
             patch.object(otp_service.settings, "AUTH_OTP_RESEND_SECONDS", 60), \
             patch.object(otp_service, "sms_provider_configured", return_value=True), \
             patch.object(
                 otp_service,
                 "_twilio_verify_request",
                 side_effect=[{"status": "pending"}] * 6,
             ) as twilio_request:
            response = otp_service.request_otp(
                self.database,
                destination="+16502530000",
                channel="sms",
                purpose="phone_link",
                account_id=user_id,
            )
            with self.assertRaises(otp_service.OtpRateLimited):
                otp_service.request_otp(
                    self.database,
                    destination="+16502530000",
                    channel="sms",
                    purpose="phone_link",
                    account_id=user_id,
                )

            for _ in range(5):
                with self.assertRaisesRegex(ValueError, "invalid or expired"):
                    otp_service.verify_otp(
                        self.database,
                        verification_id=response["verification_id"],
                        destination="+16502530000",
                        purpose="phone_link",
                        code="123456",
                        account_id=user_id,
                    )

            with self.assertRaisesRegex(ValueError, "invalid or expired"):
                otp_service.verify_otp(
                    self.database,
                    verification_id=response["verification_id"],
                    destination="+16502530000",
                    purpose="phone_link",
                    code="123456",
                    account_id=user_id,
                )

        self.assertEqual(self.database.auth_otp_challenges.documents[0]["attempts"], 5)
        self.assertEqual(twilio_request.call_count, 6)

    def test_concurrent_verification_reserves_attempts_before_provider_checks(self):
        user_id = str(ObjectId())
        with patch.object(otp_service.settings, "JWT_SECRET_KEY", "unit-test-secret-value-at-least-32-chars"), \
             patch.object(otp_service.settings, "AUTH_OTP_MAX_ATTEMPTS", 1):
            with patch.object(otp_service, "sms_provider_configured", return_value=True), \
                 patch.object(otp_service, "_twilio_verify_request", return_value={"status": "pending"}):
                response = otp_service.request_otp(
                    self.database,
                    destination="+16502530000",
                    channel="sms",
                    purpose="phone_link",
                    account_id=user_id,
                )

            provider_check_started = threading.Event()
            release_provider_check = threading.Event()
            provider_check_lock = threading.Lock()
            provider_check_count = 0

            def check_provider(_destination, _code):
                nonlocal provider_check_count
                with provider_check_lock:
                    provider_check_count += 1
                    call_number = provider_check_count
                if call_number == 1:
                    provider_check_started.set()
                    self.assertTrue(release_provider_check.wait(timeout=2))
                return False

            def verify_once():
                with self.assertRaisesRegex(ValueError, "invalid or expired"):
                    otp_service.verify_otp(
                        self.database,
                        verification_id=response["verification_id"],
                        destination="+16502530000",
                        purpose="phone_link",
                        code="123456",
                        account_id=user_id,
                    )

            with patch.object(otp_service, "_check_twilio_verification", side_effect=check_provider):
                with ThreadPoolExecutor(max_workers=2) as executor:
                    first = executor.submit(verify_once)
                    self.assertTrue(provider_check_started.wait(timeout=2))
                    second = executor.submit(verify_once)
                    second.result(timeout=2)
                    release_provider_check.set()
                    first.result(timeout=2)

        self.assertEqual(provider_check_count, 1)
        self.assertEqual(self.database.auth_otp_challenges.documents[0]["attempts"], 1)

    def test_twilio_failure_stores_only_numeric_provider_metadata(self):
        error = urllib.error.HTTPError(
            "https://verify.twilio.com",
            400,
            "Bad Request",
            {},
            io.BytesIO(b'{"code":21608,"message":"sensitive provider message"}'),
        )
        with patch.object(otp_service.settings, "JWT_SECRET_KEY", "unit-test-secret-value-at-least-32-chars"), \
             patch.object(otp_service, "sms_provider_configured", return_value=True), \
             patch.object(otp_service.urllib.request, "urlopen", side_effect=error):
            with self.assertRaises(otp_service.OtpDeliveryFailed):
                otp_service.request_otp(
                    self.database,
                    destination="+16502530000",
                    channel="sms",
                    purpose="phone_link",
                    account_id=str(ObjectId()),
                )

        challenge = self.database.auth_otp_challenges.documents[0]
        self.assertEqual(challenge["delivery_status"], "failed")
        self.assertEqual(challenge["provider_http_status"], 400)
        self.assertEqual(challenge["provider_error_code"], 21608)
        self.assertNotIn("message", challenge)
        self.assertNotIn("destination", challenge)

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


class PasswordResetRouteTests(unittest.TestCase):
    def setUp(self):
        self.user_id = ObjectId()
        self.database = SimpleNamespace(
            users=_Collection(),
            auth_otp_challenges=_Collection(),
            auth_otp_rate_limit_slots=_Collection(),
        )
        self.database.users.documents.append({
            "_id": self.user_id,
            "email_normalized": "owner@example.com",
            "is_active": True,
            "password_hash": "old-password-hash",
        })
        self.request = SimpleNamespace(client=None)

    def _request(self, destination):
        return auth_api.request_auth_otp(
            OtpRequest(
                destination=destination,
                channel="email",
                purpose="password_reset",
            ),
            self.request,
            self.database,
        )

    def test_reset_request_response_does_not_disclose_account_or_delivery_status(self):
        results = [
            {
                "verification_id": "known-account-verification-id-0001",
                "expires_in": 300,
                "resend_after": 60,
                "delivery_status": "provider_accepted",
            },
            {
                "verification_id": "unknown-account-verification-id-001",
                "expires_in": 300,
                "resend_after": 60,
                "delivery_status": "not_sent",
            },
        ]
        delivery_flags = []

        def fake_request_otp(_database, **kwargs):
            delivery_flags.append(kwargs["deliver"])
            return results[len(delivery_flags) - 1]

        with patch.object(auth_api, "request_otp", side_effect=fake_request_otp):
            registered = self._request("owner@example.com")
            unknown = self._request("unknown@example.com")

        self.assertEqual(delivery_flags, [True, False])
        self.assertEqual(registered.keys(), unknown.keys())
        self.assertEqual(registered["message"], unknown["message"])
        self.assertNotIn("delivery_status", registered)
        self.assertNotIn("delivery_status", unknown)
        self.assertEqual(registered["expires_in"], unknown["expires_in"])
        self.assertEqual(registered["resend_after"], unknown["resend_after"])

    def test_reset_delivery_failure_returns_same_generic_acknowledgement(self):
        for error in (
            otp_service.OtpDeliveryFailed("SMTP error with sensitive details"),
            otp_service.OtpProviderNotConfigured("provider configuration details"),
            otp_service.OtpRateLimited("destination-specific rate limit"),
        ):
            with self.subTest(error=type(error).__name__), patch.object(
                auth_api,
                "request_otp",
                side_effect=error,
            ), patch.object(auth_api.logger, "warning") as warning:
                response = self._request("owner@example.com")

            self.assertEqual(
                response["message"],
                "If this email belongs to an active ARTHIQ account, a password reset code has been requested.",
            )
            self.assertNotIn("delivery_status", response)
            self.assertNotIn("owner@example.com", str(warning.call_args))
            self.assertNotIn("sensitive details", str(warning.call_args))

    def test_valid_reset_hashes_password_revokes_sessions_and_cannot_be_reused(self):
        delivered = []
        with patch.object(
            otp_service.settings,
            "JWT_SECRET_KEY",
            "unit-test-secret-value-at-least-32-chars",
        ), patch.object(otp_service, "email_provider_configured", return_value=True), patch.object(
            otp_service,
            "_send_email",
            side_effect=lambda *_args: delivered.append(_args[2]),
        ):
            request_result = otp_service.request_otp(
                self.database,
                destination="owner@example.com",
                channel="email",
                purpose="password_reset",
            )
            code = re.search(r"code is (\d{6})", delivered[0]).group(1)
            valid_request = OtpVerifyRequest(
                verification_id=request_result["verification_id"],
                destination="owner@example.com",
                channel="email",
                purpose="password_reset",
                code=code,
                new_password="NewPassword123!",
            )
            wrong_purpose = OtpVerifyRequest(
                verification_id=request_result["verification_id"],
                destination="owner@example.com",
                channel="email",
                purpose="email_verification",
                code=code,
            )

            with patch.object(auth_api, "revoke_user_sessions") as revoke_sessions, patch.object(
                auth_api,
                "create_auth_session",
            ) as create_session:
                with self.assertRaises(HTTPException) as invalid_authorization:
                    auth_api.verify_auth_otp(wrong_purpose, Response(), self.database)
                self.assertEqual(invalid_authorization.exception.status_code, 400)
                self.assertEqual(self.database.users.documents[0]["password_hash"], "old-password-hash")

                result = auth_api.verify_auth_otp(valid_request, Response(), self.database)
                self.assertTrue(result["verified"])
                self.assertTrue(result["password_reset"])
                self.assertNotIn("access_token", result)

                saved_hash = self.database.users.documents[0]["password_hash"]
                self.assertNotEqual(saved_hash, "old-password-hash")
                self.assertTrue(verify_password("NewPassword123!", saved_hash))
                revoke_sessions.assert_called_once_with(self.database, self.user_id)
                create_session.assert_not_called()

                with self.assertRaises(HTTPException) as reused_otp:
                    auth_api.verify_auth_otp(valid_request, Response(), self.database)
                self.assertEqual(reused_otp.exception.status_code, 400)
                revoke_sessions.assert_called_once_with(self.database, self.user_id)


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


class PhoneLinkServiceTests(unittest.TestCase):
    def setUp(self):
        self.user_id = ObjectId()
        self.database = SimpleNamespace(
            users=_Collection(),
            auth_otp_challenges=_Collection(),
            auth_otp_rate_limit_slots=_Collection(),
            phone_verification_proofs=_Collection(),
        )
        self.database.users.documents.append({
            "_id": self.user_id,
            "email_normalized": "owner@example.com",
            "is_active": True,
            "owner_name": "Test Owner",
        })

    def test_request_binds_challenge_to_authenticated_user_without_saving_unverified_phone(self):
        with patch.object(
            phone_link_service,
            "request_otp",
            return_value={
                "verification_id": "phone-link-verification-id-0001",
                "expires_in": 300,
                "resend_after": 60,
                "delivery_status": "provider_accepted",
            },
        ) as request_otp:
            result = phone_link_service.request_phone_link_code(
                self.database,
                user_id=self.user_id,
                phone="+1 (650) 253-0000",
                source_ip="127.0.0.1",
                app_hash="AbC123xyZ+9",
            )

        self.assertEqual(result["delivery_status"], "provider_accepted")
        request_otp.assert_called_once()
        self.assertEqual(request_otp.call_args.kwargs["destination"], "+16502530000")
        self.assertEqual(request_otp.call_args.kwargs["account_id"], str(self.user_id))
        self.assertNotIn("phone", self.database.users.documents[0])
        self.assertNotIn("phone_verified", self.database.users.documents[0])

    def test_request_rejects_number_owned_by_another_account_before_sending(self):
        self.database.users.documents.append({
            "_id": ObjectId(),
            "phone": "+16502530000",
            "phone_verified": True,
            "is_active": True,
        })
        with patch.object(phone_link_service, "request_otp") as request_otp:
            with self.assertRaises(phone_link_service.PhoneLinkConflict):
                phone_link_service.request_phone_link_code(
                    self.database,
                    user_id=self.user_id,
                    phone="+16502530000",
                    source_ip=None,
                    app_hash=None,
                )

        request_otp.assert_not_called()
        self.assertNotIn("phone", self.database.users.documents[0])

    def test_requesting_a_number_change_preserves_the_existing_verified_number(self):
        old_phone = "+14155552671"
        self.database.users.documents[0].update({
            "phone": old_phone,
            "phone_verified": True,
            "phone_verified_at": datetime.now(timezone.utc),
        })
        with patch.object(
            phone_link_service,
            "request_otp",
            return_value={"verification_id": "phone-link-verification-id-0002"},
        ):
            phone_link_service.request_phone_link_code(
                self.database,
                user_id=self.user_id,
                phone="+16502530000",
                source_ip=None,
                app_hash=None,
            )

        self.assertEqual(self.database.users.documents[0]["phone"], old_phone)
        self.assertTrue(self.database.users.documents[0]["phone_verified"])

    def test_successful_verification_saves_only_server_verified_phone(self):
        old_phone = "+14155552671"
        new_phone = "+16502530000"
        self.database.users.documents[0].update({
            "phone": old_phone,
            "phone_verified": True,
            "phone_verified_at": datetime.now(timezone.utc),
        })
        with patch.object(phone_link_service, "verify_otp") as verify_otp:
            result = phone_link_service.verify_phone_link_code(
                self.database,
                user_id=self.user_id,
                verification_id="phone-link-verification-id-0003",
                phone=new_phone,
                code="123456",
            )

        verify_otp.assert_called_once_with(
            self.database,
            verification_id="phone-link-verification-id-0003",
            destination=new_phone,
            purpose="phone_link",
            code="123456",
            account_id=str(self.user_id),
        )
        user = self.database.users.documents[0]
        self.assertEqual(user["phone"], new_phone)
        self.assertTrue(user["phone_verified"])
        self.assertIsInstance(user["phone_verified_at"], datetime)
        self.assertEqual(result, {
            "verified": True,
            "phone_verified": True,
            "phone_masked": "***0000",
        })

    def test_invalid_otp_leaves_existing_verified_number_unchanged(self):
        old_phone = "+14155552671"
        self.database.users.documents[0].update({
            "phone": old_phone,
            "phone_verified": True,
            "phone_verified_at": datetime.now(timezone.utc),
        })
        with patch.object(
            phone_link_service,
            "verify_otp",
            side_effect=ValueError("Verification code is invalid or expired. Request a new code."),
        ):
            with self.assertRaisesRegex(ValueError, "invalid or expired"):
                phone_link_service.verify_phone_link_code(
                    self.database,
                    user_id=self.user_id,
                    verification_id="phone-link-verification-id-0004",
                    phone="+16502530000",
                    code="000000",
                )

        self.assertEqual(self.database.users.documents[0]["phone"], old_phone)
        self.assertTrue(self.database.users.documents[0]["phone_verified"])

    def test_unauthenticated_request_is_rejected_by_auth_dependency(self):
        with self.assertRaises(HTTPException) as error:
            auth_api.get_current_user_id(None, self.database)

        self.assertEqual(error.exception.status_code, 401)


class PhoneLinkSchemaTests(unittest.TestCase):
    def test_request_normalizes_e164_and_rejects_client_identity_fields(self):
        request = PhoneLinkRequest(phone="+1 (650) 253-0000")
        self.assertEqual(request.phone, "+16502530000")

        with self.assertRaises(ValidationError):
            PhoneLinkRequest.model_validate({
                "phone": "+16502530000",
                "user_id": str(ObjectId()),
                "phone_verified": True,
            })

    def test_request_and_verify_schemas_reject_invalid_phone_or_code(self):
        with self.assertRaises(ValidationError):
            PhoneLinkRequest(phone="+123")

        with self.assertRaises(ValidationError):
            PhoneLinkVerifyRequest(
                verification_id="phone-link-verification-id-0005",
                phone="+16502530000",
                code="12x456",
            )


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

    def test_reset_password_requires_valid_password_length(self):
        common = {
            "verification_id": "verification-id-for-unit-test",
            "destination": "owner@example.com",
            "channel": "email",
            "purpose": "password_reset",
            "code": "123456",
        }

        for password in ("short", "p" * 129):
            with self.subTest(password_length=len(password)):
                with self.assertRaises(Exception):
                    OtpVerifyRequest.model_validate({**common, "new_password": password})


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
