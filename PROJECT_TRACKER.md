# Bookstore project tracker

**Status on December 3, 2026:** In progress · 0 of 6 milestones verified. The storefront homepage runs with a fictional browser-side catalog.

## Milestones

The estimates below are initial planning assumptions for one contributor. Remaining effort includes implementation, testing, and documentation.

| ID | Milestone | Status | Remaining hours | Acceptance checks | Evidence |
| --- | --- | --- | ---: | --- | --- |
| 1 | Project foundation | In progress | 7 | From a clean clone, follow the README to start the front end, API, and PostgreSQL. Apply migrations and seed data. See books loaded from the database in the browser. Verify books, orders, order items, and integer-cent prices in the schema. | Pending |
| 2 | Catalog and product pages | In progress | 5 | With the keyboard alone, search by title and by author, filter by genre, change pages, and open a book. An empty result explains the outcome and offers a working filter reset. An API request above the page-size ceiling is capped or rejected. | Pending |
| 3 | Shopping cart | Planned | 5 | Add a book, change its quantity, reload, and remove it. Verify quantities and totals throughout. With a screen reader, hear the change while focus stays on the triggering button. When removal deletes that button, focus moves to a logical remaining control. | Pending |
| 4 | Checkout and inventory | Planned | 9 | Complete checkout with fictional details. Verify the API obtains prices from PostgreSQL and validates quantities. Race two distinct checkouts for the final unit. Exactly one order commits, stock reaches zero, and the other buyer sees an explanation and can adjust the cart. A failed transaction leaves no partial order or stock change. | Pending |
| 5 | Confirmation and recovery | Planned | 6 | Show a confirmation with items, quantities, recorded prices, and total. Change a catalog price and verify the existing order retains its original price. Drop the response after commit and retry the same attempt. Verify the same order ID and summary, one order, and one stock deduction. | Pending |
| 6 | Publication | In progress | 5 | Complete a mobile purchase on the public HTTPS demo. Confirm GitHub Actions passes on the release commit. From the README, open the store, understand the architecture, run the concurrency tests, and reproduce the documented performance measurements using the stated dataset and workload. | Pending |

## Time and forecast

Initial remaining effort is **40 person-hours**. At an assumed **4 active hours per workday**, that is **10 workdays after implementation starts**. A calendar release date depends on the actual start date, availability, and time spent waiting for dependencies.

Current remaining estimate: **37 person-hours**, approximately **10 workdays** at the assumed availability.

At each handoff, sum the active minutes in the log for actual effort. Re-estimate the unfinished work in each row from what remains to build and verify. Set verified rows to zero hours. Divide total remaining hours by available hours per workday and round up for the revised forecast. Keep blocked milestones open and record what must happen before work can resume.

## Session log

Use one row per uninterrupted work session. Record local dates and times with a UTC offset. End the row when work pauses. Concurrent contributors each record their own person-time.

| Milestone | Contributor | Start | End | Active minutes | Result, evidence, and next action |
| --- | --- | --- | --- | ---: | --- |
| 1 | Codex | 2026-12-03 16:43 -03:00 | 2026-12-03 16:48 -03:00 | 5 | Site source 6c2d50b. Chrome checks passed for six covers, featured details, saving, author search, empty-result reset, and a 390 px viewport without page overflow. See the README for reproduction. Next: implement the PostgreSQL schema, seed, and catalog API. |
| 1 | Codex | 2026-12-03 16:54 -03:00 | 2026-12-03 16:55 -03:00 | 1 | Captured and inspected Chrome screenshots at 1440 × 1040 and 390 × 844. Checked README milestone statuses and local image paths. Remaining estimate stays at 38 hours. Next: PostgreSQL schema, seed, and catalog API. |
| 6 | Codex | 2026-12-03 17:02 -03:00 | 2026-12-03 17:03 -03:00 | 1 | [Pages deployment](https://github.com/D4nielStone/web-store-exemple/actions/runs/47191745165) passed for 0dd934f. Verified the deployed HTML, CSS, JavaScript and artwork against the repository. Next: verify the purchase flow after checkout implementation. |

## Release decision

Use Planned, In progress, Blocked, or Verified for each milestone. Replace Pending with reproducible evidence before marking a row Verified. Reopen any affected row if a later change breaks its checks. When all six rows pass, update the status at the top with the completion date, release commit, public demo URL, and passing CI run.
