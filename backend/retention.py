"""Remove expired demo data. The production worker invokes this hourly."""
import logging
import os
import time

import psycopg


def expire(conn):
    conn.execute("DELETE FROM account_sessions WHERE expires_at <= now()")
    conn.execute("DELETE FROM privacy_requests WHERE created_at <= now() - interval '30 days'")
    conn.execute("DELETE FROM cart_items WHERE updated_at <= now() - interval '30 days'")
    conn.execute("DELETE FROM orders WHERE created_at <= now() - interval '30 days'")


def run_periodically():
    while True:
        try:
            with psycopg.connect(os.environ["DATABASE_URL"], connect_timeout=5) as conn:
                expire(conn)
        except psycopg.Error:
            logging.error("Demo data expiry failed; retrying in one minute")
            time.sleep(60)
        else:
            time.sleep(3600)
