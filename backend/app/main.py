from contextlib import asynccontextmanager
import logging
import re
from app.api.auth import router as auth_router
from fastapi import FastAPI
from app.api.businesses import router as business_router
from app.api.staff import router as staff_router
from app.api.products import router as products_router
from app.api.inventory import router as inventory_router
from app.api.sales import router as sales_router
from app.api.customers import router as customers_router
from app.api.public_invoices import router as public_invoices_router
from app.core.config import settings
from fastapi.middleware.cors import CORSMiddleware
from app.core.database import (
    connect_to_database,
    close_database_connection,
    get_database
)


@asynccontextmanager
async def lifespan(app: FastAPI):

    connect_to_database()

    yield

    close_database_connection()


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description="ARTHIQ - Business, Made Intelligent.",
    lifespan=lifespan
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[origin.strip() for origin in settings.CORS_ALLOWED_ORIGINS.split(",") if origin.strip()],
    allow_origin_regex=r"https?://(localhost|127\.0\.0\.1)(:\d+)?",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(
    auth_router,
    prefix=settings.API_PREFIX
)

app.include_router(
    business_router,
    prefix=settings.API_PREFIX
)

app.include_router(
    staff_router,
    prefix=settings.API_PREFIX
)

app.include_router(
    products_router,
    prefix=settings.API_PREFIX,
)

app.include_router(
    inventory_router,
    prefix=settings.API_PREFIX,
)

app.include_router(
    sales_router, 
    prefix=settings.API_PREFIX
)

app.include_router(
    customers_router,
    prefix=settings.API_PREFIX,
)

app.include_router(public_invoices_router, prefix=settings.API_PREFIX)


class PublicInvoiceTokenAccessLogFilter(logging.Filter):
    """Redact opaque public tokens from the default Uvicorn access log path."""

    def filter(self, record):
        args = record.args
        if isinstance(args, tuple) and len(args) >= 3 and isinstance(args[2], str):
            path = args[2]
            if re.match(r"^/api/public/invoices/[^/?]+", path):
                values = list(args)
                values[2] = "/api/public/invoices/[redacted]"
                record.args = tuple(values)
        return True


logging.getLogger("uvicorn.access").addFilter(PublicInvoiceTokenAccessLogFilter())

@app.get("/")
def root():
    return {
        "message": "Welcome to ARTHIQ API",
        "version": settings.APP_VERSION
    }


@app.get(f"{settings.API_PREFIX}/health")
def health_check():

    db = get_database()

    return {
        "status": "running",
        "application": settings.APP_NAME,
        "database": "connected",
        "database_name": db.name
    }
