const pageSize = 4;
const dialog = id("details");

const preferences = stored("folio-preferences", {});
id("language").value = preferences.language === "pt-BR" ? "pt-BR" : "en";
id("country").value = preferences.country === "BR" ? "BR" : "US";
const savedIds = stored("folio-shelf", []);
const saved = new Set(Array.isArray(savedIds) ? savedIds.filter(v => typeof v === "string") : []);
let copy, formatter, books = [], genre = "", shelfOnly = false, page = 1, ready = false;
let request, featured;
const cover = book => "art/" + encodeURIComponent(book.id) + ".webp";
const price = book => formatter.format(book.cents / 100);

function translate(language) {
  copy = languages[language];
  id("account-link").textContent = copy.account;
  id("account-link").href = (document.documentElement.dataset.catalog === "catalog.json" ? "https://folio-bookstore-tnwr.onrender.com/" : "") + "account.html?lang=" + document.getElementById("language").value;
  id("privacy-link").textContent = copy.privacy;
  id("privacy-link").href = "privacy.html#" + (copy === languages.en ? "en" : "pt");
  id("live-store").hidden = document.documentElement.dataset.catalog === "/api/books";
  id("live-store").textContent = language === "en" ? "Shop the live store" : "Comprar na loja";
  document.documentElement.lang = language;
  document.title = "Folio · " + copy.store;
  for (const [key, text] of Object.entries({
    "language-label":copy.language, "country-label":copy.country, "shelf-label":copy.shelf,
    "pick":copy.pick, "feature":copy.explore, "collection-label":copy.collection, "sort-label":copy.sort,
    "cart-link":copy.cart, "prev":copy.previous, "next":copy.next
  })) id(key).textContent = text;
  for (const select of [id("sort"), id("country")])
    for (const option of select.options) option.textContent = copy[option.value];
  find(".skip").textContent = copy.skip;
  find(".brand").setAttribute("aria-label", copy.home);
  find("form button").textContent = copy.search;
  id("search").placeholder = copy.searchHint;
  id("search").setAttribute("aria-label", copy.searchHint);
  find("header nav").setAttribute("aria-label", copy.genres);
  find("footer span").textContent = copy.footer;
  id("close").setAttribute("aria-label", copy.close);
}
function message(text, action, callback) {
  const box = element("div", undefined, "empty");
  box.append(element("p", text));
  const button = element("button", action, "primary");
  button.onclick = callback;
  box.append(button);
  id("books").replaceChildren(box);
}
async function refreshMarket() {
  request?.abort();
  request = new AbortController();
  const {signal} = request;
  const country = id("country").value, language = id("language").value;
  persist("folio-preferences", {country, language});
  ready = false;
  books = [];
  page = 1;
  translate(language);
  find(".hero").hidden = true;
  id("pagination").hidden = true;
  id("genres").replaceChildren();
  id("books").textContent = id("status").textContent = copy.loading;
  id("heading").textContent = copy.browse;
  id("count").textContent = saved.size;
  try {
    const catalog = await loadCatalog(country, language, signal);
    if (signal.aborted) return;
    books = catalog.books;
    formatter = new Intl.NumberFormat(language, {style:"currency", currency:catalog.currency});
    featured = books.find(book => book.id === "horizon") ?? books[0];
    if (featured) {
      id("featured").textContent = featured.title;
      find(".hero p").textContent = featured.description;
      find(".hero-book").src = cover(featured);
      find(".hero").hidden = false;
    }
    const genres = [...new Set(books.map(book => book.genre))];
    if (!genres.includes(genre)) genre = "";
    for (const name of ["", ...genres]) {
      const button = element("button", copy[name || "all"] ?? name);
      button.dataset.genre = name;
      button.onclick = () => { genre = name; shelfOnly = false; firstPage(); };
      id("genres").append(button);
    }
    ready = true;
    render();
    syncDetail();
  } catch (error) {
    if (signal.aborted) return;
    id("status").textContent = copy.error;
    message(copy.error, copy.retry, refreshMarket);
  }
}
function clearFilters() {
  genre = "";
  shelfOnly = false;
  id("search").value = "";
}
function firstPage() { page = 1; render(); }

