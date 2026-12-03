const books = [
  {
    id: "ember",
    title: "A Season of Ember",
    author: "Nora Vale",
    genre: "Romance",
    cents: 499,
    description:
      "Two former friends spend one last summer restoring the flower farm where they grew up.",
  },
  {
    id: "fern",
    title: "The Fern Archive",
    author: "Iris Moss",
    genre: "Mystery",
    cents: 699,
    description:
      "A botanist finds a missing person’s letters pressed between the pages of a century-old herbarium.",
  },
  {
    id: "hours",
    title: "Small Hours",
    author: "Leo Park",
    genre: "Nonfiction",
    cents: 399,
    description:
      "Essays on the bakers, bus drivers and radio hosts who keep a sleeping city alive.",
  },
  {
    id: "orbit",
    title: "Orbit of Dust",
    author: "Mira Sol",
    genre: "Science fiction",
    cents: 599,
    description:
      "At the edge of a failing orbital station, a mechanic hears a transmission in her grandfather’s voice.",
  },
  {
    id: "sunday",
    title: "After Sunday",
    author: "Ada Lane",
    genre: "Fiction",
    cents: 499,
    description:
      "Four siblings come home for a Sunday lunch that changes the course of their week.",
  },
  {
    id: "horizon",
    title: "The Quiet Horizon",
    author: "Elias Wren",
    genre: "Fiction",
    cents: 799,
    description:
      "A cartographer returns to the coast she left behind, carrying a map that ends at her childhood home.",
  },
];
const byId = (id) => document.getElementById(id);
const price = (cents) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(
    cents / 100,
  );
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
    card.innerHTML = `<img src="art/${book.id}.webp" alt=""><small>${book.genre}</small><h3>${book.title}</h3><span class="author">${book.author}</span><strong class="price">${price(book.cents)}</strong>`;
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
  body.innerHTML = `<img src="art/${book.id}.webp" alt=""><small>${book.genre} · Ebook</small><h2 id="book-title">${book.title}</h2><p>By ${book.author}</p><p>${book.description}</p><p><strong>${price(book.cents)}</strong></p><button class="primary"></button><span class="sr" role="status"></span>`;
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
