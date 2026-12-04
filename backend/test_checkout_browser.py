"""End-to-end checkout tests using Chrome, a threaded API, and an isolated PostgreSQL schema."""
import os
from threading import Barrier, Thread
import unittest
from uuid import uuid4

import psycopg
from psycopg.conninfo import make_conninfo
from flask import request
from playwright.sync_api import expect, sync_playwright
from werkzeug.serving import make_server

from backend.app import create_app
from backend.db import initialize


class CheckoutBrowserTest(unittest.TestCase):
    def setUp(self):
        schema = "checkout_test_" + uuid4().hex
        admin = psycopg.connect(os.environ["DATABASE_URL"], autocommit=True)
        self.addCleanup(admin.close)
        admin.execute("CREATE SCHEMA " + schema)
        self.addCleanup(admin.execute, "DROP SCHEMA " + schema + " CASCADE")
        self.dsn = make_conninfo(os.environ["DATABASE_URL"], options="-c search_path=" + schema)
        with psycopg.connect(self.dsn) as conn:
            initialize(conn)
        app = create_app(self.dsn)
        self.gate = None

        @app.before_request
        def synchronize_checkouts():
            if self.gate and request.method == "POST" and request.path == "/api/orders":
                self.gate.wait(timeout=10)

        server = make_server("127.0.0.1", 0, app, threaded=True)
        self.addCleanup(server.server_close)
        Thread(target=server.serve_forever, daemon=True).start()
        self.addCleanup(server.shutdown)
        self.url = f"http://127.0.0.1:{server.server_port}"
        runtime = sync_playwright().start()
        self.addCleanup(runtime.stop)
        self.browser = runtime.chromium.launch(executable_path=os.getenv("CHROME_BIN"))
        self.addCleanup(self.browser.close)

    def shopper(self):
        page = self.browser.new_page(viewport={"width":390, "height":844})
        page.goto(self.url + "/#book/ember")
        page.locator("#add-cart").click()
        expect(page.locator(".detail-status")).to_contain_text("Quantity in cart: 1")
        page.locator("#detail-body a").click()
        expect(page.locator("#place-order")).to_be_hidden()
        page.locator("#review").click()
        expect(page.locator("#place-order")).to_be_visible()
        return page

    def test_buyers_compete_for_last_unit(self):
        with psycopg.connect(self.dsn) as conn:
            conn.execute("UPDATE offers SET stock=1 WHERE country='US' AND book_id='ember'")
        one, two = self.shopper(), self.shopper()
        self.gate = Barrier(2)
        with one.expect_response("**/api/orders") as first, two.expect_response("**/api/orders") as second:
            one.locator("#place-order").click()
            two.locator("#place-order").click()
        self.assertEqual(sorted([first.value.status, second.value.status]), [201,409])
        winner, loser = (one,two) if first.value.status == 201 else (two,one)
        expect(winner.locator("#receipt-title")).to_have_text("Order confirmed")
        expect(winner.locator("#paid")).to_contain_text("$4.99")
        expect(loser.locator(".cart-issue")).to_contain_text("Sold out")
        expect(loser.locator("#review")).to_be_disabled()
        loser.locator('[data-action="remove"]').click()
        expect(loser.locator("#cart-lines")).to_have_text("Your cart is empty.")
        with psycopg.connect(self.dsn) as conn:
            self.assertEqual(conn.execute("SELECT count(*) FROM orders").fetchone()[0], 1)
            self.assertEqual(conn.execute("SELECT stock FROM offers WHERE country='US' AND book_id='ember'").fetchone()[0], 0)
            self.assertEqual(conn.execute("SELECT count(*) FROM cart_items").fetchone()[0], 0)

    def test_retry_after_commit_and_reload(self):
        page = self.shopper()
        page.select_option("#country","BR")
        page.select_option("#language","pt-BR")
        page.locator("#review").click()
        committed = []
        def drop_response(route):
            response = route.fetch()
            self.assertEqual(response.status, 201)
            committed.append(response.json())
            route.abort()
        page.route("**/api/orders", drop_response, times=1)
        page.locator("#place-order").click()
        expect(page.locator("#retry")).to_be_visible()
        with psycopg.connect(self.dsn) as conn:
            conn.execute("UPDATE offers SET cents=3790 WHERE country='BR' AND book_id='ember'")
        page.reload()
        with page.expect_response("**/api/orders") as replay:
            page.locator("#retry").click()
        self.assertEqual(replay.value.status, 200)
        self.assertEqual(replay.value.json(), committed[0])
        expect(page.locator("#order-id")).to_contain_text(committed[0]["id"])
        expect(page.locator("#receipt-title")).to_have_text("Pedido confirmado")
        expect(page.locator("#paid")).to_contain_text("19,90")
        original_url = page.url
        page.locator("#back").click()
        page.select_option("#country", "US")
        page.select_option("#language", "en")
        page.locator("#cart-link").click()
        page.locator("#orders-link").click()
        order_id = committed[0]["id"]
        page.locator(f'a[href="#receipt/{order_id}"]').click()
        expect(page.locator("#receipt-title")).to_have_text("Order confirmed")
        expect(page.locator("#purchase-market")).to_contain_text("Brazil · BRL")
        expect(page.locator("#purchased")).to_have_text("Uma Estação de Brasas · 1 × R$19.90")
        expect(page.locator("#paid")).to_contain_text("19.90")
        self.assertEqual(page.url, original_url)
        page.reload()
        expect(page.locator("#order-id")).to_contain_text(order_id)
        page.select_option("#country", "BR")
        expect(page.locator("#purchase-market")).to_contain_text("Brazil · BRL")
        expect(page.locator("#paid")).to_contain_text("19.90")
        page.locator("#cart-return").click()
        expect(page.locator("#cart-lines")).to_have_text("Your cart is empty.")
        with psycopg.connect(self.dsn) as conn:
            self.assertEqual(conn.execute("SELECT count(*) FROM orders").fetchone()[0], 1)
            self.assertEqual(conn.execute("SELECT stock FROM offers WHERE country='BR' AND book_id='ember'").fetchone()[0], 11)

    def test_email_account_in_portuguese(self):
        page = self.browser.new_page(viewport={"width":390, "height":844})
        page.goto(self.url)
        page.select_option("#language", "pt-BR")
        page.get_by_role("link", name="Conta", exact=True).click()
        page.get_by_role("button", name="Primeira vez na Folio? Crie uma conta").click()
        page.get_by_label("E-mail", exact=True).fill("reader@example.test")
        page.get_by_label("Senha (pelo menos 12 caracteres)").fill("fictional password")
        page.get_by_role("button", name="Criar conta", exact=True).click()
        expect(page.locator("#identity")).to_have_text("reader@example.test")
        page.reload()
        page.get_by_role("button", name="Sair", exact=True).click()
        expect(page.locator("#access")).to_be_visible()
        page.get_by_label("E-mail", exact=True).fill("reader@example.test")
        page.get_by_label("Senha", exact=True).fill("fictional password")
        page.get_by_role("button", name="Entrar", exact=True).click()
        expect(page.locator("#identity")).to_have_text("reader@example.test")

    def test_demo_wallet_is_recorded_and_replayed(self):
        page = self.shopper()
        page.select_option("#language", "pt-BR")
        page.locator("#review").click()
        expect(page.locator("#wallet-options")).to_be_visible()
        expect(page.locator("#wallet-label")).to_have_text("Escolha uma forma de pagamento")
        expect(page.locator("#simulation-note")).to_contain_text("Nenhum pagamento é criado")
        expect(page.locator("#place-order")).to_contain_text("Confirmar simulação")
        expect(page.locator("#wallet-mp")).to_be_hidden()
        page.select_option("#country", "BR")
        expect(page.locator("#review")).to_be_visible()
        page.locator("#review").click()
        expect(page.locator("#wallet-mp")).to_be_visible()
        expect(page.locator("#place-order")).to_contain_text("R$ 19,90")
        self.assertTrue(page.evaluate("document.documentElement.scrollWidth === innerWidth"))
        page.locator('input[name="wallet"][value="mercado-pago"]').check()
        expect(page.locator("#provider-info")).to_have_attribute("href", "https://www.mercadopago.com.br/")
        with page.expect_response("**/api/orders") as result:
            page.locator("#place-order").click()
        self.assertEqual(result.value.status, 201)
        order = result.value.json()
        self.assertEqual(order["demoWallet"], "mercado-pago")
        expect(page.locator("#receipt-wallet")).to_contain_text("Mercado Pago")
        page.reload()
        expect(page.locator("#receipt-wallet")).to_contain_text("Mercado Pago")
        self.assertEqual(page.locator("#receipt-wallet").is_visible(), True)
