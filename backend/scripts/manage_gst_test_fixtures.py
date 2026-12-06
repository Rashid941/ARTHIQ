"""Generate, verify, and clean tagged GST fixtures in an isolated collection.

The target is the dedicated ``gst_test_fixtures`` collection in the configured
database. It never reads or writes the application ``sales`` collection.
"""

from __future__ import annotations

import argparse
import sys
from pathlib import Path

from pymongo import MongoClient

BACKEND_ROOT = Path(__file__).resolve().parents[1]
if str(BACKEND_ROOT) not in sys.path:
    sys.path.insert(0, str(BACKEND_ROOT))

from app.core.config import settings
from app.services.gst_test_fixtures import FIXTURE_SOURCE, build_gst_test_fixtures


COLLECTION = "gst_test_fixtures"
def ensure_isolated_target():
    if COLLECTION == "sales":
        raise RuntimeError("Refusing to use the application sales collection.")


def main():
    parser = argparse.ArgumentParser(description="Manage isolated synthetic GST test fixtures.")
    parser.add_argument("command", choices=("generate", "verify", "cleanup"))
    parser.add_argument("--test-run-id", default="gst-fixtures-v1")
    parser.add_argument("--confirm", action="store_true", help="Required for generate and cleanup.")
    args = parser.parse_args()
    ensure_isolated_target()
    if not args.test_run_id.strip() or len(args.test_run_id) > 100:
        raise ValueError("test-run-id must contain 1 to 100 characters.")
    if args.command in {"generate", "cleanup"} and not args.confirm:
        raise RuntimeError("This operation requires --confirm.")

    client = MongoClient(settings.MONGODB_URL, serverSelectionTimeoutMS=5000, appname="ARTHIQ-GST-fixtures")
    try:
        database = client[settings.DATABASE_NAME]
        fixtures = database[COLLECTION]
        query = {
            "test_run_id": args.test_run_id,
            "is_test_data": True,
            "test_data_source": FIXTURE_SOURCE,
        }
        if args.command == "generate":
            if fixtures.count_documents(query):
                raise RuntimeError("That test-run-id already exists in the isolated GST fixture collection.")
            documents = build_gst_test_fixtures(args.test_run_id)
            result = fixtures.insert_many(documents, ordered=True)
            print(f"Generated {len(result.inserted_ids)} synthetic fixtures in isolated collection {COLLECTION!r}.")
        elif args.command == "verify":
            rows = list(fixtures.find(query, {"_id": 0, "scenario": 1, "tax_amount": 1, "gst_breakdown_status": 1}))
            print(f"Fixture count: {len(rows)}")
            print(f"Scenarios: {', '.join(sorted(row['scenario'] for row in rows))}")
            print(f"Complete GST snapshots: {sum(row.get('gst_breakdown_status') == 'complete' for row in rows)}")
            print(f"Unavailable GST snapshots: {sum(row.get('gst_breakdown_status') == 'unavailable' for row in rows)}")
            print("All queried records are scoped by test_run_id, is_test_data=True, and test_data_source.")
        else:
            result = fixtures.delete_many(query)
            print(f"Deleted {result.deleted_count} tagged synthetic fixtures for this run from {COLLECTION!r}.")
    finally:
        client.close()


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        print(f"GST fixture operation failed: {type(error).__name__}.", file=sys.stderr)
        raise SystemExit(1)
