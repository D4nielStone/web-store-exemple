# Folio bookstore

[![Verified milestones: 1 of 6](https://img.shields.io/badge/verified_milestones-1_of_6-28594a)](PROJECT_TRACKER.md#milestones)

Folio is an English-language ebook storefront for a full-stack portfolio project. The homepage features six fictional books with original cover artwork. Visitors can search by title or author, filter by genre, sort by title or price, read a synopsis, and save books to a shelf on their device.

[![Preview on GitHub Pages](https://img.shields.io/badge/GitHub_Pages-Preview_storefront-28594a?logo=github)](https://d4nielstone.github.io/web-store-exemple/) [![Open in GitHub Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/D4nielStone/web-store-exemple)

## Screenshots

<figure>
  <img src="docs/screenshots/desktop.png" alt="Desktop homepage with The Quiet Horizon featured above six illustrated book covers.">
</figure>

<details>
  <summary>View the mobile homepage at 390 pixels wide</summary>
  <p><img src="docs/screenshots/mobile.png" width="390" alt="Mobile homepage with the search field below the Folio logo and the first two books side by side."></p>
</details>

## Roadmap progress

**Next priority: multilingual browsing with country-specific catalogs.** The catalog API supports English and Brazilian Portuguese for the United States and Brazil. Visitors will be able to browse the Brazilian catalog in English and see its BRL prices, or browse the US catalog in Portuguese and see its USD prices. The selected country determines which books are available and what they cost.

| Milestone | Status | Available today | Remaining work |
| --- | --- | --- | --- |
| 1. Project foundation | Verified | Flask storefront and API, PostgreSQL migrations, and seeded US/BR offers | Foundation checks passed. |
| 2. Catalog and product pages | In progress | Title and author search, genre filters, sorting, book details, and empty-result reset | Connect market and language controls, add browser pagination, and verify the keyboard browsing flow. |
| 3. Shopping cart | Planned | — | Persist cart items and quantities, refresh availability and totals when the country changes, and announce changes to screen readers. |
| 4. Checkout and inventory | In progress | Transactional checkout with stock locks and price checks | Connect the cart and show actionable checkout conflicts. |
| 5. Confirmation and recovery | In progress | Idempotent order creation and immutable purchase summaries | Connect the confirmation and network-retry flows to the storefront. |
| 6. Publication | In progress | GitHub Pages storefront preview | Publish the public HTTPS store, verify a mobile purchase, and document CI tests and reproducible performance measurements. |

A milestone is verified when all its acceptance checks pass. The tracker records those checks, the remaining effort estimates, and the session log. [Project tracker](PROJECT_TRACKER.md)

## Run the full stack

Use Python 3.12 and a running PostgreSQL 17 server. From the repository root, create a virtual environment and install the API dependencies.

```sh
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -r backend/requirements.txt
```

With a local PostgreSQL role allowed to create databases and authenticate through the local socket, create an empty database once. If you already have an empty database, set `DATABASE_URL` to its connection string instead.

```sh
createdb folio
export DATABASE_URL=postgresql:///folio
python -m backend.db
python -m flask --app backend.app run --port 8413
```

Open [the database-backed storefront](http://127.0.0.1:8413/). Flask serves the storefront and its API from the same origin. The browser requests the US English catalog by default. GitHub Pages serves the static homepage using the bundled US catalog fixture. To run that preview separately, use `python3 -m http.server 8412 --bind 127.0.0.1 --directory storefront/dist`.

## Database and API

Versioned SQL migrations live in `backend/migrations/`. The initializer applies pending migrations and seeds six fictional books once. English and Brazilian Portuguese translations share book IDs. A market offer holds price in integer cents and inventory for a book in one country. Brazil offers five titles in BRL. The US offers six in USD, including the exclusive *Small Hours*. Re-running initialization preserves changed offers, stock, and existing orders.

| Endpoint | Behavior |
| --- | --- |
| `GET /api/books` | Filter by `country` (US or BR), `language` (en or pt-BR), `q` (translated title or author), and `genre` (English genre identifier). Sort by `featured`, `title`, or `price`. Pagination starts at `page=1`; `pageSize` defaults to 20 and caps at 50. |
| `GET /api/books/<bookId>` | Read the selected country’s offer and translated details. Unavailable titles return 404. |
| `POST /api/orders` | Send a UUID in the `Idempotency-Key` header. Include the reviewed country, currency, and unit prices. The server locks offers and records the order, item snapshots, and stock deductions in one transaction. |
| `GET /api/orders/<orderId>` | Retrieve a confirmation by its opaque UUID, including the original titles, quantities, unit prices, currency, and total in cents. |

To try a fictional purchase locally, generate a key once and reuse it when retrying the same request.

```sh
key=$(python -c 'import uuid; print(uuid.uuid4())')
curl -i http://127.0.0.1:8413/api/orders \
  -H "Idempotency-Key: $key" -H 'Content-Type: application/json' \
  -d '{"country":"BR","currency":"BRL","language":"pt-BR","items":[{"bookId":"ember","quantity":1,"expectedUnitCents":1990}]}'
```

A new order returns 201. An identical retry returns 200 with the same confirmation. Stock conflicts, stale prices, or a key reused for a different order return 409. Review the cart before starting a changed attempt with a fresh key.

## Test the API

With the virtual environment active and `DATABASE_URL` set, run `python -m unittest -v backend.test_api`. Each test creates and removes its own schema and requires permission to create schemas in the selected database. The suite exercises all four country/language combinations, pagination, stale-price rollback, simultaneous attempts for the final unit, and checkout replay on independent PostgreSQL connections. The backend GitHub Actions workflow runs the same suite with PostgreSQL 17.

## Verify the homepage

1. Search for “Moss” and open *The Fern Archive*. Save it to your shelf, close the dialog, and reload. Open **My shelf** to find the saved book.
2. Choose **All books**, search for “zzzz”, then activate **Browse all books**. The six books should return.
3. Choose **Fiction**, sort by price, and open a book with the keyboard. Escape closes its details.
4. At a 390-pixel viewport, verify that cards fit in two columns and the genre bar scrolls independently.
