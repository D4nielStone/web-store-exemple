# Folio bookstore

Folio is an English-language ebook storefront for a full-stack portfolio project. The homepage features six fictional books with original cover artwork. Visitors can search by title or author, filter by genre, sort by title or price, read a synopsis, and save books to a shelf on their device.

[Open the private homepage preview](https://folio-bookstore.do1167475.chatgpt.site).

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

See [the project tracker](PROJECT_TRACKER.md) for the roadmap and session log.
