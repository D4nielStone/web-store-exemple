"""Folio's HTTP API. Each checkout owns one PostgreSQL transaction."""
import os
from ipaddress import ip_address
from uuid import UUID, uuid4

import psycopg
from flask import Flask, abort, request
from flask_limiter import Limiter
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb
from werkzeug.exceptions import HTTPException

from backend.accounts import current_profile, register_accounts
from backend.cart import cart_key, lock_cart, quote, set_quantity
from backend.db import DIST
from backend.privacy import register_requests

CATALOG = """
    FROM offers o
    JOIN books b ON b.id = o.book_id
    JOIN book_translations t ON t.book_id = b.id AND t.language = %(language)s
    JOIN markets m ON m.country = o.country
    WHERE o.country = %(country)s
"""
FIELDS = "SELECT b.id, b.author, b.genre, t.title, t.description, o.cents, o.stock, m.currency "
LANGUAGES = ("en", "pt-BR")


def language(value):
    if value not in LANGUAGES:
        abort(400, "Unsupported language. Choose en or pt-BR.")
    return value


def market(conn, country):
    if not isinstance(country, str):
        abort(400, "A country code is required.")
    row = conn.execute("SELECT currency FROM markets WHERE country=%s", (country,)).fetchone()
    if not row:
        abort(400, "Unsupported country.")
    return row["currency"]


def integer_arg(name, default):
    try:
        value = int(request.args.get(name, default))
    except ValueError:
        abort(400, f"{name} must be a positive integer.")
    if not 1 <= value <= 2_147_483_647:
        abort(400, f"{name} is outside the supported range.")
    return value


def checkout_payload(body):
    if not isinstance(body, dict):
        abort(400, "Provide a JSON checkout object.")
    if body.keys() - {"country", "currency", "language", "items", "demoBuyer", "demoWallet"}:
        abort(400, "Unknown checkout field.")
    country, currency = body.get("country"), body.get("currency")
    if not isinstance(country, str) or not isinstance(currency, str):
        abort(400, "Provide the selected country and currency.")
    items = body.get("items")
    if not isinstance(items, list) or not 1 <= len(items) <= 50:
        abort(400, "Provide between 1 and 50 line items.")
    normalized = []
    seen = set()
    for item in items:
        if not isinstance(item, dict):
            abort(400, "Invalid order item.")
        if item.keys() - {"bookId", "quantity", "expectedUnitCents"}:
            abort(400, "Unknown order item field.")
        book = item.get("bookId")
        quantity, cents = item.get("quantity"), item.get("expectedUnitCents")
        if not isinstance(book, str) or not 1 <= len(book) <= 100 or book in seen:
            abort(400, "Each item must have a distinct book ID.")
        if type(quantity) is not int or not 1 <= quantity <= 999:
            abort(400, "Quantity must be an integer between 1 and 999.")
        if type(cents) is not int or not 0 <= cents <= 2_147_483_647:
            abort(400, "Each item requires an expected unit price in cents.")
        normalized.append(dict(bookId=book, quantity=quantity, expectedUnitCents=cents))
        seen.add(book)
    payload = dict(country=country, currency=currency, language=language(body.get("language", "en")),
                   items=sorted(normalized, key=lambda i: i["bookId"]))
    if "demoWallet" in body:
        if body["demoWallet"] not in ("paypal", "mercado-pago"):
            abort(400, "Unsupported demo wallet.")
        if body["demoWallet"] == "mercado-pago" and country != "BR":
            abort(400, "Mercado Pago demo is only available in Brazil.")
        payload["demoWallet"] = body["demoWallet"]
    # Preserve exact replay of a committed order from the v1 storefront.
    if "demoBuyer" in body:
        payload["demoBuyer"] = body["demoBuyer"]
    return payload


def confirmation(conn, order_id):
    order = conn.execute("""SELECT id, country, currency, request_payload->>'demoWallet' AS "demoWallet"
                            FROM orders WHERE id=%s""", (order_id,)).fetchone()
    if not order:
        abort(404, "Order not found.")
    if order["demoWallet"] is None:
        del order["demoWallet"]
    items = conn.execute("""
        SELECT book_id AS "bookId", title, quantity, unit_cents AS "unitCents"
        FROM order_items WHERE order_id=%s ORDER BY book_id
    """, (order_id,)).fetchall()
    return {**order, "items": items, "totalCents": sum(i["quantity"] * i["unitCents"] for i in items)}


