from fastapi import APIRouter, Depends, HTTPException, Request, Response

from app.core.config import settings
from app.core.database import get_database
from app.schemas.public_invoice import PublicInvoiceResponse
from app.services.public_invoice_service import (
    consume_public_invoice_rate_limit,
    resolve_public_invoice,
)


router = APIRouter(prefix="/public/invoices", tags=["Public invoices"])


@router.get("/{token}", response_model=PublicInvoiceResponse)
def get_public_invoice(token: str, request: Request, response: Response, database=Depends(get_database)):
    response.headers["Cache-Control"] = "no-store"
    response.headers["Referrer-Policy"] = "no-referrer"
    response.headers["X-Content-Type-Options"] = "nosniff"
    host = request.client.host if request.client else "unknown"
    if not consume_public_invoice_rate_limit(database, host, settings.JWT_SECRET_KEY):
        raise HTTPException(status_code=429, detail="Please wait before trying this invoice link again.")
    invoice = resolve_public_invoice(database, token)
    if not invoice:
        # Same response for missing, revoked, expired, or mismatched tokens.
        raise HTTPException(status_code=404, detail="Invoice link is unavailable.")
    return invoice
