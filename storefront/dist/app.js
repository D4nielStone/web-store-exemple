function escapeText(value) {
  const element = document.createElement("span");
  element.textContent = value;
  return element.innerHTML;
}

async function loadCatalog() {
  const url = new URL(document.documentElement.dataset.catalog, location.href);
  const books = [];
  let currency;
  for (let page = 1; ; page++) {
    url.searchParams.set("page", page);
    const response = await fetch(url);
    if (!response.ok) throw new Error("Catalog request failed");
    const catalog = await response.json();
    books.push(...catalog.books);
    currency = catalog.currency;
    if (!catalog.books.length || books.length >= catalog.total) break;
  }
  return { books, currency };
}

async function initializeStore() {
  const { books, currency } = await loadCatalog();
  const formatter = new Intl.NumberFormat("en-US", { style: "currency", currency });
  const price = cents => formatter.format(cents / 100);
  const byId = (id) => document.getElementById(id);
  let saved = new Set();
  try {
    const stored = JSON.parse(localStorage.getItem("folio-shelf"));
    if (Array.isArray(stored))
      saved = new Set(
        stored.filter((id) => books.some((book) => book.id === id)),
      );
  } catch {
    /* The shelf still works for this session when storage is unavailable. */
  }
  let genre = "All books";
  let shelfOnly = false;
  const dialog = byId("details");
  function render() {
    const query = byId("search").value.trim().toLowerCase();
    const matches = books.filter(
      (book) =>
        (genre === "All books" || genre === book.genre) &&
        (!shelfOnly || saved.has(book.id)) &&
        (book.title + " " + book.author).toLowerCase().includes(query),
    );
    if (byId("sort").value === "price") matches.sort((a, b) => a.cents - b.cents);
    if (byId("sort").value === "title")
      matches.sort((a, b) => a.title.localeCompare(b.title));
    byId("heading").textContent = shelfOnly
      ? "My shelf"
      : query
        ? "Search results"
        : genre === "All books"
          ? "Browse the bookstore"
          : genre;
    byId("count").textContent = saved.size;
    byId("shelf").setAttribute("aria-pressed", shelfOnly);
    for (const button of byId("genres").children)
      button.setAttribute(
        "aria-pressed",
        button.textContent === genre && !shelfOnly,
      );
    byId("status").textContent = matches.length + " books shown.";
    byId("books").replaceChildren();
    for (const book of matches) {
      const card = document.createElement("button");
      card.className = "book";
      card.innerHTML = `<img src="art/${encodeURIComponent(book.id)}.webp" alt=""><small>${escapeText(book.genre)}</small><h3>${escapeText(book.title)}</h3><span class="author">${escapeText(book.author)}</span><strong class="price">${price(book.cents)}</strong>`;
      card.onclick = () => showBook(book);
      byId("books").append(card);
    }
    if (!matches.length) {
      const box = document.createElement("div");
      box.className = "empty";
      box.innerHTML = `<p>${shelfOnly && !saved.size ? "Your shelf is empty. Open a book to save it here." : "No books match your search and genre selection."}</p><button class="primary">Browse all books</button>`;
      box.querySelector("button").onclick = () => {
        reset();
        render();
        byId("search").focus();
      };
      byId("books").append(box);
    }
  }
  function reset() {
    genre = "All books";
    shelfOnly = false;
    byId("search").value = "";
  }
  function showBook(book) {
    const body = byId("detail-body");
    body.innerHTML = `<img src="art/${encodeURIComponent(book.id)}.webp" alt=""><small>${escapeText(book.genre)} · Ebook</small><h2 id="book-title">${escapeText(book.title)}</h2><p>By ${escapeText(book.author)}</p><p>${escapeText(book.description)}</p><p><strong>${price(book.cents)}</strong></p><button class="primary"></button><span class="sr" role="status"></span>`;
    dialog.setAttribute("aria-labelledby", "book-title");
    const save = body.querySelector("button");
    const label = () => {
      save.textContent = saved.has(book.id)
        ? "Remove from shelf"
        : "Save to my shelf";
    };
    label();
    save.onclick = () => {
      if (saved.has(book.id)) saved.delete(book.id);
      else saved.add(book.id);
      try {
        localStorage.setItem("folio-shelf", JSON.stringify([...saved]));
      } catch {
        /* Session-only shelf. */
      }
      label();
      byId("count").textContent = saved.size;
      body.querySelector("[role=status]").textContent = saved.has(book.id)
        ? "Book saved."
        : "Book removed.";
    };
    dialog.showModal();
  }
  dialog.onclose = () => {
    if (!shelfOnly) return;
    render();
    byId("shelf").focus();
  };
  byId("close").onclick = () => dialog.close();
  byId("feature").onclick = () =>
    showBook(books.find((book) => book.id === "horizon"));
  byId("feature").disabled = !books.some(book => book.id === "horizon");
  for (const name of [
    "All books",
    "Fiction",
    "Mystery",
    "Romance",
    "Science fiction",
    "Nonfiction",
  ]) {
    const button = document.createElement("button");
    button.textContent = name;
    button.onclick = () => {
      genre = name;
      shelfOnly = false;
      render();
    };
    byId("genres").append(button);
  }
  byId("shelf").onclick = () => {
    const open = !shelfOnly;
    reset();
    shelfOnly = open;
    render();
    byId("collection").scrollIntoView({ block: "start" });
  };
  document.querySelector("form").onsubmit = (event) => {
    event.preventDefault();
    render();
    byId("collection").scrollIntoView({ block: "start" });
  };
  byId("search").oninput = render;
  byId("sort").onchange = render;
  render();
}

initializeStore().catch(() => {
  document.getElementById("feature").disabled = true;
  document.getElementById("books").textContent = "The catalog could not load. Refresh the page to try again.";
});
