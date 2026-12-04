# Bookstore project tracker

**December 4, 2026 · Backend migration in progress · 0 of 6 milestones reverified.** The v1.0.0 release evidence below records the prior Flask build; rerun the affected checks against Express before marking milestones verified again.

## Verified catalog requirements

The catalog supports English and Brazilian Portuguese in the United States (USD) and Brazil (BRL). Visitors can choose either language in either country.

| Acceptance scenario | Expected result |
| --- | --- |
| Switch only the language | Navigation, search controls, book details, empty states, and accessibility announcements use the chosen language. The same book IDs, currency, and unit prices remain available. |
| Switch only the country | The featured book, search results, genre filters, and detail views use the selected market’s offers. A book exclusive to the previous market becomes unavailable. A shared book displays its seeded price and currency for the new market. |
| Switch countries twice quickly, then reload | The final selection wins. Both preferences survive reload, and the page never pairs one market’s books with another market’s prices. |
| Update the price of a shared book in one market | On the next catalog fetch, the list and details show the revised price. The price in the other market remains unchanged. |

Seed at least one shared book with different prices and one exclusive book to make these checks reproducible. Run the catalog checks across all four language–country combinations.

## Milestones

The estimates below are initial planning assumptions for one contributor. Remaining effort includes implementation, testing, and documentation.

| ID | Milestone | Status | Remaining hours | Acceptance checks | Evidence |
| --- | --- | --- | ---: | --- | --- |
| 1 | Project foundation | In progress | 2 | From a clean clone, follow the README to start the front end, API, and PostgreSQL. Apply migrations and seed data. See books loaded from the database in the browser. Verify books, orders, order items, and integer-cent prices in the schema. Verify seeded country-specific availability, currency, and prices through the API. | Prior Flask evidence retained for history; Node.js implementation requires fresh PostgreSQL and browser verification. |
| 2 | Catalog and product pages | In progress | 2 | With the keyboard alone, search by title and by author, filter by genre, change pages, and open a book. An empty result explains the outcome and offers a working filter reset. An API request above the page-size ceiling is capped or rejected. Pass the language and country scenarios above. | Prior release evidence retained; reverify catalog and pagination against Express. |
| 3 | Shopping cart | In progress | 2 | Add a book, change its quantity, reload, and remove it. Verify quantities and totals throughout. With a screen reader, hear the change while focus stays on the triggering button. When removal deletes that button, focus moves to a logical remaining control. Switch countries with a populated cart. Explain unavailable items, refresh eligible prices and totals, and require review before checkout. | Prior release evidence retained; reverify cart API against Express. |
| 4 | Checkout and inventory | In progress | 3 | Complete checkout with fictional details. Verify the API obtains prices from PostgreSQL and validates quantities. Race two distinct checkouts for the final unit. Exactly one order commits, stock reaches zero, and the other buyer sees an explanation and can adjust the cart. A failed transaction leaves no partial order or stock change. Resolve offers for the checkout country on the server and reject unavailable books or stale prices before purchase. | Prior release evidence retained; concurrency and rollback checks must run against Express and PostgreSQL. |
| 5 | Confirmation and recovery | In progress | 2 | Show a confirmation with items, quantities, recorded prices, and total. Change a catalog price and verify the existing order retains its original price. Drop the response after commit and retry the same attempt. Verify the same order ID and summary, one order, and one stock deduction. After a market switch or offer update, the original confirmation still shows the purchased country, currency, and unit prices. | Prior release evidence retained; verify replay and receipt persistence against Express. |
| 6 | Publication | In progress | 2 | Complete both high-priority tasks below and record their evidence. Complete a mobile purchase on the public HTTPS demo. Confirm GitHub Actions passes on the release commit. From the README, open the store, understand the architecture, run the concurrency checks, and reproduce the documented performance measurements. | Node.js Render deployment and new release evidence are pending. |

## High-priority release tasks

The operations guide records the deployed settings, staging checks and data inventory.

- [x] **Protect the public store against external attacks.** Review database access for parameterized queries and allowlisted sort fields. Verify that punctuation in search input is handled as literal text. Configure hosting-level DDoS mitigation and rate limits for abusive bots on catalog and checkout routes. Record the deployed settings and a bounded staging check showing that excess requests receive a limit response while a separate shopper can complete a purchase.
- [x] **Protect personal data under applicable local laws, including Brazil’s LGPD.** Inventory checkout, browser storage, hosting and log data. Document the jurisdictions and obligations that apply to the store’s actual processing, independently of the shopper’s language and selected catalog country. For each data category, record its purpose, applicable legal basis, access controls and retention period. Publish a privacy notice in both storefront languages. Use fictional records to verify restricted access, retention and deletion rules, and the process for responding to applicable user rights requests. Record the results before release.

