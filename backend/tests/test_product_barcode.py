import unittest
from datetime import datetime, timezone
from types import SimpleNamespace

from app.services.product_service import (
    check_duplicate_identifiers,
    list_products,
    normalize_barcode,
    normalize_product_data,
)


class _Cursor:
    def __init__(self, documents):
        self.documents = list(documents)

    def sort(self, field, direction):
        self.documents.sort(
            key=lambda document: document.get(field),
            reverse=direction < 0,
        )
        return self

    def skip(self, count):
        self.documents = self.documents[count:]
        return self

    def limit(self, count):
        self.documents = self.documents[:count]
        return self

    def __iter__(self):
        return iter(self.documents)


class _Products:
    def __init__(self, documents):
        self.documents = documents

    @staticmethod
    def _matches(document, query):
        return all(document.get(field) == value for field, value in query.items())

    def find(self, query):
        return _Cursor([
            document
            for document in self.documents
            if self._matches(document, query)
        ])

    def find_one(self, query):
        return next(
            (
                document
                for document in self.documents
                if self._matches(document, query)
            ),
            None,
        )

    def count_documents(self, query):
        return sum(
            1
            for document in self.documents
            if self._matches(document, query)
        )


def _product(product_id, business_id, barcode):
    now = datetime.now(timezone.utc)
    return {
        "_id": product_id,
        "business_id": business_id,
        "name": "Test product",
        "barcode": barcode,
        "selling_price": 10,
        "created_at": now,
        "updated_at": now,
        "is_active": True,
    }


class ProductBarcodeTests(unittest.TestCase):
    def test_normalizes_whitespace_without_rewriting_case_or_leading_zeroes(self):
        self.assertEqual(normalize_barcode("  0012ab  "), "0012ab")
        self.assertEqual(
            normalize_product_data({"barcode": "  0012ab  "})["barcode"],
            "0012ab",
        )
        self.assertIsNone(normalize_barcode("  "))

    def test_rejects_empty_lookup_control_characters_and_oversized_values(self):
        with self.assertRaisesRegex(ValueError, "cannot be empty"):
            normalize_barcode("  ", allow_empty=False)
        with self.assertRaisesRegex(ValueError, "control characters"):
            normalize_barcode("123\n456")
        with self.assertRaisesRegex(ValueError, "100 characters"):
            normalize_barcode("x" * 101)

    def test_exact_lookup_remains_scoped_to_the_requested_business(self):
        business_one = "business-one"
        business_two = "business-two"
        products = _Products([
            _product("one", business_one, "0012345678905"),
            _product("two", business_two, "0012345678905"),
            _product("three", business_one, "0012345678906"),
        ])

        result = list_products(
            database=SimpleNamespace(products=products),
            business_id=business_one,
            barcode=" 0012345678905 ",
            page=1,
            page_size=2,
        )

        self.assertEqual(result["total"], 1)
        self.assertEqual([item["id"] for item in result["products"]], ["one"])
        self.assertEqual(result["products"][0]["barcode"], "0012345678905")

    def test_duplicate_barcode_precheck_is_per_business(self):
        products = _Products([
            _product("one", "business-one", "Code128-AbC"),
        ])
        database = SimpleNamespace(products=products)

        with self.assertRaisesRegex(ValueError, "(?i)barcode already exists"):
            check_duplicate_identifiers(
                database,
                "business-one",
                {"barcode": "Code128-AbC"},
            )

        check_duplicate_identifiers(
            database,
            "business-two",
            {"barcode": "Code128-AbC"},
        )


if __name__ == "__main__":
    unittest.main()
