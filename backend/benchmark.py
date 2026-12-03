"""Measure catalog requests via Flask and real PostgreSQL, excluding network latency."""
import os
import platform
from math import ceil
from statistics import median
from time import perf_counter
from uuid import uuid4

import psycopg
from psycopg import sql
from psycopg.conninfo import make_conninfo

from backend.app import create_app
from backend.db import initialize


def main():
    base = os.environ["DATABASE_URL"]
    schema = sql.Identifier("benchmark_" + uuid4().hex)
    endpoints = ["/api/books", "/api/books?q=Moss", "/api/books/ember?country=BR&language=pt-BR",
                 "/api/books?genre=Fiction&sort=price", "/api/books?pageSize=2&page=2"]
    with psycopg.connect(base, autocommit=True) as admin:
        admin.execute(sql.SQL("CREATE SCHEMA {}").format(schema))
        try:
            dsn = make_conninfo(base, options="-c search_path=" + schema.as_string())
            with psycopg.connect(dsn) as conn:
                initialize(conn)
            client = create_app(dsn).test_client()
            samples = []
            for cycle in range(11):
                for url in endpoints:
                    start = perf_counter()
                    response = client.get(url)
                    elapsed = (perf_counter() - start) * 1000
                    if response.status_code != 200:
                        raise RuntimeError(f"{url} returned {response.status_code}")
                    if cycle:
                        samples.append(elapsed)
            print(f"Python {platform.python_version()}, PostgreSQL {admin.info.server_version}, {platform.machine()}")
            print(f"50 sequential GETs after 5 warmups: median {median(samples):.2f} ms, "
                  f"p95 {sorted(samples)[ceil(.95 * len(samples)) - 1]:.2f} ms")
        finally:
            admin.execute(sql.SQL("DROP SCHEMA {} CASCADE").format(schema))


if __name__ == "__main__":
    main()
