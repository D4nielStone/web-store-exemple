"""Apply versioned migrations and seed missing fictional catalog records."""
import json
import os
from pathlib import Path

import psycopg

ROOT = Path(__file__).resolve().parent
DIST = ROOT.parent / "storefront" / "dist"


def initialize(conn):
    with conn.transaction():
        conn.execute("SELECT pg_advisory_xact_lock(721563720)")
        conn.execute("CREATE TABLE IF NOT EXISTS schema_migrations (version text PRIMARY KEY)")
        for migration in sorted((ROOT / "migrations").glob("*.sql")):
            if conn.execute("SELECT 1 FROM schema_migrations WHERE version=%s", (migration.name,)).fetchone():
                continue
            conn.execute(migration.read_text())
            conn.execute("INSERT INTO schema_migrations VALUES (%s)", (migration.name,))
        seed_version = "seed_001_catalog"
        if conn.execute("SELECT 1 FROM schema_migrations WHERE version=%s", (seed_version,)).fetchone():
            return
        conn.execute("INSERT INTO markets VALUES ('US','USD'), ('BR','BRL') ON CONFLICT DO NOTHING")
        brazil = json.loads((ROOT / "market_seed.json").read_text())
        catalog = json.loads((DIST / "catalog.json").read_text())
        for index, book in enumerate(catalog["books"]):
            book_id = book["id"]
            title, description, br_price = brazil[book_id]
            conn.execute("INSERT INTO books VALUES (%s,%s,%s,%s) ON CONFLICT DO NOTHING",
                         (book_id, book["author"], book["genre"], index))
            for lang, name, summary in [("en", book["title"], book["description"]), ("pt-BR", title, description)]:
                conn.execute("INSERT INTO book_translations VALUES (%s,%s,%s,%s) ON CONFLICT DO NOTHING",
                             (book_id, lang, name, summary))
            for country, price in [("US", book["cents"]), ("BR", br_price)]:
                if price is not None:
                    conn.execute("INSERT INTO offers VALUES (%s,%s,%s,12) ON CONFLICT DO NOTHING",
                                 (country, book_id, price))

        conn.execute("INSERT INTO schema_migrations VALUES (%s)", (seed_version,))


if __name__ == "__main__":
    with psycopg.connect(os.environ["DATABASE_URL"]) as conn:
        initialize(conn)