def create_app(database_url=None):
    app = Flask(__name__, static_folder=str(DIST), static_url_path="")
    app.config["MAX_CONTENT_LENGTH"] = 32768
    dsn = database_url or os.environ["DATABASE_URL"]

    def client_address():
        peer = request.remote_addr or "unknown"
        # Only enable in the dedicated Render service with trusted private peers.
        if os.environ.get("FOLIO_RENDER_EDGE") == "1":
            try:
                return str(ip_address(request.headers.get("CF-Connecting-IP", "")))
            except ValueError:
                pass
        return peer

    limiter = Limiter(client_address, app=app, storage_uri="memory://", headers_enabled=True,
                      default_limits=["120 per minute"])

    @limiter.request_filter
    def skip_static():
        return not request.path.startswith("/api/")

    def connect():
        return psycopg.connect(dsn, row_factory=dict_row, connect_timeout=5)

    register_accounts(app, limiter, connect)
    register_requests(app, limiter, connect)

    @app.errorhandler(HTTPException)
    def http_error(error):
        return {"error": error.description}, error.code

    @app.errorhandler(psycopg.OperationalError)
    def unavailable(error):
        app.logger.exception("PostgreSQL connection failed")
        return {"error": "Database temporarily unavailable."}, 503

    @app.get("/index.html")
    @app.get("/")
    def home():
        return (DIST / "index.html").read_text().replace('data-catalog="catalog.json"', 'data-catalog="/api/books"')

    @app.get("/api/books")
    @app.get("/api/books/<book_id>")
    def books(book_id=None):
        country = request.args.get("country", "US")
        params = dict(country=country, language=language(request.args.get("language", "en")))
        with connect() as conn:
            currency = market(conn, country)
            if book_id is not None:
                row = conn.execute(FIELDS + CATALOG + " AND b.id=%(id)s", {**params, "id": book_id}).fetchone()
                if not row:
                    abort(404, "Book unavailable in this country.")
                return {**row, "country": country}
            page = integer_arg("page", 1)
            size = min(integer_arg("pageSize", 20), 50)
            clause = CATALOG
            if query := request.args.get("q", "").strip():
                params["q"] = query
                clause += " AND (strpos(lower(t.title), lower(%(q)s)) > 0 OR strpos(lower(b.author), lower(%(q)s)) > 0)"
            if genre := request.args.get("genre"):
                params["genre"] = genre
                clause += " AND b.genre=%(genre)s"
            order = {"featured": "b.display_order", "title": "t.title", "price": "o.cents"}.get(
                request.args.get("sort", "featured"))
            if not order:
                abort(400, "Unknown sort option.")
            total = conn.execute("SELECT count(*) AS total " + clause, params).fetchone()["total"]
            rows = conn.execute(FIELDS + clause + f" ORDER BY {order}, b.id LIMIT %(size)s OFFSET %(offset)s",
                                {**params, "size": size, "offset": (page - 1) * size}).fetchall()
            return dict(books=rows, total=total, country=country, currency=currency, page=page, pageSize=size)

    @app.get("/privacy.html")
    def privacy_page():
        return (DIST / "privacy.html").read_text().replace('data-mode="preview"', 'data-mode="api"')

    @app.get("/cart.html")
    def cart_page():
        return (DIST / "cart.html").read_text().replace('data-catalog="catalog.json"', 'data-catalog="/api/books"')

    @app.get("/api/cart")
    @app.put("/api/cart/items/<book_id>")
    def cart(book_id=None):
        key = cart_key()
        country = request.args.get("country", "US")
        lang = language(request.args.get("language", "en"))
        with connect() as conn:
            currency = market(conn, country)
            if book_id is not None:
                set_quantity(conn, key, book_id, country, request.get_json())
            result = quote(conn, key, country, lang, currency)
            profile = current_profile(conn)
            result["account"] = profile
            return result, 200, {"Cache-Control": "private, no-store"}

    @app.post("/api/orders")
    @limiter.limit("8 per minute")
    def checkout():
        try:
            key = UUID(request.headers.get("Idempotency-Key", ""))
        except ValueError:
            abort(400, "Provide a UUID Idempotency-Key header.")
        payload = checkout_payload(request.get_json())
        cart_id = cart_key() if "Authorization" in request.headers else None
        if cart_id is not None:
            payload["cartId"] = str(cart_id)
        with connect() as conn:
            currency = market(conn, payload["country"])
            if currency != payload["currency"]:
                abort(409, "Currency changed. Review the selected market.")
            profile = current_profile(conn)
            profile_id = profile["id"] if profile else None
            expected = request.headers.get("Folio-Checkout-Account")
            if expected is not None and expected != (str(profile_id) if profile_id else "guest"):
                abort(409, "Your sign-in changed. Review the cart again.")
            order_id = uuid4()
            inserted = conn.execute("""
                INSERT INTO orders (id, attempt_key, request_payload, country, currency, profile_id)
                VALUES (%s,%s,%s,%s,%s,%s) ON CONFLICT (attempt_key) DO NOTHING RETURNING id
            """, (order_id, key, Jsonb(payload), payload["country"], currency, profile_id)).fetchone()
            if not inserted:
                prior = conn.execute("SELECT id, request_payload, profile_id FROM orders WHERE attempt_key=%s", (key,)).fetchone()
                if prior["request_payload"] != payload or prior["profile_id"] != profile_id:
                    abort(409, "This checkout key was used for a different order.")
                return confirmation(conn, prior["id"]), 200
            if "demoBuyer" in payload:
                abort(400, "Review this cart again in the current storefront.")
            if cart_id is not None:
                lock_cart(conn, cart_id)
                rows = conn.execute("SELECT book_id, quantity FROM cart_items WHERE cart_id=%s",
                                    (cart_id,)).fetchall()
                reviewed = {item["bookId"]: item["quantity"] for item in payload["items"]}
                if reviewed != {row["book_id"]: row["quantity"] for row in rows}:
                    abort(409, "Cart contents changed. Review the cart again.")
            # Canonical item order gives overlapping checkouts the same row-lock order.
            for item in payload["items"]:
                book = item["bookId"]
                offer = conn.execute(FIELDS + CATALOG + " AND b.id=%(id)s FOR UPDATE OF o",
                                     {**payload, "id": book}).fetchone()
                if not offer:
                    abort(409, f"{book} is unavailable in this country. Remove it from your cart.")
                if offer["cents"] != item["expectedUnitCents"]:
                    abort(409, f"The price of {book} changed. Refresh your cart.")
                if offer["stock"] < item["quantity"]:
                    abort(409, f"Only {offer['stock']} units of {book} remain. Adjust your cart.")
                conn.execute("UPDATE offers SET stock=stock-%s WHERE country=%s AND book_id=%s",
                             (item["quantity"], payload["country"], book))
                conn.execute("INSERT INTO order_items VALUES (%s,%s,%s,%s,%s)",
                             (order_id, book, offer["title"], item["quantity"], offer["cents"]))
            if cart_id is not None:
                conn.execute("DELETE FROM cart_items WHERE cart_id=%s", (cart_id,))
            return confirmation(conn, order_id), 201

    @app.get("/api/cart/data")
    @limiter.limit("4 per minute")
    def export_cart_data():
        key = cart_key()
        with connect() as conn:
            conn.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ")
            profile = current_profile(conn) or {}
            lines = conn.execute("SELECT book_id, quantity FROM cart_items WHERE cart_id=%s", (key,)).fetchall()
            orders = conn.execute("""
                SELECT id, created_at FROM orders
                WHERE ((profile_id IS NULL AND request_payload->>'cartId'=%s) OR profile_id=%s) ORDER BY created_at DESC
            """, (str(key), profile.get("id"))).fetchall()
            for order in orders:
                order.update(confirmation(conn, order["id"]))
        return {"email": profile.get("email"), "cart": lines, "orders": orders}, 200, {"Cache-Control": "private, no-store"}

    @app.delete("/api/cart/data")
    @limiter.limit("4 per minute")
    def erase_cart_data():
        key = cart_key()
        with connect() as conn:
            profile = current_profile(conn) or {}
            lock_cart(conn, key)
            conn.execute("DELETE FROM cart_items WHERE cart_id=%s", (key,))
            conn.execute("""DELETE FROM orders WHERE request_payload->>'cartId'=%s
                            AND (profile_id IS NULL OR profile_id=%s)""", (str(key), profile.get("id")))
        return "", 204

    @app.get("/api/cart/orders")
    def receipt_history():
        key = cart_key()
        page = integer_arg("page", 1)
        size = 20
        with connect() as conn:
            profile = current_profile(conn) or {}
            rows = conn.execute("""
                SELECT id, created_at AS "createdAt", country, currency
                FROM orders WHERE ((profile_id IS NULL AND request_payload->>'cartId'=%s) OR profile_id=%s)
                ORDER BY created_at DESC, id DESC LIMIT %s OFFSET %s
            """, (str(key), profile.get("id"), size + 1, (page - 1) * size)).fetchall()
        return {"orders": rows[:size], "hasMore": len(rows) > size}, 200, {"Cache-Control": "private, no-store"}

    @app.get("/api/orders/<uuid:order_id>")
    def order(order_id):
        with connect() as conn:
            profile = current_profile(conn) or {}
            visible = conn.execute("SELECT 1 FROM orders WHERE id=%s AND (profile_id IS NULL OR profile_id=%s)",
                                   (order_id, profile.get("id"))).fetchone()
            if not visible:
                abort(404, "Order not found.")
            return confirmation(conn, order_id), 200, {"Cache-Control": "private, no-store"}

    return app
