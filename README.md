# Folio bookstore

[![Verified milestones: 6 of 6](https://img.shields.io/badge/verified_milestones-6_of_6-28594a)](PROJECT_TRACKER.md#milestones)
> [!IMPORTANT]
> The project is made 90% with ai support.

Folio is a bilingual ebook storefront for a full-stack portfolio project. The homepage features six fictional books with original cover artwork. Visitors can search by title or author, filter by genre, sort by title or price, read a synopsis, save books to a shelf, and manage a shopping cart with market-specific prices.

[![Shop the live demo](https://img.shields.io/badge/Live_demo-Shop_on_Render-28594a)](https://folio-bookstore-tnwr.onrender.com/)
[![Preview on GitHub Pages](https://img.shields.io/badge/GitHub_Pages-Preview_storefront-28594a?logo=github)](https://d4nielstone.github.io/web-store-exemple/)
[![Open in Codespaces](https://github.com/codespaces/badge.svg)](https://codespaces.new/D4nielStone/web-store-exemple)

The editor’s pick tilts and moves with the page as you scroll. With reduced motion enabled, its cover stays still.

## Screenshots

<figure>
  <img src="docs/screenshots/desktop.png" alt="Desktop homepage with The Quiet Horizon featured above the first four catalog titles.">
</figure>

<details>
  <summary>View the mobile homepage at 390 pixels wide</summary>
  <p><img src="docs/screenshots/mobile.png" width="390" alt="Mobile homepage with search, country and language controls and the illustrated editor’s pick."></p>
</details>

<details>
  <summary>View the shopping cart</summary>
  <p><img src="docs/screenshots/cart.png" alt="Reviewed cart with two books, USD subtotal, and the Place demo order button."></p>
</details>

<details>
  <summary>Book details and account sign-in</summary>
  <p><img src="docs/screenshots/detail.png" width="390" alt="Compact mobile book detail with price, prominent Add to cart button, and short action buttons."></p>
  <p><img src="docs/screenshots/account.png" alt="Portuguese sign-in page with an illustrated Folio account panel, email form and Google sign-in button."></p>
  <p><img src="docs/screenshots/account-mobile.png" width="390" alt="Mobile Portuguese account page with an illustrated Folio panel and email sign-in form."></p>
</details>

<details>
  <summary>Demo payment choices</summary>
  <p><img src="docs/screenshots/payment.png" alt="Reviewed Brazil cart with Mercado Pago and PayPal choices and a total-price confirmation button."></p>
  <p><img src="docs/screenshots/payment-mobile.png" width="390" alt="Mobile checkout with the Brazil market, demo wallet choices, and the total-price confirmation button."></p>
</details>

## Roadmap progress

**The database-backed store supports browsing through demo checkout.** The storefront supports English and Brazilian Portuguese for the United States and Brazil. Visitors can browse the Brazilian catalog in English and see its BRL prices, or browse the US catalog in Portuguese and see its USD prices. The selected country determines which books are available and what they cost.

| Milestone | Status | Available today | Remaining work |
| --- | --- | --- | --- |
| 1. Project foundation | Verified | Flask storefront and API, PostgreSQL migrations, and seeded US/BR offers | Foundation checks passed. |
| 2. Catalog and product pages | Verified | Independent language and country controls, market pricing, search, genre filters, sorting, four books per page, and linkable book details | Catalog acceptance checks passed. |
| 3. Shopping cart | Verified | Persistent cart, market-specific subtotals, explicit price review, keyboard controls, and screen reader announcements | Cart acceptance checks passed. |
| 4. Checkout and inventory | Verified | Reviewed-cart demo checkout, atomic stock deductions, confirmation, and editable stock conflicts | Checkout and inventory checks passed. |
| 5. Confirmation and recovery | Verified | Reopen receipts from cart order history and recover interrupted checkouts using the original attempt key | Receipt and retry checks passed. |
| 6. Publication | Verified | Public HTTPS checkout, Pages preview, private rights form, Actions tests and reproducible catalog benchmark | [Release verification evidence](https://github.com/D4nielStone/web-store-exemple/releases/tag/v1.0.0) |

A milestone is verified when all its acceptance checks pass. The tracker records those checks, the remaining effort estimates, and the session log. [Project tracker](PROJECT_TRACKER.md)

## Book details, accounts and demo payment

The compact book details card keeps the cover, author, price and **Add to cart** action together on mobile. The catalog pagination previews two covers from the next page. The account area provides email and Google sign-in, receipts and profile controls.

After reviewing a cart, choose a payment method for the selected market. Mercado Pago is offered for Brazil, while PayPal is available in both markets. The selected demo method is recorded on the receipt. Provider links open their public websites. No live payment account, token, or payment processing is used. The visible total is included in the confirmation action. Both English and Brazilian Portuguese are available.

## Architecture and release verification

The live request path runs from the browser through Render’s HTTPS edge to Gunicorn, Flask and private PostgreSQL. GitHub Pages hosts the static catalog preview. Run `python -m backend.benchmark` with the development database configured to reproduce the catalog measurements. The operations guide includes the workload, reference timings, SQL review, rate limits, privacy inventory and private request workflow. [Release operations](docs/release-operations.md)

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

Open [the database-backed storefront](http://127.0.0.1:8413/). Flask serves the storefront and its API from the same origin. The browser requests the US English catalog by default. GitHub Pages serves the static homepage using the bundled books, translations, and market offers. To run that preview separately, use `python3 -m http.server 8412 --bind 127.0.0.1 --directory storefront/dist`.

## Accounts

Open **Account** in the storefront to register with an email and a password of at least 12 characters, sign in, or delete your profile. Email registration uses a password and does not verify ownership of the mailbox. Guest checkout is still available. Signed-in purchases appear in your account history on other devices. The cart itself stays with the browser.

For Google sign-in, create a **Web application** client under **Google Auth Platform → Clients**, register the exact storefront origin under **Authorized JavaScript origins** (for example `http://localhost:8413` for development), and set `GOOGLE_CLIENT_ID` in the Flask environment before starting the service. On Render use the public HTTPS store origin and set the same environment variable. No client secret is used. The server verifies Google's ID token and browser nonce, and identifies the Google profile by its stable subject. Accounts with matching email addresses and different sign-in methods are kept separate by rejecting the second registration. [Google setup](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid)

Migration `006_accounts.sql` adds profiles, expiring sessions and order ownership. Passwords use salted scrypt hashes. Only hashes of session tokens are stored in PostgreSQL. Signing out revokes the session and deleting an account removes its orders and sessions. To exercise both account methods against disposable schemas, run `python -m unittest -v backend.test_api backend.test_checkout_browser`. Google provider responses in the automated tests are simulated.

## Database and API

Versioned SQL migrations live in `backend/migrations/`. The initializer applies pending migrations and seeds six fictional books once. English and Brazilian Portuguese translations share book IDs. A market offer holds price in integer cents and inventory for a book in one country. Brazil offers five titles in BRL. The US offers six in USD, including the exclusive *Small Hours*. Re-running initialization preserves changed offers, stock, and existing orders.

| Endpoint | Behavior |
| --- | --- |
| `GET /api/books` | Filter by `country` (US or BR), `language` (en or pt-BR), `q` (translated title or author), and `genre` (English genre identifier). Sort by `featured`, `title`, or `price`. Pagination starts at `page=1`; `pageSize` defaults to 20 and caps at 50. |
| `GET /api/books/<bookId>` | Read the selected country’s offer and translated details. Unavailable titles return 404. |
| `GET /api/cart` | Quote the anonymous cart for `country` and `language`. Returns current offers, quantities, line totals, eligible subtotal and review eligibility. |
| `PUT /api/cart/items/<bookId>` | Set a quantity with `{"previousQuantity": 0, "quantity": 1}`. Zero removes a line. A stale edit or an increase beyond available stock returns 409. |
| `POST /api/orders` | Send a UUID in the `Idempotency-Key` header. Include the reviewed country, currency, and unit prices. The server locks offers and records the order, item snapshots, and stock deductions in one transaction. |
| `GET /api/cart/orders?page=1` | List receipts for the cart bearer token, newest first, in pages of 20. Each entry includes the order ID, purchase time, country, and currency. |
| `GET /api/orders/<orderId>` | Retrieve a confirmation by its opaque UUID, including the original titles, quantities, unit prices, currency, and total in cents. |

Cart endpoints use an anonymous UUID sent in the `Authorization: Bearer <uuid>` header. The browser keeps this key locally. PostgreSQL stores the book IDs and quantities. Cart changes leave inventory available to other buyers until checkout. The static Pages preview keeps a separate cart in browser storage.

Open a book, choose **Add to cart**, then follow **Cart**. Switching markets preserves quantities and lists unavailable items. Only eligible lines contribute to the subtotal. **Review cart** checks current offers again. If prices or availability changed, the cart displays the new quote for a fresh review. In the full-stack store, choose **Place demo order**. A successful purchase displays the order number and recorded amounts and clears the purchased cart in the same transaction. If an offer sells out or the price or quantities change, checkout refreshes the cart for correction and another review. An interrupted submission can be retried from the same browser tab with its original attempt key. The static Pages preview ends at cart review.

After purchase, open **Cart → Order history** in the same browser or bookmark the receipt address. Receipts use the recorded purchase country, currency, titles, quantities, and unit prices even after you switch markets or the catalog price changes. The receipt link also works after a reload.

Browser checkout sends the cart bearer token. The server compares the submitted quantities with the locked cart and associates signed-in purchases with the authenticated profile. Direct API orders may omit the cart token.

To try a fictional purchase locally, generate a key once and reuse it when retrying the same request.

```sh
key=$(python -c 'import uuid; print(uuid.uuid4())')
curl -i http://127.0.0.1:8413/api/orders \
  -H "Idempotency-Key: $key" -H 'Content-Type: application/json' \
  -d '{"country":"BR","currency":"BRL","language":"pt-BR","items":[{"bookId":"ember","quantity":1,"expectedUnitCents":1990}]}'
```

A new order returns 201. An identical retry returns 200 with the same confirmation. Stock conflicts, stale prices, or a key reused for a different order return 409. Review the cart before starting a changed attempt with a fresh key.

## Test the API

With the virtual environment active and `DATABASE_URL` set, run `python -m unittest -v backend.test_api`. Each test creates and removes its own schema and requires permission to create schemas in the selected database. The suite exercises all four country/language combinations, pagination, stale-price rollback, simultaneous attempts for the final unit, and checkout replay on independent PostgreSQL connections. The backend GitHub Actions workflow runs the API and checkout browser suites with PostgreSQL 17.

## Verify the homepage

1. Tab to search, enter “Moss”, then tab to *The Fern Archive* and press Enter. Escape closes its details. Each book link can also be opened directly.
2. Enter “zzzz” and activate **Browse all books**. The first four books return. Activate **Next** to see the rest.
3. Select **Brazil** and **English**. *A Season of Ember* costs BRL 19.90. Switch the language to **Português (Brasil)** to see *Uma Estação de Brasas* at the same price. Switch the country to the US to see its USD 4.99 offer. Reload to check that both selections persist.
4. At a 390-pixel viewport, verify that cards fit in two columns and genre navigation scrolls independently.

To repeat the automated keyboard and market checks with the seeded storefront running:

```sh
python -m pip install playwright
python -m playwright install chromium
python -m unittest -v backend.test_browser
```

Run `python -m unittest -v backend.test_checkout_browser` with `DATABASE_URL` set to reproduce the two-browser last-unit race and recovery after a dropped response, price change, reload, and market switch. These checkout tests start their own threaded server and isolate each case in a temporary database schema.

The catalog and cart browser suite defaults to the local Flask server on port 8413. Set `STORE_URL` to test the static preview, or `CHROME_BIN` to use an installed Chrome executable.
