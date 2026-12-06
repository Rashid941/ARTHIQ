
from app.core.database import (
    connect_to_database,
    get_database,
    close_database_connection,
)


def main():
    try:
        connect_to_database()
        db = get_database()

        print("\n========== BUSINESSES ==========")

        businesses = list(
            db.businesses.find(
                {"is_active": True},
                {"business_name": 1, "business_type": 1}
            )
        )

        for business in businesses:
            business_id = business["_id"]

            print(f"\nBusiness: {business['business_name']}")
            print(f"Business ID: {business_id}")

            products = list(
                db.products.find({
                    "business_id": business_id,
                    "is_active": True,
                })
            )

            print(f"Active products: {len(products)}")

            for product in products:
                balance = db.inventory_balances.find_one({
                    "business_id": business_id,
                    "product_id": product["_id"],
                })

                quantity = (
                    balance.get("quantity", 0)
                    if balance else 0
                )

                print(
                    f"  Product: {product['name']} | "
                    f"SKU: {product.get('sku')} | "
                    f"Price: {product['selling_price']} | "
                    f"Tax: {product.get('tax_rate', 0)}% | "
                    f"Stock: {quantity}"
                )

        print("\n========== SALES COLLECTION ==========")
        print("Existing invoices:", db.sales.count_documents({}))

        print("\nSales readiness check completed.")

    finally:
        close_database_connection()


if __name__ == "__main__":
    main()
