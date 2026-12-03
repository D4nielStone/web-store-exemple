# Folio bookstore

[![Verified milestones: 0 of 6](https://img.shields.io/badge/verified_milestones-0_of_6-28594a)](PROJECT_TRACKER.md#milestones)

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

**Next priority: multilingual browsing with country-specific catalogs.** The proposed launch covers English and Brazilian Portuguese for the United States and Brazil. Visitors will be able to browse the Brazilian catalog in English and see its BRL prices, or browse the US catalog in Portuguese and see its USD prices. The selected country determines which books are available and what they cost.

| Milestone | Status | Available today | Remaining work |
| --- | --- | --- | --- |
| 1. Project foundation | In progress | Runnable storefront with six fictional ebooks and integer-cent prices | Add the API, PostgreSQL schema, migrations, and reproducible seed with country-specific book offers. |
| 2. Catalog and product pages | In progress | Title and author search, genre filters, sorting, book details, and empty-result reset | Add language and country controls, synchronize books and prices, add pagination, enforce the API page-size limit, and verify the keyboard browsing flow. |
| 3. Shopping cart | Planned | — | Persist cart items and quantities, refresh availability and totals when the country changes, and announce changes to screen readers. |
| 4. Checkout and inventory | Planned | — | Validate market prices, currency, and quantities on the server and test concurrent purchases of the final unit. |
| 5. Confirmation and recovery | Planned | — | Record purchase country, currency, and prices and return the original confirmation when a checkout is retried. |
| 6. Publication | In progress | GitHub Pages storefront preview | Publish the public HTTPS store, verify a mobile purchase, and document CI tests and reproducible performance measurements. |

A milestone is verified when all its acceptance checks pass. The tracker records those checks, the remaining effort estimates, and the session log. [Project tracker](PROJECT_TRACKER.md)

## Run the homepage

From the repository root, start the static server with Python 3:

```sh
python3 -m http.server 8412 --bind 127.0.0.1 --directory storefront/dist
```

Open [the local storefront](http://127.0.0.1:8412/). Stop the server with Ctrl+C.

## Implementation

The homepage uses HTML, CSS, and JavaScript without a build step. The sample catalog in `storefront/dist/app.js` uses integer-cent prices. The reading shelf uses local storage. PostgreSQL and the catalog API are upcoming foundation work.

## Verify the homepage

1. Search for “Moss” and open *The Fern Archive*. Save it to your shelf, close the dialog, and reload. Open **My shelf** to find the saved book.
2. Choose **All books**, search for “zzzz”, then activate **Browse all books**. The six books should return.
3. Choose **Fiction**, sort by price, and open a book with the keyboard. Escape closes its details.
4. At a 390-pixel viewport, verify that cards fit in two columns and the genre bar scrolls independently.