function render() {
  if (!ready) return;
  const query = id("search").value.trim().toLocaleLowerCase(document.documentElement.lang);
  const matches = books.filter(book => (!genre || book.genre === genre) && (!shelfOnly || saved.has(book.id))
    && (book.title + " " + book.author).toLocaleLowerCase(document.documentElement.lang).includes(query));
  if (id("sort").value === "price") matches.sort((a,b) => a.cents - b.cents);
  if (id("sort").value === "title") matches.sort((a,b) => a.title.localeCompare(b.title, document.documentElement.lang));
  const pages = Math.max(1, Math.ceil(matches.length / pageSize));
  page = Math.min(page, pages);
  id("heading").textContent = shelfOnly ? copy.shelf : query ? copy.results : (copy[genre] ?? (genre || copy.browse));
  id("count").textContent = saved.size;
  id("shelf").setAttribute("aria-pressed", shelfOnly);
  for (const button of id("genres").children)
    button.setAttribute("aria-pressed", button.dataset.genre === genre && !shelfOnly);
  id("pagination").hidden = pages === 1;
  id("prev").disabled = page === 1;
  id("next").disabled = page === pages;
  for (const [control, target] of [["prev", page - 1], ["next", page + 1]]) {
    const button = id(control);
    button.replaceChildren(element("span", control === "prev" ? copy.previous : copy.next, "page-action"));
    if (target < 1 || target > pages) continue;
    const preview = element("span", undefined, "page-covers");
    for (const book of matches.slice((target - 1) * pageSize, (target - 1) * pageSize + 2)) {
      const image = element("img");
      image.alt = "";
      image.src = cover(book);
      preview.append(image);
    }
    if (control === "next") button.append(preview);
    else button.prepend(preview);
  }
  id("page-label").textContent = copy.page(page, pages);
  id("status").textContent = copy.count(matches.length) + (pages > 1 ? " " + copy.page(page,pages) : "");
  id("books").replaceChildren();
  for (const book of matches.slice((page-1)*pageSize, page*pageSize)) {
    const link = element("a", undefined, "book");
    link.href = "#book/" + encodeURIComponent(book.id);
    const img = element("img");
    img.src = cover(book);
    img.alt = "";
    const jacket = element("div", undefined, "jacket");
    jacket.append(img);
    link.append(jacket, element("small",copy[book.genre] ?? book.genre), element("h3",book.title),
      element("span",book.author,"author"), element("strong",price(book),"price"));
    id("books").append(link);
  }
  if (!matches.length) message(shelfOnly ? copy.emptyShelf : copy.empty, copy.reset, () => {
    clearFilters(); firstPage(); id("search").focus();
  });
}

