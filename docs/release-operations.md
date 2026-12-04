# Operating the Folio demo

## Request path and hosting

The GitHub Pages site serves the static catalog preview. The live store serves the frontend and JSON API from the same HTTPS origin on Render. Render terminates TLS and provides managed perimeter DDoS protection. A single Node.js process runs Express and its in-memory rate counters. PostgreSQL 17 in Oregon accepts private Render connections only. Pending migrations and the one-time fictional seed run before the web process starts. Keep unrelated private-network callers outside this service’s trust boundary. [Render DDoS protection](https://render.com/docs/ddos-protection) · [Blueprint](../render.yaml)

The existing Render service was created outside the repository Blueprint and still uses the Python runtime with `python -m pip install -r backend/requirements.txt`. That command fails because the Python backend has been removed. Set the existing service runtime to Node, build command to `npm ci`, start command to `npm run db:init && npm start`, and health check to `/healthz`. `.node-version` selects Node 22. These settings are in `render.yaml`; they need to be applied to the already-created service from Render Dashboard or by syncing a Blueprint.

The demo uses free compute. Requests after idle periods may wait for startup. The free database is scheduled to expire on January 3, 2027 at 02:12 UTC. The owner must migrate or upgrade it to keep the demo online beyond that date. [Render free service lifecycle](https://render.com/docs/free)

## Release checks and measurements

1. Install Node.js 22 dependencies with `npm ci`, set `DATABASE_URL` to a disposable PostgreSQL 17 database, and run `npm run db:init`.
2. Start the API with `npm start` and manually check catalog, market, cart, account and checkout flows in the browser. Checkout concurrency and idempotency should be reviewed against PostgreSQL using separate clients before release.
3. Run `npm run benchmark`. The benchmark measures 50 catalog SQL queries after five warm-up queries across US/BR, English/Portuguese and featured/title/price ordering. It reports median and p95 database query time. It excludes Express dispatch, database connection setup, network transit, TLS, cold hosting starts and browser rendering; it does not seed or reset the configured database.
5. Open the live store at a mobile viewport, buy one fictional book, check the currency and recorded amount, reload the receipt, then open it again from order history. The GitHub release records the exact commit, Actions runs, deployment and public verification.

## Security decisions

Catalog parameters, book IDs, prices and quantities use bound SQL parameters. The ORDER BY expression comes from a fixed three-entry mapping. Database migrations and operator-only maintenance execute fixed SQL. The browser sends a reviewed unit price; the server locks stock rows in canonical book order and compares that price with the current offer.

The app caps catalog routes at 120 requests per minute per client and checkout at eight. Submitting a rights request is capped at three per hour. Rate-limited responses return 429 and Retry-After. The counters reset when the worker restarts; adding workers or replicas requires shared counter storage. Under the Render configuration the app uses the Cloudflare-supplied client address. It falls back to the socket peer and ignores arbitrary forwarded-address lists. Only trusted services may reach the app through Render’s private network. [Render proxy trust considerations](https://render.com/articles/host-pocketbase-on-render)

The staging rate-limit procedure sends eight invalid checkout requests from one simulated address and expects the ninth to be limited. A second address completes a fictional order. A separate catalog check verifies the read limit. Perform these checks against a disposable staging database before publication.

## Privacy applicability review

Folio offers its demo to people in Brazil and may receive personal data in infrastructure logs and private messages. Treat those operations as within Brazil’s LGPD territorial scope. Country and language selectors control merchandise and presentation only. Email addresses, Google subjects, and session identifiers can relate to a person. Hosting in Oregon introduces a cross-border processing relationship. The operator should retain the applicable provider agreement and document its transfer mechanism under LGPD article 33 and ANPD Resolution 19. This engineering review does not establish that the operator has executed a particular contractual instrument. [LGPD, articles 3, 5, 7, 18 and 33](https://www.planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709.htm) · [ANPD transfer guidance](https://www.gov.br/anpd/pt-br/assuntos/assuntos-internacionais/transferencia-internacional-de-dados)

Offering a US catalog also warrants a US scope check. The repository describes a portfolio demo with fictional purchases. It provides no evidence of a for-profit business meeting California’s CCPA applicability thresholds. Reassess actual visitor geography, commercial activity and scale if the operator begins collecting real customer details, adds advertising or enables payments. [California Attorney General on CCPA applicability](https://oag.ca.gov/privacy/ccpa)

| Data and location | Purpose and assessed LGPD basis | Access and retention |
| --- | --- | --- |
| Preferences, shelf, local preview quantities and cart bearer key in browser storage | Legitimate interest in restoring the shopping session a visitor chooses to use, art. 7 IX | Same-origin browser storage until the visitor clears it or uses Delete on the privacy page. Each host has its own storage. |
| Checkout retry key, reviewed payload and cart token in session storage | Legitimate interest in preventing duplicate purchases, art. 7 IX | Current tab until the attempt resolves or the browser session ends. |
| Account email, password hash or Google subject and session token digest | Provide the requested account and authenticated order history | Profile until deletion by its holder. Sessions expire after seven days and are revoked on logout. |
| Cart lines, fictional order snapshots, quantities, keys and optional profile reference in PostgreSQL | Legitimate interest in providing a requested, reproducible checkout and receipt, art. 7 IX | Cart bearer for history, export and deletion. Guest receipt URLs are bearer capabilities. Account receipts require the purchasing profile. Expire inactive lines and orders after 30 days at the next hourly sweep while running. Direct API orders outside a browser cart also expire. |
| Rights-request message, topic, response and hash of the visitor’s secret reference in PostgreSQL | Fulfilling applicable rights obligations, art. 7 II | Operator via private DB access; visitor reads the reply using the original reference. Same 30-day expiry from submission. No email or identity document is required. |
| IP and route counter in process memory | Legitimate interest in fair access and abuse prevention, art. 7 IX | Process-local limit windows of one minute or one hour. Express access logging is not enabled. |
| Host-level network, operational and security logs | Service operation and security, assessed under art. 7 IX for the operator; providers describe their own processing | Provider and authorized workspace administrators. Render Dashboard retention depends on the workspace tier (seven days on Hobby). GitHub logs visitor IPs for Pages security; GitHub controls its retention schedule. Application deletion does not erase provider logs. [Render logs](https://render.com/docs/logging) · [GitHub Pages data collection](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection) |

The legitimate-interest assessment rests on a requested demo session, short server retention, fictional checkout, bearer-scoped access and self-service deletion. The store does not request payment information or build advertising profiles. Links to receipts and request references are confidential; the UI keeps the receipt identifier in a URL fragment, and reads rights replies using an authorization header.

## Responding to rights requests

Use the bilingual privacy page for export, deletion or the dedicated private request form. A visitor can inspect, correct or remove current cart and shelf entries. Export excludes authentication secrets. The operator should check the private queue regularly, verify authority before disclosing or changing records, and reply through the private case. A case reference authenticates access to its reply; it does not prove ownership of a separate cart.

From an authorized environment with the production database connection, run `npm run privacy:requests` to list unanswered cases. Reply with `npm run privacy:requests -- reply REFERENCE_HASH "Your response"`. The visitor enters their original reference on the form to read it. Handle confirmation/access requests under article 19: provide a simplified response immediately or a complete declaration within 15 days as applicable. Escalate identity disputes and provider-held records to the operator. Avoid recording references, tokens or messages in public GitHub issues.

The privacy regression tests use fabricated messages and carts. They verify rejection of missing or unrelated credentials, access to the response by its holder, erasure limited to the requesting cart, cascading deletion of order items, and expiry of old records while fresh records remain.
