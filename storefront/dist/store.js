const id = key => document.getElementById(key);
const find = selector => document.querySelector(selector);
function stored(key, fallback) {
  try { return JSON.parse(localStorage.getItem(key)) ?? fallback; }
  catch { return fallback; }
}
function persist(key, value) {
  try { localStorage.setItem(key, JSON.stringify(value)); }
  catch { /* Selections remain available during this visit. */ }
}
function element(tag, text, className) {
  const node = document.createElement(tag);
  if (text !== undefined) node.textContent = text;
  if (className) node.className = className;
  return node;
}

async function readJSON(url, signal) {
  const response = await fetch(url, {signal, cache:"no-cache"});
  if (!response.ok) throw new Error("Catalog request failed");
  return response.json();
}
async function loadCatalog(country, language, signal, includeUnavailable = false) {
  const source = document.documentElement.dataset.catalog;
  if (source === "catalog.json") {
    const [catalog, regional] = await Promise.all([readJSON(source, signal), readJSON("market_seed.json", signal)]);
    const available = [];
    for (const book of catalog.books) {
      const [title, description, brPrice] = regional[book.id];
      const unavailable = country === "BR" && brPrice === null;
      if (unavailable && !includeUnavailable) continue;
      available.push({...book, ...(language === "pt-BR" && {title, description}),
        stock: unavailable ? null : 12, cents: country === "BR" ? brPrice : book.cents});
    }
    return {books:available, currency:country === "BR" ? "BRL" : "USD"};
  }
  const url = new URL(source, location.href);
  url.search = new URLSearchParams({country, language, pageSize:50});
  const available = [];
  for (let n = 1; ; n++) {
    url.searchParams.set("page", n);
    const result = await readJSON(url, signal);
    available.push(...result.books);
    if (!result.books.length || available.length >= result.total)
      return {books:available, currency:result.currency};
  }
}

let cartToken;
function currentCartToken() {
  cartToken ??= stored("folio-cart-key", null) || crypto.randomUUID();
  persist("folio-cart-key", cartToken);
  return cartToken;
}
async function cartRequest(country, language, change) {
  if (document.documentElement.dataset.catalog !== "catalog.json") {
    const path = change ? "/api/cart/items/" + encodeURIComponent(change.id) : "/api/cart";
    const response = await fetch(path + "?" + new URLSearchParams({country,language}), {
      method: change ? "PUT" : "GET", cache:"no-store",
      headers: {Authorization:"Bearer " + currentCartToken(), "Content-Type":"application/json"},
      body: change ? JSON.stringify({quantity:change.quantity, previousQuantity:change.previous}) : undefined
    });
    if (!response.ok) throw new Error(response.status === 409 ? "conflict" : "cart");
    return response.json();
  }
  const catalog = await loadCatalog(country, language, undefined, true);
  const quantities = stored("folio-preview-cart", {});
  if (change) {
    const book = catalog.books.find(book => book.id === change.id);
    const current = quantities[change.id] ?? 0;
    if (!book || current !== change.previous || change.quantity > 999 ||
        (change.quantity > current && change.quantity > (book.stock ?? 0))) throw new Error("conflict");
    if (change.quantity) quantities[change.id] = change.quantity;
    else delete quantities[change.id];
    persist("folio-preview-cart", quantities);
  }
  const items = catalog.books.filter(book => quantities[book.id]).map(book => {
    const quantity = quantities[book.id];
    return {...book, quantity, lineCents:book.stock >= quantity ? quantity * book.cents : null};
  });
  return {country, currency:catalog.currency, items,
    totalCents:items.reduce((sum,line) => sum + (line.lineCents ?? 0), 0),
    canReview:items.length > 0 && items.every(line => line.lineCents !== null)};
}
