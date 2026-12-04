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

**The database-backed store supports browsing through demo checkout. Backend migration to Node.js is in progress.** The storefront supports English and Brazilian Portuguese for the United States and Brazil. Visitors can browse the Brazilian catalog in English and see its BRL prices, or browse the US catalog in Portuguese and see its USD prices. The selected country determines which books are available and what they cost.

| Milestone                    | Status   | Available today                                                                                                                           | Remaining work                                                                                        |
| ---------------------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------- |
| 1. Project foundation        | In progress | Express API, PostgreSQL migrations, and seeded US/BR offers                                                                              | Reverify foundation on Node.js.                                                                        |
| 2. Catalog and product pages | In progress | Independent language and country controls, market pricing, search, filters, sorting, and book details                                    | Reverify API catalog acceptance checks.                                                                |
| 3. Shopping cart             | In progress | Persistent cart, market-specific subtotals, price review, keyboard and screen reader support                                             | Reverify cart API behavior.                                                                             |
| 4. Checkout and inventory    | In progress | Reviewed-cart demo checkout, stock deductions, and conflict handling                                                                     | Reverify transactions and concurrent buyers on PostgreSQL.                                             |
| 5. Confirmation and recovery | In progress | Receipt history and idempotent checkout recovery                                                                                        | Reverify receipts and retries.                                                                         |
| 6. Publication               | In progress | Render and Pages configuration                                                                                                           | Switch the existing Render service from Python to Node.js, deploy, and rerun publication checks.       |

A milestone is verified when all its acceptance checks pass. The tracker records those checks, the remaining effort estimates, and the session log. [Project tracker](PROJECT_TRACKER.md)

## Book details, accounts and demo payment

The compact book details card keeps the cover, author, price and **Add to cart** action together on mobile. The catalog pagination previews two covers from the next page. The account area provides email and Google sign-in, receipts and profile controls.

After reviewing a cart, choose a payment method for the selected market. Mercado Pago is offered for Brazil, while PayPal is available in both markets. The selected demo method is recorded on the receipt. Provider links open their public websites. No live payment account, token, or payment processing is used. The visible total is included in the confirmation action. Both English and Brazilian Portuguese are available.

## Architecture and release verification

The live request path runs from the browser through Render’s HTTPS edge to Node.js, Express and private PostgreSQL. `backend/server.js` starts the process, `backend/app.js` wires route modules, and `backend/store-service.js` contains shared PostgreSQL operations. GitHub Pages hosts the static catalog preview. Run `npm run benchmark` with the development database configured to measure catalog-query timings. The existing Render service still needs its Dashboard runtime and commands switched from Python to Node.js; the last build used the stale Python command. [Release operations](docs/release-operations.md)

## Run the full stack

Use Node.js 22 or newer and a running PostgreSQL 17 server. From the repository root, install the API dependencies.

```sh
npm ci
```

With a local PostgreSQL role allowed to create databases and authenticate through the local socket, create an empty database once. Node's `pg` driver needs `PGHOST` set to the PostgreSQL socket directory for peer authentication; on Ubuntu this is usually `/var/run/postgresql`. If you use a TCP database, set `DATABASE_URL` to its host, port, database, username, and password instead.

```sh
createdb folio
export PGHOST=/var/run/postgresql
export DATABASE_URL=postgresql:///folio
npm run db:init
npm start
```

