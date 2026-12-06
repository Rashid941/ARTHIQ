
import json
import threading
from concurrent.futures import ThreadPoolExecutor
from urllib.request import Request, urlopen
from urllib.error import HTTPError, URLError
from getpass import getpass

BASE_URL = "http://127.0.0.1:8000"

BUSINESS_ID = "6aea388c0858dcd67af9388e"
SALE_ID = "6aecd72114ba6e307cf8dffc"
RETURN_ID = "6aecd74f14ba6e307cf8dfff"

ENDPOINT = (
    f"{BASE_URL}/api/sales/businesses/{BUSINESS_ID}/"
    f"{SALE_ID}/returns/{RETURN_ID}/process-refund"
)

PAYLOAD = {
    "payment_method": "cash",
    "transaction_reference": None,
    "notes": "ARTHIQ concurrent refund test - no actual transfer"
}

barrier = threading.Barrier(2)


def send_refund_request(request_number, token):
    body = json.dumps(PAYLOAD).encode("utf-8")

    request = Request(
        ENDPOINT,
        data=body,
        headers={
            "Authorization": f"Bearer {token}",
            "Content-Type": "application/json",
            "Accept": "application/json"
        },
        method="POST"
    )

    # Dono workers yahan wait karenge.
    # Dono ready hone par requests simultaneously start hongi.
    barrier.wait()

    try:
        with urlopen(request, timeout=30) as response:
            response_body = response.read().decode("utf-8")

            return {
                "request": request_number,
                "status": response.status,
                "body": response_body
            }

    except HTTPError as error:
        return {
            "request": request_number,
            "status": error.code,
            "body": error.read().decode("utf-8")
        }

    except (URLError, TimeoutError) as error:
        return {
            "request": request_number,
            "status": "NETWORK_ERROR",
            "body": str(error)
        }


def main():
    token = getpass("Paste your Swagger access token: ").strip()

    if token.lower().startswith("bearer "):
        token = token[7:].strip()

    if not token:
        print("Access token is required.")
        return

    print("\nStarting two simultaneous refund requests...\n")

    with ThreadPoolExecutor(max_workers=2) as executor:
        futures = [
            executor.submit(send_refund_request, 1, token),
            executor.submit(send_refund_request, 2, token)
        ]

        results = [future.result() for future in futures]

    for result in results:
        print(f"\nREQUEST {result['request']}")
        print(f"HTTP STATUS: {result['status']}")
        print("RESPONSE:")
        print(result["body"])

    successful = sum(
        1 for result in results if result["status"] == 200
    )

    print("\n========== SUMMARY ==========")
    print(f"Successful requests: {successful}")
    print(f"Rejected/failed requests: {2 - successful}")

    if successful == 1:
        print("ONE SUCCESS: Expected concurrency outcome.")
    elif successful == 2:
        print("WARNING: Both requests succeeded. Investigate duplicate processing.")
    else:
        print("INCONCLUSIVE: Inspect both responses and server logs.")


if __name__ == "__main__":
    main()
