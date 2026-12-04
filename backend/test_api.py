"""Integration tests against a temporary schema in a real PostgreSQL database."""
import os
import unittest
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from uuid import uuid4

import psycopg
from psycopg import sql
from psycopg.conninfo import make_conninfo

from backend.app import create_app
from backend.db import initialize


class StoreTest(unittest.TestCase):
    def setUp(self):
        base = os.environ["DATABASE_URL"]
        schema = sql.Identifier("test_" + uuid4().hex)
        self.admin = psycopg.connect(base, autocommit=True)
        self.addCleanup(self.admin.close)
        self.admin.execute(sql.SQL("CREATE SCHEMA {}").format(schema))
        self.addCleanup(self.admin.execute, sql.SQL("DROP SCHEMA {} CASCADE").format(schema))
        self.dsn = make_conninfo(base, options="-c search_path=" + schema.as_string())
        with psycopg.connect(self.dsn) as conn:
            initialize(conn)
        self.app = create_app(self.dsn)
        self.client = self.app.test_client()

    def query(self, statement):
        with psycopg.connect(self.dsn) as conn:
            cursor = conn.execute(statement)
            return cursor.fetchone()[0] if cursor.description else None

    def buy(self, key, items=None, country="US", currency="USD"):
        payload = dict(country=country, currency=currency, items=items if items is not None else [
            dict(bookId="ember", quantity=1, expectedUnitCents=499)])
        return self.app.test_client().post("/api/orders", json=payload, headers={"Idempotency-Key": str(key)})

    def test_markets_and_translations(self):
        for country, currency, cents, total in [("BR", "BRL", 1990, 5), ("US", "USD", 499, 6)]:
            for lang, title in [("en", "A Season of Ember"), ("pt-BR", "Uma Estação de Brasas")]:
                response = self.client.get(f"/api/books?country={country}&language={lang}").json
                self.assertEqual((response["currency"], response["total"]), (currency, total))
                book = self.client.get(f"/api/books/ember?country={country}&language={lang}").json
                self.assertEqual((book["cents"], book["title"]), (cents, title))
        self.assertEqual(self.client.get("/api/books/hours?country=BR").status_code, 404)
        self.query("UPDATE offers SET cents=3500 WHERE country='BR' AND book_id='ember'")
        self.assertEqual(self.client.get("/api/books/ember?country=BR").json["cents"], 3500)
        self.assertEqual(self.client.get("/api/books?q=ember&country=BR").json["books"][0]["cents"], 3500)
        self.assertEqual(self.client.get("/api/books/ember").json["cents"], 499)

    def test_search_and_pagination(self):
        self.assertEqual(self.client.get("/api/books?q=MOSS&genre=Mystery").json["books"][0]["id"], "fern")
        self.assertEqual(self.client.get("/api/books?q=not-a-book").json["total"], 0)
        self.assertEqual(self.client.get("/api/books?pageSize=51").json["pageSize"], 50)
        self.assertEqual(self.client.get("/api/books?pageSize=1&page=2").json["books"][0]["id"], "fern")
        for query in ["page=0", "pageSize=x", "sort=foo", "country=XX", "language=xx"]:
            self.assertEqual(self.client.get("/api/books?" + query).status_code, 400)

    def race(self, keys):
        barrier = Barrier(2)
        def submit(key):
            barrier.wait(timeout=5)
            return self.buy(key)
        with ThreadPoolExecutor(max_workers=2) as executor:
            return list(executor.map(submit, keys))

    def test_last_unit(self):
        self.query("UPDATE offers SET stock=1 WHERE country='US' AND book_id='ember'")
        results = self.race([uuid4(), uuid4()])
        self.assertEqual(sorted(r.status_code for r in results), [201, 409])
        self.assertEqual(self.query("SELECT count(*) FROM orders"), 1)
        self.assertEqual(self.query("SELECT stock FROM offers WHERE country='US' AND book_id='ember'"), 0)

    def test_retry_and_confirmation(self):
        key = uuid4()
        results = self.race([key, key])
        self.assertEqual(sorted(r.status_code for r in results), [200, 201])
        original = results[0].json
        self.query("UPDATE offers SET cents=900 WHERE country='US' AND book_id='ember'")
        self.assertEqual(self.buy(key).json, original)
        self.assertEqual(self.client.get("/api/orders/" + original["id"]).json, original)
        self.assertEqual((original["totalCents"], original["currency"]), (499, "USD"))
        self.assertEqual(self.buy(key, country="BR", currency="BRL").status_code, 409)
        self.assertEqual(self.query("SELECT stock FROM offers WHERE country='US' AND book_id='ember'"), 11)
        with psycopg.connect(self.dsn) as conn:
            initialize(conn)
        self.assertEqual(self.client.get("/api/books/ember").json["stock"], 11)

    def test_stale_prices_rollback_and_input_validation(self):
        items = [dict(bookId="ember", quantity=2, expectedUnitCents=499),
                 dict(bookId="fern", quantity=1, expectedUnitCents=1)]
        self.assertEqual(self.buy(uuid4(), items).status_code, 409)
        self.assertEqual(self.query("SELECT stock FROM offers WHERE country='US' AND book_id='ember'"), 12)
        self.assertEqual(self.query("SELECT count(*) FROM orders"), 0)
        self.assertEqual(self.buy(uuid4(), items[:1] * 2).status_code, 400)
        self.assertEqual(self.buy(uuid4(), [{**items[0], "quantity": True}]).status_code, 400)
        self.assertEqual(self.buy(uuid4(), currency="BRL").status_code, 409)
        self.assertEqual(self.buy(uuid4(), []).status_code, 400)
        self.assertEqual(self.buy("bad-key").status_code, 400)

    def test_cart_market_repricing_and_isolation(self):
        headers = {"Authorization": "Bearer " + str(uuid4())}
        def change(book, old, new, country="US"):
            return self.client.put("/api/cart/items/" + book + "?country=" + country,
                                   json=dict(previousQuantity=old, quantity=new), headers=headers)
        self.assertEqual(change("ember", 0, 2).json["totalCents"], 998)
        self.assertEqual(change("hours", 0, 1).json["totalCents"], 1397)
        self.assertEqual(change("ember", 0, 3).status_code, 409)
        self.assertEqual(change("fern", 0, 13).status_code, 409)
        self.assertEqual(change("ember", 2, True).status_code, 400)
        result = self.client.get("/api/cart?country=BR&language=pt-BR", headers=headers).json
        self.assertEqual((result["currency"], result["totalCents"], result["canReview"]), ("BRL",3980,False))
        self.assertEqual(result["items"][0]["title"], "Uma Estação de Brasas")
        self.assertIsNone(result["items"][1]["lineCents"])
        self.assertTrue(change("hours", 1, 0, "BR").json["canReview"])
        self.query("UPDATE offers SET cents=3300,stock=1 WHERE country='BR' AND book_id='ember'")
        self.assertFalse(self.client.get("/api/cart?country=BR", headers=headers).json["canReview"])
        self.assertEqual(change("ember", 2, 1, "BR").json["totalCents"], 3300)
        self.assertEqual(self.query("SELECT stock FROM offers WHERE country='US' AND book_id='ember'"),12)
        self.assertEqual(self.client.get("/api/cart").status_code,401)
        self.assertEqual(self.client.get("/api/cart",headers={"Authorization":"Bearer "+str(uuid4())}).json["items"],[])
        self.assertEqual(change("ember", 1, 0).json["items"],[])

    def test_concurrent_cart_edits(self):
        key = str(uuid4())
        barrier = Barrier(2)
        def update(quantity):
            barrier.wait(timeout=5)
            return self.app.test_client().put(
                "/api/cart/items/ember", headers={"Authorization": "Bearer " + key},
                json={"previousQuantity": 0, "quantity": quantity})
        with ThreadPoolExecutor(max_workers=2) as executor:
            responses = list(executor.map(update, [1, 2]))
        self.assertEqual(sorted(r.status_code for r in responses), [200, 409])
        accepted = next(r.json for r in responses if r.status_code == 200)
        current = self.client.get("/api/cart", headers={"Authorization": "Bearer " + key})
        self.assertEqual(current.json, accepted)

    def test_checkout_rejects_changed_cart_and_preserves_edits_on_replay(self):
        headers = {"Authorization": "Bearer " + str(uuid4())}
        order_headers = {**headers, "Idempotency-Key": str(uuid4())}
        payload = {"country":"US", "currency":"USD",
                   "items":[{"bookId":"ember", "quantity":1, "expectedUnitCents":499}]}
        def quantity(previous, new):
            response = self.client.put("/api/cart/items/ember", headers=headers,
                                       json={"previousQuantity":previous, "quantity":new})
            self.assertEqual(response.status_code, 200)
        quantity(0, 2)
        self.assertEqual(self.client.post("/api/orders", headers=order_headers, json=payload).status_code, 409)
        self.assertEqual(self.query("SELECT count(*) FROM orders"), 0)
        self.assertEqual(self.query("SELECT quantity FROM cart_items"), 2)
        quantity(2, 1)
        created = self.client.post("/api/orders", headers=order_headers, json=payload)
        self.assertEqual(created.status_code, 201)
        self.assertEqual(self.query("SELECT count(*) FROM cart_items"), 0)
        quantity(0, 3)
        replay = self.client.post("/api/orders", headers=order_headers, json=payload)
        self.assertEqual((replay.status_code, replay.json), (200, created.json))
        self.assertEqual(self.query("SELECT quantity FROM cart_items"), 3)

    def test_receipt_history_is_scoped_to_the_cart(self):
        token = str(uuid4())
        headers = {"Authorization": "Bearer " + token}
        line = {"previousQuantity": 0, "quantity": 1}
        self.assertEqual(self.client.put("/api/cart/items/ember", headers=headers, json=line).status_code, 200)
        order = self.client.post("/api/orders", headers={**headers, "Idempotency-Key": str(uuid4())},
                                 json={"country":"US", "currency":"USD",
                                       "items":[{"bookId":"ember", "quantity":1, "expectedUnitCents":499}]})
        self.assertEqual(order.status_code, 201)
        history = self.client.get("/api/cart/orders", headers=headers).json
        self.assertEqual([r["id"] for r in history["orders"]], [order.json["id"]])
        self.assertFalse(history["hasMore"])
        self.assertEqual(self.client.get("/api/cart/orders?page=2", headers=headers).json["orders"], [])
        self.assertEqual(self.client.get("/api/cart/orders", headers={"Authorization":"Bearer "+str(uuid4())}).json["orders"], [])
        self.assertEqual(self.client.get("/api/cart/orders").status_code, 401)

    def test_read_limits_and_checkout_limits_are_isolated(self):
        for _ in range(8):
            self.assertEqual(self.buy("invalid").status_code, 400)
        limited = self.buy("invalid")
        self.assertEqual(limited.status_code, 429)
        self.assertIn("Retry-After", limited.headers)
        payload = dict(country="US", currency="USD", items=[
            dict(bookId="ember", quantity=1, expectedUnitCents=499)])
        response = self.client.post("/api/orders", json=payload,
                                    environ_overrides={"REMOTE_ADDR": "192.0.2.2"},
                                    headers={"Idempotency-Key": str(uuid4())})
        self.assertEqual(response.status_code, 201)
        for _ in range(120):
            self.assertEqual(self.client.get("/api/books/ember").status_code, 200)
        self.assertEqual(self.client.get("/api/books/ember").status_code, 429)

    def test_search_punctuation_is_literal(self):
        for value in ["Reader's choice", "%", "_", "Moss;"]:
            response = self.client.get("/api/books", query_string={"q":value})
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json["total"], 0)
        self.assertEqual(self.client.get("/api/books").json["total"], 6)

    def test_rights_deletion_and_retention(self):
        from backend.retention import expire
        def shopper():
            key = {"Authorization":"Bearer " + str(uuid4())}
            item = {"previousQuantity":0, "quantity":1}
            self.client.put("/api/cart/items/ember", headers=key, json=item)
            order = self.client.post("/api/orders", headers={**key,"Idempotency-Key":str(uuid4())},
                                     json={"country":"US","currency":"USD","items":[
                                         {"bookId":"ember","quantity":1,"expectedUnitCents":499}]})
            self.assertEqual(order.status_code, 201)
            self.client.put("/api/cart/items/fern", headers=key, json=item)
            return key, order.json["id"]
        first, a = shopper()
        second, b = shopper()
        self.assertEqual(self.client.delete("/api/cart/data").status_code,401)
        self.assertEqual(self.client.delete("/api/cart/data",headers=first).status_code,204)
        self.assertEqual(self.client.get("/api/orders/"+a).status_code,404)
        self.assertEqual(self.client.get("/api/orders/"+b).status_code,200)
        self.assertEqual(self.client.get("/api/cart",headers=first).json["items"],[])
        with psycopg.connect(self.dsn) as conn:
            expire(conn)
            self.assertEqual(conn.execute("SELECT count(*) FROM orders").fetchone()[0],1)
            conn.execute("UPDATE orders SET created_at=now()-interval '31 days' WHERE id=%s",(b,))
            conn.execute("UPDATE cart_items SET updated_at=now()-interval '31 days'")
            expire(conn)
            for statement in ("SELECT count(*) FROM orders","SELECT count(*) FROM order_items",
                              "SELECT count(*) FROM cart_items"):
                self.assertEqual(conn.execute(statement).fetchone()[0],0)

    def test_private_rights_request_and_reply(self):
        from backend.privacy import digest
        from backend.retention import expire
        created = self.client.post("/api/privacy/requests", json={"topic":"access","message":"Fictional request"})
        self.assertEqual(created.status_code,201)
        ref = created.json["reference"]
        headers = {"Authorization":"Bearer "+ref}
        url = "/api/privacy/requests/reply"
        self.assertIsNone(self.client.get(url,headers=headers).json["reply"])
        self.assertEqual(self.client.get(url).status_code,401)
        self.assertEqual(self.client.get(url,headers={"Authorization":"Bearer "+str(uuid4())}).status_code,404)
        with psycopg.connect(self.dsn) as conn:
            conn.execute("UPDATE privacy_requests SET reply=%s WHERE reference_hash=%s",("Fictional response",digest(ref)))
        self.assertEqual(self.client.get(url,headers=headers).json["reply"],"Fictional response")
        with psycopg.connect(self.dsn) as conn:
            conn.execute("UPDATE privacy_requests SET created_at=now()-interval '31 days'")
            expire(conn)
        self.assertEqual(self.client.get(url,headers=headers).status_code,404)

    def test_account_password_order_history_and_logout(self):
        credentials = {"email":"Reader@example.test", "password":"a fictional password"}
        def account(client, action):
            return client.post("/api/account/" + action, json=credentials)
        self.assertEqual(account(self.client, "signup").json["email"], "reader@example.test")
        self.assertNotEqual(self.query("SELECT password_hash FROM profiles"), credentials["password"])
        self.assertEqual(account(self.client, "signup").status_code, 409)
        fresh = self.app.test_client()
        self.assertEqual(fresh.post("/api/account/login", json={**credentials, "password":"wrong"}).status_code, 401)
        key = {"Idempotency-Key":str(uuid4())}
        payload = {"country":"US", "currency":"USD", "items":[{"bookId":"ember","quantity":1,"expectedUnitCents":499}]}
        order = self.client.post("/api/orders", headers=key, json=payload)
        self.assertEqual(order.status_code, 201)
        receipt_url = "/api/orders/" + order.json["id"]
        self.assertEqual(self.client.get(receipt_url).status_code, 200)
        self.assertEqual(fresh.get(receipt_url).status_code, 404)
        headers = {"Authorization":"Bearer " + str(uuid4())}
        self.assertEqual(fresh.get("/api/cart/orders", headers=headers).json["orders"], [])
        self.assertEqual(account(fresh, "login").status_code, 200)
        self.assertEqual(fresh.get("/api/cart/orders", headers=headers).json["orders"][0]["id"], order.json["id"])
        self.assertEqual(account(self.client, "logout").status_code, 200)
        self.assertIsNone(self.client.get("/api/account").json["email"])
        self.assertEqual(account(fresh, "delete").status_code, 200)
        self.assertEqual(self.query("SELECT count(*) FROM profiles"), 0)
        self.assertEqual(self.query("SELECT count(*) FROM orders"), 0)
        self.assertEqual(self.query("SELECT count(*) FROM account_sessions"), 0)

    def test_google_profile_reuse_nonce_and_email_collision(self):
        from unittest.mock import patch
        with patch.dict(os.environ, GOOGLE_CLIENT_ID="folio.test"), patch("backend.accounts.verify_oauth2_token") as verify:
            for _ in range(2):
                nonce = self.client.get("/api/account").json["nonce"]
                verify.return_value = {"sub":"fictional-subject", "nonce":nonce, "email":"google@example.test",
                                       "email_verified":True}
                response = self.client.post("/api/account/google", json={"credential":"simulated"})
                self.assertEqual(response.json["email"], "google@example.test")
                self.assertEqual(verify.call_args.args[2], "folio.test")
                self.client.post("/api/account/logout", json={})
            self.assertEqual(self.query("SELECT count(*) FROM profiles"), 1)
            nonce = self.client.get("/api/account").json["nonce"]
            self.assertEqual(self.client.post("/api/account/google", json={"credential":"simulated"}).status_code, 401)
            verify.return_value.update(nonce=nonce, sub="other-subject")
            self.assertEqual(self.client.post("/api/account/google", json={"credential":"simulated"}).status_code, 409)


    def test_demo_wallet_validation_and_receipt_replay(self):
        headers = {"Idempotency-Key":str(uuid4())}
        payload = {"country":"US", "currency":"USD",
                   "items":[{"bookId":"ember","quantity":1,"expectedUnitCents":499}],
                   "demoWallet":"paypal"}
        created = self.client.post("/api/orders", headers=headers, json=payload)
        self.assertEqual(created.status_code, 201)
        self.assertEqual(created.json["demoWallet"], "paypal")
        replay = self.client.post("/api/orders", headers=headers, json=payload)
        self.assertEqual((replay.status_code, replay.json), (200, created.json))
        self.assertEqual(self.client.get("/api/orders/" + created.json["id"]).json["demoWallet"], "paypal")
        invalid = self.client.post("/api/orders", headers={"Idempotency-Key":str(uuid4())},
                                   json={**payload, "demoWallet":"unknown"})
        self.assertEqual(invalid.status_code, 400)
        market_mismatch = self.client.post("/api/orders", headers={"Idempotency-Key":str(uuid4())},
                                           json={**payload, "demoWallet":"mercado-pago"})
        self.assertEqual(market_mismatch.status_code, 400)