function syncDetail() {
  if (!ready) return;
  if (!location.hash.startsWith("#book/")) {
    if (dialog.open) dialog.close();
    return;
  }
  const book = books.find(book => "#book/" + encodeURIComponent(book.id) === location.hash);
  const body = id("detail-body");
  body.replaceChildren();
  const title = element("h2", book?.title ?? copy.unavailable);
  title.id = "book-title";
  dialog.setAttribute("aria-labelledby", title.id);
  if (book) {
    const img = element("img");
    img.alt = "";
    img.src = cover(book);
    const save = element("button", saved.has(book.id) ? copy.remove : copy.save, "primary");
    const status = element("span", "", "sr");
    status.setAttribute("role","status");
    save.onclick = () => {
      if (saved.has(book.id)) saved.delete(book.id);
      else saved.add(book.id);
      persist("folio-shelf", [...saved]);
      save.textContent = saved.has(book.id) ? copy.remove : copy.save;
      status.textContent = saved.has(book.id) ? copy.saved : copy.removed;
      id("count").textContent = saved.size;
    };
    const add = element("button", copy.addCart, "primary");
    add.id = "add-cart";
    add.setAttribute("aria-disabled", String(book.stock === 0));
    add.onclick = async () => {
      if (add.getAttribute("aria-disabled") === "true") return;
      add.setAttribute("aria-disabled","true");
      try {
        const country = id("country").value, lang = id("language").value;
        const cart = await cartRequest(country, lang);
        const previous = cart.items.find(line => line.id === book.id)?.quantity ?? 0;
        const updated = await cartRequest(country, lang, {id:book.id, previous, quantity:previous + 1});
        status.textContent = copy.added(book.title, updated.items.find(line => line.id === book.id).quantity);
      } catch (error) {
        status.textContent = error.message === "conflict" ? copy.cartConflict : copy.cartError;
      } finally {
        add.setAttribute("aria-disabled", String(book.stock === 0));
      }
    };
    const view = element("a", copy.cart);
    view.href = "cart.html";
    status.className = "detail-status";
    const info = element("div", undefined, "purchase-info");
    info.append(element("small",(copy[book.genre] ?? book.genre) + " · " + copy.ebook), title,
      element("p",copy.by + " " + book.author), element("strong",price(book)));
    const synopsis = element("details", undefined, "synopsis");
    synopsis.append(element("summary",copy.synopsis), element("p",book.description));
    const actions = element("div", undefined, "purchase-actions");
    actions.append(add, view, save);
    body.append(img, info, actions, status, synopsis);
  } else body.append(title);
  if (!dialog.open) dialog.showModal();
}
id("close").onclick = () => dialog.close();
dialog.onclose = () => {
  if (location.hash.startsWith("#book/")) history.replaceState(null,"",location.pathname + location.search);
  if (shelfOnly) { render(); id("shelf").focus(); }
};
window.addEventListener("hashchange", syncDetail);
id("feature").onclick = () => { location.hash = "book/" + encodeURIComponent(featured.id); };
id("shelf").onclick = () => {
  const open = !shelfOnly;
  clearFilters(); shelfOnly = open; firstPage();
  id("collection").scrollIntoView();
};
find("form").onsubmit = event => {
  event.preventDefault();
  firstPage();
  id("collection").scrollIntoView();
};
id("search").oninput = firstPage;
id("sort").onchange = firstPage;
for (const [key, delta] of [["next",1],["prev",-1]]) {
  id(key).onclick = () => {
    page += delta;
    render();
    find(".book")?.focus();
  };
}
id("country").onchange = id("language").onchange = refreshMarket;
refreshMarket();

// Only sample scroll while the editor's pick is visible and motion is enabled.
const hero = find(".hero");
const motionPreference = matchMedia("(prefers-reduced-motion: reduce)");
let heroVisible = false;
let motionFrame = 0;
function paintBook() {
  motionFrame = 0;
  const travel = Math.min(1, Math.max(0, window.scrollY / (hero.offsetTop + hero.offsetHeight || 1)));
  hero.style.setProperty("--travel", travel.toFixed(3));
}
function queueBookFrame() {
  if (!motionFrame) motionFrame = requestAnimationFrame(paintBook);
}
function syncBookMotion() {
  window.removeEventListener("scroll", queueBookFrame);
  window.removeEventListener("resize", queueBookFrame);
  cancelAnimationFrame(motionFrame);
  motionFrame = 0;
  if (heroVisible && !motionPreference.matches) {
    queueBookFrame();
    window.addEventListener("scroll", queueBookFrame, {passive:true});
    window.addEventListener("resize", queueBookFrame);
  } else if (motionPreference.matches) {
    hero.style.removeProperty("--travel");
  }
}
if ("IntersectionObserver" in window) {
  new IntersectionObserver(([entry]) => {
    heroVisible = entry.isIntersecting;
    syncBookMotion();
  }).observe(hero);
  motionPreference.addEventListener("change", syncBookMotion);
}