Open [the database-backed storefront](http://127.0.0.1:8000/). Express serves the storefront and its API from the same origin. The browser requests the US English catalog by default. GitHub Pages serves the static homepage using the bundled books, translations, and market offers. To run that preview separately, use `npx http-server storefront/dist -p 8412 -a 127.0.0.1`.

## Accounts

Open **Account** in the storefront to register with an email and a password of at least 12 characters, sign in, or delete your profile. Email registration uses a password and does not verify ownership of the mailbox. Guest checkout is still available. Signed-in purchases appear in your account history on other devices. The cart itself stays with the browser.

For Google sign-in, create a **Web application** client under **Google Auth Platform → Clients**, register the exact storefront origin under **Authorized JavaScript origins** (for example `http://localhost:8000` for development), and set `GOOGLE_CLIENT_ID` in the Node.js environment before starting the service. On Render use the public HTTPS store origin and set the same environment variable. No client secret is used. The server verifies Google's ID token and browser nonce, and identifies the Google profile by its stable subject. Accounts with matching email addresses and different sign-in methods are kept separate by rejecting the second registration. [Google setup](https://developers.google.com/identity/gsi/web/guides/get-google-api-clientid)

Migration `006_accounts.sql` adds profiles, expiring sessions and order ownership. Passwords use salted scrypt hashes. Only hashes of session tokens are stored in PostgreSQL. Signing out revokes the session and deleting an account removes its orders and sessions.

## Database and API

Versioned SQL migrations live in `backend/migrations/`. The initializer applies pending migrations and seeds six fictional books once. English and Brazilian Portuguese translations share book IDs. A market offer holds price in integer cents and inventory for a book in one country. Brazil offers five titles in BRL. The US offers six in USD, including the exclusive *Small Hours*. Re-running initialization preserves changed offers, stock, and existing orders.

| Endpoint                       | Behavior                                                                                                                                                                                                                                              |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/books`               | Filter by `country` (US or BR), `language` (en or pt-BR), `q` (translated title or author), and `genre` (English genre identifier). Sort by `featured`, `title`, or `price`. Pagination starts at `page=1`; `pageSize` defaults to 20 and caps at 50. |
| `GET /api/books/<bookId>`      | Read the selected country’s offer and translated details. Unavailable titles return 404.                                                                                                                                                              |
| `GET /api/cart`                | Quote the anonymous cart for `country` and `language`. Returns current offers, quantities, line totals, eligible subtotal and review eligibility.                                                                                                     |
| `PUT /api/cart/items/<bookId>` | Set a quantity with `{"previousQuantity": 0, "quantity": 1}`. Zero removes a line. A stale edit or an increase beyond available stock returns 409.                                                                                                    |
| `POST /api/orders`             | Send a UUID in the `Idempotency-Key` header. Include the reviewed country, currency, and unit prices. The server locks offers and records the order, item snapshots, and stock deductions in one transaction.                                         |
| `GET /api/cart/orders?page=1`  | List receipts for the cart bearer token, newest first, in pages of 20. Each entry includes the order ID, purchase time, country, and currency.                                                                                                        |
| `GET /api/orders/<orderId>`    | Retrieve a confirmation by its opaque UUID, including the original titles, quantities, unit prices, currency, and total in cents.                                                                                                                     |

Cart endpoints use an anonymous UUID sent in the `Authorization: Bearer <uuid>` header. The browser keeps this key locally. PostgreSQL stores the book IDs and quantities. Cart changes leave inventory available to other buyers until checkout. The static Pages preview keeps a separate cart in browser storage.

Open a book, choose **Add to cart**, then follow **Cart**. Switching markets preserves quantities and lists unavailable items. Only eligible lines contribute to the subtotal. **Review cart** checks current offers again. If prices or availability changed, the cart displays the new quote for a fresh review. In the full-stack store, choose **Place demo order**. A successful purchase displays the order number and recorded amounts and clears the purchased cart in the same transaction. If an offer sells out or the price or quantities change, checkout refreshes the cart for correction and another review. An interrupted submission can be retried from the same browser tab with its original attempt key. The static Pages preview ends at cart review.

After purchase, open **Cart → Order history** in the same browser or bookmark the receipt address. Receipts use the recorded purchase country, currency, titles, quantities, and unit prices even after you switch markets or the catalog price changes. The receipt link also works after a reload.

Browser checkout sends the cart bearer token. The server compares the submitted quantities with the locked cart and associates signed-in purchases with the authenticated profile. Direct API orders may omit the cart token.

To try a fictional purchase locally, generate a key once and reuse it when retrying the same request.

```sh
key=$(node -e 'console.log(require("node:crypto").randomUUID())')
curl -i http://127.0.0.1:8000/api/orders \
  -H "Idempotency-Key: $key" -H 'Content-Type: application/json' \
  -d '{"country":"BR","currency":"BRL","language":"pt-BR","items":[{"bookId":"ember","quantity":1,"expectedUnitCents":1990}]}'
```

A new order returns 201. An identical retry returns 200 with the same confirmation. Stock conflicts, stale prices, or a key reused for a different order return 409. Review the cart before starting a changed attempt with a fresh key.

## Check the API source

With dependencies installed, check the JavaScript syntax with `find backend -name '*.js' -print0 | xargs -0 -n1 node --check`. Set `DATABASE_URL` to a development PostgreSQL database before running the initializer, API, privacy request CLI, or catalog benchmark.

## Verify the homepage

1. Tab to search, enter “Moss”, then tab to *The Fern Archive* and press Enter. Escape closes its details. Each book link can also be opened directly.
2. Enter “zzzz” and activate **Browse all books**. The first four books return. Activate **Next** to see the rest.
3. Select **Brazil** and **English**. *A Season of Ember* costs BRL 19.90. Switch the language to **Português (Brasil)** to see *Uma Estação de Brasas* at the same price. Switch the country to the US to see its USD 4.99 offer. Reload to check that both selections persist.
4. At a 390-pixel viewport, verify that cards fit in two columns and genre navigation scrolls independently.

The JavaScript API runs on port 8000 by default. Set `PORT` to use another port. Set `STORE_URL` when pointing manual browser checks at a deployed store or static preview.
