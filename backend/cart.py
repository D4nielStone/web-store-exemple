"""Anonymous carts store quantities; the selected country's offers supply prices."""
from uuid import UUID

from flask import abort, request


def cart_key():
    auth = request.authorization
    if auth and auth.type == "bearer" and auth.token:
        try:
            return UUID(auth.token)
        except ValueError:
            pass
    abort(401, "A cart bearer token is required.")


def quote(conn, key, country, language, currency):
    lines = conn.execute("""
        SELECT c.book_id AS id, c.quantity, b.author, t.title, o.cents, o.stock
        FROM cart_items c JOIN books b ON b.id=c.book_id
        JOIN book_translations t ON t.book_id=b.id AND t.language=%s
        LEFT JOIN offers o ON o.book_id=b.id AND o.country=%s
        WHERE c.cart_id=%s ORDER BY b.display_order, b.id
    """, (language, country, key)).fetchall()
    total = 0
    for line in lines:
        eligible = line["stock"] is not None and line["stock"] >= line["quantity"]
        line["lineCents"] = line["quantity"] * line["cents"] if eligible else None
        if eligible:
            total += line["lineCents"]
    return dict(country=country, currency=currency, items=lines, totalCents=total,
                canReview=bool(lines) and all(row["lineCents"] is not None for row in lines))


def lock_cart(conn, key):
    conn.execute("SELECT pg_advisory_xact_lock(hashtextextended(%s,0))", (str(key),))


def set_quantity(conn, key, book, country, body):
    if not isinstance(body, dict) or body.keys() != {"quantity", "previousQuantity"}:
        abort(400, "Provide quantity and previousQuantity.")
    quantity, previous = body["quantity"], body["previousQuantity"]
    if any(type(n) is not int or not 0 <= n <= 999 for n in (quantity, previous)):
        abort(400, "Quantities must be integers from 0 to 999.")
    lock_cart(conn, key)
    row = conn.execute("SELECT quantity FROM cart_items WHERE cart_id=%s AND book_id=%s",
                       (key, book)).fetchone()
    current = row["quantity"] if row else 0
    if current != previous:
        abort(409, "Cart quantity changed. Refresh the cart.")
    if quantity == 0:
        conn.execute("DELETE FROM cart_items WHERE cart_id=%s AND book_id=%s", (key, book))
        return
    if quantity > current:
        offer = conn.execute("SELECT stock FROM offers WHERE country=%s AND book_id=%s",
                             (country, book)).fetchone()
        if not offer or quantity > offer["stock"]:
            abort(409, "The selected market cannot supply that quantity.")
        if not row and conn.execute("SELECT count(*) AS n FROM cart_items WHERE cart_id=%s",
                                    (key,)).fetchone()["n"] >= 50:
            abort(409, "The cart can hold up to 50 distinct books.")
    conn.execute("""INSERT INTO cart_items (cart_id, book_id, quantity) VALUES (%s,%s,%s)
                    ON CONFLICT (cart_id,book_id) DO UPDATE SET quantity=excluded.quantity, updated_at=now()""",
                 (key, book, quantity))
