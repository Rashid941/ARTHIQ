"""Meta WhatsApp Cloud API boundary; no credentials or outbound sends are configured."""

import hashlib
import hmac
from dataclasses import dataclass
from typing import Any, Protocol


@dataclass(frozen=True)
class MetaWhatsAppConfig:
    access_token: str | None = None
    phone_number_id: str | None = None
    template_name: str | None = None
    template_language: str = "en"
    graph_api_version: str | None = None
    app_secret: str | None = None

    @property
    def is_configured(self) -> bool:
        return all((self.access_token, self.phone_number_id, self.template_name, self.graph_api_version))


class WhatsAppProvider(Protocol):
    @property
    def is_configured(self) -> bool: ...

    def build_invoice_template_payload(
        self,
        recipient: str,
        body_parameters: list[str],
        public_url_suffix: str,
        media_header_link: str | None = None,
    ) -> dict[str, Any]: ...


class MetaWhatsAppCloudProvider:
    """Payload builder for an approved media template with a dynamic URL button."""

    def __init__(self, config: MetaWhatsAppConfig | None = None):
        self.config = config or MetaWhatsAppConfig()

    @property
    def is_configured(self) -> bool:
        return self.config.is_configured

    def build_invoice_template_payload(
        self,
        recipient: str,
        body_parameters: list[str],
        public_url_suffix: str,
        media_header_link: str | None = None,
    ) -> dict[str, Any]:
        if not self.config.template_name:
            raise RuntimeError("Meta WhatsApp Cloud API is not connected.")
        if not recipient.isdigit() or not (8 <= len(recipient) <= 15):
            raise ValueError("A valid international-format recipient is required.")
        if not public_url_suffix or public_url_suffix.startswith(("http://", "https://", "/")):
            raise ValueError("The template URL button requires a dynamic URL suffix.")
        components: list[dict[str, Any]] = []
        if media_header_link:
            components.append({
                "type": "header",
                "parameters": [{"type": "image", "image": {"link": media_header_link}}],
            })
        if body_parameters:
            components.append({
                "type": "body",
                "parameters": [{"type": "text", "text": value} for value in body_parameters],
            })
        components.append({
            "type": "button",
            "sub_type": "url",
            "index": "0",
            "parameters": [{"type": "text", "text": public_url_suffix}],
        })
        return {
            "messaging_product": "whatsapp",
            "to": recipient,
            "type": "template",
            "template": {
                "name": self.config.template_name,
                "language": {"code": self.config.template_language},
                "components": components,
            },
        }

    def messages_endpoint(self) -> str | None:
        if not self.is_configured:
            return None
        return f"https://graph.facebook.com/{self.config.graph_api_version}/{self.config.phone_number_id}/messages"

    @staticmethod
    def verify_webhook_signature(raw_body: bytes, signature_header: str | None, app_secret: str | None) -> bool:
        if not app_secret or not signature_header or not signature_header.startswith("sha256="):
            return False
        expected = "sha256=" + hmac.new(app_secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
        return hmac.compare_digest(expected, signature_header)

    @staticmethod
    def extract_delivery_status_events(payload: dict[str, Any]) -> list[dict[str, str]]:
        """Return minimal status events without recipient IDs or message content."""
        allowed = {"sent", "delivered", "read", "failed"}
        results: list[dict[str, str]] = []
        for entry in payload.get("entry", []):
            for change in entry.get("changes", []):
                value = change.get("value", {})
                for status in value.get("statuses", []):
                    status_value = status.get("status")
                    message_id = status.get("id")
                    if status_value in allowed and isinstance(message_id, str):
                        results.append({
                            "message_id": message_id,
                            "status": status_value,
                            "timestamp": str(status.get("timestamp", "")),
                        })
        return results


def create_whatsapp_provider() -> MetaWhatsAppCloudProvider:
    """Read Meta configuration from environment-backed settings; never expose credentials."""
    from app.core.config import settings

    return MetaWhatsAppCloudProvider(MetaWhatsAppConfig(
        access_token=settings.WHATSAPP_ACCESS_TOKEN,
        phone_number_id=settings.WHATSAPP_PHONE_NUMBER_ID,
        template_name=settings.WHATSAPP_TEMPLATE_NAME,
        template_language=settings.WHATSAPP_TEMPLATE_LANGUAGE,
        graph_api_version=settings.WHATSAPP_GRAPH_API_VERSION,
        app_secret=settings.WHATSAPP_APP_SECRET,
    ))