## Time and forecast

Initial remaining effort is **40 person-hours**. At an assumed **4 active hours per workday**, that is **10 workdays after implementation starts**. A calendar release date depends on the actual start date, availability, and time spent waiting for dependencies.

Current remaining estimate: **14 person-hours**.

At each handoff, sum the active minutes in the log for actual effort. Re-estimate the unfinished work in each row from what remains to build and verify. Set verified rows to zero hours. Divide total remaining hours by available hours per workday and round up for the revised forecast. Keep blocked milestones open and record what must happen before work can resume.

## Session log

Use one row per uninterrupted work session. Record local dates and times with a UTC offset. End the row when work pauses. Concurrent contributors each record their own person-time.

| Milestone | Contributor | Start | End | Active minutes | Result, evidence, and next action |
| --- | --- | --- | --- | ---: | --- |
| 1 | Codex | 2026-12-04 18:40 -03:00 | 2026-12-04 18:46 -03:00 | 6 | Replaced Flask modules and Python dependencies with Express routes, PostgreSQL pool/migrations and seed runner, account and privacy routes, retention, benchmark, and admin CLI. Updated Render, CI, README and operations docs. `npm ci`, Node.js syntax checks, and `git diff --check` passed; dependency audit reported no vulnerabilities. Integration, browser and deployment checks remain pending. Next: run PostgreSQL-backed acceptance checks on Node.js, then deploy and verify the release candidate. |
| 6 | Codex | 2026-12-04 19:00 -03:00 | 2026-12-04 19:16 -03:00 | 16 | Split Express into app/bootstrap, HTTP utilities, store services, page/catalog/cart/order/account/privacy routes, and a retention worker. Added database-backed `/healthz`, pinned Render Node 22 with `.node-version`, and aligned Blueprint resource names and health path with the live resources. Node syntax, YAML parsing, and `git diff --check` passed. Render logs confirm the failed deploy used the existing Python Dashboard command to install the removed requirements file; the log also confirms Node 22 is recognized. Dashboard access requires sign-in to change the existing service settings. Next: update/sync the service to Node, then run PostgreSQL/browser checks and verify deploy. |
| 1 | Codex | 2026-12-03 16:43 -03:00 | 2026-12-03 16:48 -03:00 | 5 | Site source 6c2d50b. Chrome checks passed for six covers, featured details, saving, author search, empty-result reset, and a 390 px viewport without page overflow. See the README for reproduction. Next: implement the PostgreSQL schema, seed, and catalog API. |
| 1 | Codex | 2026-12-03 16:54 -03:00 | 2026-12-03 16:55 -03:00 | 1 | Captured and inspected Chrome screenshots at 1440 × 1040 and 390 × 844. Checked README milestone statuses and local image paths. Remaining estimate stays at 38 hours. Next: PostgreSQL schema, seed, and catalog API. |
| 6 | Codex | 2026-12-03 17:02 -03:00 | 2026-12-03 17:03 -03:00 | 1 | [Pages deployment](https://github.com/D4nielStone/web-store-exemple/actions/runs/47191745165) passed for 0dd934f. Verified the deployed HTML, CSS, JavaScript and artwork against the repository. Next: verify the purchase flow after checkout implementation. |
| 1 | Codex | 2026-12-03 17:11 -03:00 | 2026-12-03 17:11 -03:00 | 1 | Checked all six README statuses and the revised 45-hour estimate against milestone rows. Next: implement and seed country-specific offers in PostgreSQL. |
| 1 | Codex | 2026-12-03 17:15 -03:00 | 2026-12-03 17:19 -03:00 | 5 | Ran python -m backend.db and python -m unittest -v backend.test_api on PostgreSQL 17. Five tests passed. Chrome rendered a database-only title from /api/books. Next: storefront language and country controls. |
| 2 | Codex | 2026-12-03 17:27 -03:00 | 2026-12-03 17:30 -03:00 | 3 | Five API tests and both browser tests passed. Repeated browser tests on the static preview. Changed only a BR offer in an isolated PostgreSQL schema; Chrome showed the updated price in the list and details and the original US price. Refreshed screenshots. Next: shopping cart. |
| 3 | Codex | 2026-12-03 17:35 -03:00 | 2026-12-03 17:42 -03:00 | 7 | Seven PostgreSQL API tests and three Chrome browser tests passed. Repeated browser checks on the static preview. Verified that a price change requires another review. Orca announced “A Season of Ember. Quantity 2. Subtotal $9.98.” Focus stayed on Increase quantity. Next: connect the reviewed cart to checkout. |
| 6 | Codex | 2026-12-03 17:39 -03:00 | 2026-12-03 17:40 -03:00 | 1 | Added both planned release tasks. Checked the two open items, 29-hour milestone sum, README local links, anchors and images with Python. git diff --check passed. Next: inventory data flows and review database queries and hosting protections. |
| 4 | Codex | 2026-12-03 17:46 -03:00 | 2026-12-03 17:49 -03:00 | 3 | Ran backend.test_api, backend.test_checkout_browser, and backend.test_browser locally: 13 tests passed. In the isolated last-unit race, the buyer with the 409 removed the sold-out item. A lost response recovered the same order after reload. Next: complete milestone 5 confirmation access and verification. |
| 5 | Codex | 2026-12-03 17:54 -03:00 | 2026-12-03 17:56 -03:00 | 3 | Ran backend.test_api, backend.test_checkout_browser and backend.test_browser locally: 14 tests passed. Confirmed cart-scoped order history, identical replay after response loss, and the original BRL receipt after price and market changes. Refreshed cart screenshot. Next: publication and release checks. |
| 6 | Codex | 2026-12-03 17:59 -03:00 | 2026-12-03 18:05 -03:00 | 6 | Added publication configuration, privacy form, limits, expiry checks and benchmark. Render planned the two free resources. |
| 6 | Codex | 2026-12-03 23:12 -03:00 | 2026-12-03 23:17 -03:00 | 5 | Deployed the free Render resources, verified the public mobile purchase and documented the candidate. [Release, deployment and CI evidence](https://github.com/D4nielStone/web-store-exemple/releases/tag/v1.0.0). |

## Release decision

Use Planned, In progress, Blocked, or Verified for each milestone. Replace Pending with reproducible evidence before marking a row Verified. Reopen any affected row if a later change breaks its checks. When all six rows pass, update the status at the top with the completion date, release commit, public demo URL, and passing CI run.

## Feature phase

| Feature | Owner | Session start | Result |
| --- | --- | --- | --- |
| Email and Google accounts | Codex | 2026-12-03 23:31 -03:00 | 23:36 -03:00, 5 active minutes. Implemented persisted profiles, email/password and Google identity, revocable sessions, and account-scoped receipts. Ran 21 PostgreSQL and Chrome tests with `python -m unittest -v backend.test_api backend.test_checkout_browser backend.test_browser`. All passed, including Portuguese signup, logout and login. Google provider claims were simulated in the automated tests. Remaining external check: interactive consent with an authorized Google account. |
| Account deployment | Codex | 2026-12-03 23:36 -03:00 | 23:39 -03:00, 3 active minutes. Deployed f92ee4c. Verified signup, reload, logout, login and deletion of a disposable profile over HTTPS. The Google button opened the provider's sign-in screen for the Folio origin. A personal consent flow remains unverified. [Application CI](https://github.com/D4nielStone/web-store-exemple/actions/runs/47252908714) · [Pages deployment](https://github.com/D4nielStone/web-store-exemple/actions/runs/47253084559). |
| Visual refresh and editor’s pick motion | Codex | 2026-12-03 23:44 -03:00 | 23:47 -03:00, 3 active minutes. Refreshed the catalog, detail dialog, cart, account and privacy pages. Chrome verified scroll-driven cover movement, reduced motion and horizontal fit at 320, 390 and 1440 px. Six browser tests passed with `python -m unittest backend.test_browser backend.test_checkout_browser`. Updated desktop, mobile and cart screenshots. Remaining implementation estimate: 0 hours. |
| Book purchase, discovery and demo wallets | Codex | 2026-12-04 15:15 -03:00 | 2026-12-04 15:29 -03:00, 14 active minutes. Simplified the responsive purchase card, added next-page book cover previews, refreshed the account dashboard, and built bilingual Mercado Pago and PayPal demo choices into checkout and receipts. Mercado Pago is limited to Brazil. Ran all 24 PostgreSQL and browser tests with `python -m unittest -v backend.test_api backend.test_checkout_browser backend.test_browser`, plus a focused wallet test and responsive checks at 320, 390 and 1440 px. Verified reduced-motion behavior and the live Google account button. A public mobile checkout check verified both market menus and removed its test cart without placing an order. Render serves commit `4559fe1`. GitHub Actions passed [API tests](https://github.com/D4nielStone/web-store-exemple/actions/runs/47397331506) and [Pages deployment](https://github.com/D4nielStone/web-store-exemple/actions/runs/47397331534). Updated desktop, mobile, book detail, discovery, account, and payment screenshots. |
