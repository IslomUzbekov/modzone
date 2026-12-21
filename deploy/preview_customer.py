import json
import re
import subprocess
from pathlib import Path
from tempfile import TemporaryDirectory
from threading import Event
from uuid import uuid4

from verify_isolation import DOCKER_ENV, Store


def verify_customer(store):
    status, html, _ = store.read("/")
    assert status == 200
    bundle = re.search(rb'src="(/static/js/main\.[a-z0-9]+\.js)"', html)
    assert bundle and store.read(bundle[1].decode())[0] == 200
    assert json.loads(store.read("/api/store/")[1])["id"] == str(store.identity)
    assert store.read("/api/orders/")[0] == 403

    store.login_customer(10101)
    payload = json.loads(store.read("/api/products/1/")[1])
    variant = payload["variants"][0]
    session = json.loads(store.read("/api/auth/session/")[1])
    key = str(uuid4())
    headers = {
        "Origin": store.https, "Content-Type": "application/json",
        "X-CSRFToken": session["csrf"], "Idempotency-Key": key,
    }
    order = json.dumps({
        "customer_name": "Synthetic customer", "phone": "+998901234567", "fulfillment": "pickup",
        "payment_method": "cash", "expected_subtotal": variant["price"], "expected_delivery_fee": "0.00",
        "items": [{"variant_id": variant["id"], "quantity": 1}],
    }).encode()
    created, response, _ = store.read("/api/orders/", data=order, headers=headers)
    assert created == 201
    first = json.loads(response)
    repeated, response, _ = store.read("/api/orders/", data=order, headers=headers)
    assert repeated == 200 and json.loads(response)["id"] == first["id"]
    assert store.read("/api/orders/receipt/", headers={"Idempotency-Key": key})[1] == response
    assert store.read(f'/api/orders/{first["id"]}/timeline/')[0] == 200
    history = json.loads(store.read("/api/orders/")[1])
    assert sum(row["id"] == first["id"] for row in history) == 1
    updated = json.loads(store.read("/api/products/1/")[1])["variants"][0]["stock_qty"]
    assert updated == variant["stock_qty"] - 1
    print("PASS HTTPS bundle, login, catalog, checkout, receipt, timeline, history and stock", flush=True)


def run():
    endpoint = subprocess.check_output(
        ["docker", "context", "inspect", "--format", "{{.Endpoints.docker.Host}}"], env=DOCKER_ENV, text=True,
    ).strip()
    if not endpoint.startswith(("npipe://", "unix://")):
        raise RuntimeError("Preview requires a local Docker engine")

    with TemporaryDirectory(prefix="modzone-customer-preview-") as directory:
        store = Store(Path(directory))
        try:
            store.prepare("Modzone Preview", 10101, 9)
            store.start()
            verify_customer(store)
            print(f"Preview: {store.https}/", flush=True)
            print(f"Local CA: {Path(directory) / (store.project + '.crt')}", flush=True)
            print("Press Ctrl+C to stop and remove this synthetic preview.", flush=True)
            Event().wait()
        except KeyboardInterrupt:
            pass
        finally:
            assert store.project.startswith("modzone-synthetic-")
            store.compose("down", "--volumes")


if __name__ == "__main__":
    run()
