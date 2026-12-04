const prefs = stored("folio-preferences", {});
id("country").value = prefs.country === "BR" ? "BR" : "US";
id("language").value = prefs.language === "pt-BR" ? "pt-BR" : "en";
let cart, copy, formatter, generation = 0, writing = false;
let pending = null;
try { pending = JSON.parse(sessionStorage.getItem("folio-checkout")); } catch { /* Session-only recovery. */ }
const fullStore = document.documentElement.dataset.catalog !== "catalog.json";
const money = cents => formatter.format(cents / 100);

const wallets = {
  "mercado-pago": {name:"Mercado Pago", url:"https://www.mercadopago.com.br/"},
  paypal: {name:"PayPal", url:"https://www.paypal.com/"}
};
function selectedWallet() {
  return document.querySelector('input[name="wallet"]:checked').value;
}
function updateWallet() {
  const mercadoPago = id("country").value === "BR";
  id("wallet-mp").hidden = !mercadoPago;
  if (!mercadoPago && selectedWallet() === "mercado-pago")
    document.querySelector('input[name="wallet"][value="paypal"]').checked = true;
  const provider = wallets[selectedWallet()];
  id("provider-info").href = provider.url;
  id("provider-info").textContent = copy.providerInfo(provider.name);
}
id("wallet-options").onchange = updateWallet;

function localize() {
  const lang = id("language").value;
  copy = languages[lang];
  id("account-link").textContent = copy.account;
  id("account-link").href = (document.documentElement.dataset.catalog === "catalog.json" ? "https://folio-bookstore-tnwr.onrender.com/" : "") + "account.html?lang=" + document.getElementById("language").value;
  id("privacy-link").textContent = copy.privacy;
  id("privacy-link").href = "privacy.html#" + (copy === languages.en ? "en" : "pt");
  document.documentElement.lang = lang;
  id("wallet-label").textContent = copy.wallet;
  id("simulation-note").textContent = copy.simulation;
  updateWallet();
  document.title = "Folio · " + copy.cartTitle;
  for (const [key,text] of Object.entries({"cart-title":copy.cartTitle, "language-label":copy.language,
    "country-label":copy.country, "back":copy.browse, "summary-title":copy.summary,
    "orders-link":copy.orders, "cart-return":copy.cartTitle, "history-title":copy.orders,
    "history-prev":copy.previous, "history-next":copy.next, "place-order":copy.place, "total-label":copy.subtotal, "retry":copy.retry})) id(key).textContent = text;
  for (const option of id("country").options) option.textContent = copy[option.value];
}
function button(action,text,title) {
  const control = element("button",text);
  control.type = "button";
  control.dataset.action = action;
  control.setAttribute("aria-label", title);
  return control;
}
function createLine(line) {
  const row = element("article", undefined, "cart-line");
  row.dataset.book = line.id;
  const img = element("img");
  img.alt = "";
  img.src = "art/" + encodeURIComponent(line.id) + ".webp";
  const info = element("div", undefined, "cart-info");
  info.append(element("h2",line.title), element("span",line.author,"author"), element("p","","unit-price"));
  const controls = element("div", undefined, "cart-controls");
  controls.append(button("less","−",copy.less + ": " + line.title), element("span","","quantity"),
    button("more","+",copy.more + ": " + line.title), button("remove",copy.removeLine,copy.removeLine + ": " + line.title));
  info.append(controls,element("p","","cart-issue"));
  row.append(img,info,element("strong","","line-total"));
  return row;
}
function display(quote) {
  id("checkout").hidden = true;
  cart = quote;
  id("retry").hidden = true;
  formatter = new Intl.NumberFormat(id("language").value, {style:"currency",currency:cart.currency});
  const list = id("cart-lines");
  const remaining = new Map([...list.children].map(node => [node.dataset.book,node]));
  for (const line of cart.items) {
    let row = remaining.get(line.id);
    if (!row) { row = createLine(line); list.append(row); }
    remaining.delete(line.id);
    row.querySelector("h2").textContent = line.title;
    row.querySelector(".author").textContent = line.author;
    row.querySelector(".unit-price").textContent = line.cents === null ? "" : money(line.cents) + " " + copy.each;
    row.querySelector(".quantity").textContent = String(line.quantity);
    row.querySelector(".quantity").setAttribute("aria-label",copy.quantity + ": " + line.quantity);
    row.querySelector('[data-action="less"]').setAttribute("aria-disabled", line.quantity === 1);
    row.querySelector('[data-action="more"]').setAttribute("aria-disabled", line.quantity >= Math.min(line.stock ?? 0,999));
    row.querySelector(".line-total").textContent = line.lineCents === null ? "—" : money(line.lineCents);
    row.querySelector(".cart-issue").textContent = line.stock === null ? copy.unavailable :
      line.stock === 0 ? copy.soldOut : line.stock < line.quantity ? copy.insufficient(line.stock) : "";
  }
  for (const node of remaining.values()) node.remove();
  if (!cart.items.length) list.append(element("p",copy.emptyCart));
  id("summary").hidden = !cart.items.length;
  id("total").textContent = money(cart.totalCents);
  id("review").disabled = !cart.canReview;
  id("review").textContent = copy.review;
  id("review-note").textContent = cart.canReview ? copy.reviewNote : copy.adjust;
}
function showReceipt(order) {
  const language = id("language").value;
  const currency = new Intl.NumberFormat(language, {style:"currency", currency:order.currency});
  id("receipt-title").textContent = copy.receipt;
  id("order-id").textContent = copy.orderId + " " + order.id;
  id("purchase-market").textContent = copy.purchaseMarket + " · " +
    new Intl.DisplayNames([language], {type:"region"}).of(order.country) + " · " + order.currency;
  id("purchased").replaceChildren(...order.items.map(line => element("li",
    line.title + " · " + line.quantity + " × " + currency.format(line.unitCents / 100))));
  const provider = wallets[order.demoWallet];
  id("receipt-wallet").hidden = !provider;
  id("receipt-wallet").textContent = provider ? copy.wallet + " · " + provider.name : "";
  id("paid").textContent = copy.paid + " · " + currency.format(order.totalCents / 100);
  cart = null;
  id("receipt").hidden = id("cart-return").hidden = id("orders-link").hidden = false;
  id("summary").hidden = true;
  id("cart-lines").replaceChildren();
  id("cart-status").textContent = copy.receipt;
}
function showHistory(result, page) {
  const language = id("language").value;
  const date = new Intl.DateTimeFormat(language, {dateStyle:"medium",timeStyle:"short"});
  id("history-list").replaceChildren(...result.orders.map(order => {
    const row = element("li");
    const link = element("a", date.format(new Date(order.createdAt)) + " · " + order.currency +
      " · " + copy.orderId + " " + order.id);
    link.href = "#receipt/" + order.id;
    row.append(link);
    return row;
  }));
  id("history-empty").textContent = result.orders.length ? "" : copy.noOrders;
  id("history-prev").hidden = page <= 1;
  id("history-prev").href = "#orders/" + (page-1);
  id("history-next").hidden = !result.hasMore;
  id("history-next").href = "#orders/" + (page+1);
  id("history").hidden = false;
  id("cart-status").textContent = "";
}
async function load(marketChanged = false, focusHeading = false) {
  const version = ++generation;
  const country = id("country").value, language = id("language").value;
  persist("folio-preferences",{country,language});
  localize();
  const historyRoute = fullStore && location.hash.match(/^#orders(?:\/([1-9]\d*))?$/);
  const receiptRoute = fullStore && location.hash.startsWith("#receipt/");
  id("history").hidden = true;
  id("orders-link").hidden = !fullStore || !!historyRoute || !!pending;
  id("cart-return").hidden = !(historyRoute || receiptRoute);
  cart = null;
  id("checkout").hidden = id("receipt").hidden = true;
  id("summary").hidden = id("retry").hidden = true;
  id("cart-lines").replaceChildren();
  id("cart-status").textContent = copy.loading;
  if (pending && fullStore) {
    showPending();
    return;
  }
  try {
    if (receiptRoute) {
      const order = await readJSON("/api/orders/" + encodeURIComponent(location.hash.slice(9)));
      if (version !== generation) return;
      showReceipt(order);
      if (focusHeading) id("receipt-title").focus();
      return;
    }
    if (historyRoute) {
      const page = Number(historyRoute[1] || 1);
      const response = await fetch("/api/cart/orders?page=" + page, {
        headers:{Authorization:"Bearer " + currentCartToken()}, cache:"no-store"
      });
      if (!response.ok) throw new Error("History unavailable");
      const result = await response.json();
      if (version !== generation) return;
      showHistory(result, page);
      if (focusHeading) id("history-title").focus();
      return;
    }
    const result = await cartRequest(country,language);
    if (version !== generation) return;
    display(result);
    id("cart-status").textContent = marketChanged && result.items.length ? copy.marketNote : "";
  } catch {
    if (version !== generation) return;
    id("cart-status").textContent = receiptRoute ? copy.receiptError : historyRoute ? copy.historyError : copy.cartError;
    id("retry").hidden = false;
  }
}
function busy(value) {
  writing = value;
  id("wallet-options").disabled = value;
  id("orders-link").inert = value;
  id("country").disabled = id("language").disabled = value;
}
id("cart-lines").onclick = async event => {
  const control = event.target.closest("button[data-action]");
  if (!control || pending || writing || control.getAttribute("aria-disabled") === "true") return;
  const bookId = control.closest("article").dataset.book;
  const index = cart.items.findIndex(line => line.id === bookId);
  const line = cart.items[index];
  const action = control.dataset.action;
  const quantity = action === "remove" ? 0 : line.quantity + (action === "more" ? 1 : -1);
  id("checkout").hidden = true;
  busy(true);
  try {
    const result = await cartRequest(cart.country,id("language").value,{id:bookId,previous:line.quantity,quantity});
    const restoreFocus = document.activeElement === control;
    display(result);
    if (!quantity && restoreFocus) {
      const next = id("cart-lines").querySelectorAll('[data-action="remove"]');
      (next[Math.min(index,next.length-1)] ?? id("back")).focus();
    }
    id("cart-status").textContent = quantity ? copy.changed(line.title,quantity,money(result.totalCents))
      : copy.deleted(line.title,money(result.totalCents));
  } catch (error) {
    id("cart-status").textContent = error.message === "conflict" ? copy.cartConflict : copy.cartError;
    id("review").disabled = true;
    id("retry").hidden = false;
  } finally { busy(false); }
};
id("review").onclick = async () => {
  if (pending || writing || !cart?.canReview) return;
  id("checkout").hidden = true;
  busy(true);
  try {
    const result = await cartRequest(cart.country,id("language").value);
    const unchanged = JSON.stringify(result.items) === JSON.stringify(cart.items);
    display(result);
    id("cart-status").textContent = unchanged && result.canReview ? copy.confirmed : copy.cartConflict;
    if (unchanged && result.canReview) {
      id("review").textContent = copy.reviewed;
      id("review-note").textContent = fullStore ? copy.confirmed : copy.previewCheckout;
      id("checkout-account").textContent = result.account ? copy.signedIn + " " + result.account.email : copy.guest;
      id("checkout").hidden = !fullStore;
      id("place-order").textContent = copy.payDemo(money(result.totalCents));
      if (fullStore) document.querySelector('input[name="wallet"]:checked').focus();
    }
  } catch {
    id("cart-status").textContent = copy.cartError;
    id("retry").hidden = false;
  } finally { busy(false); }
};
id("language").onchange = () => load();
id("country").onchange = () => load(true);
function rememberAttempt(value) {
  pending = value;
  try {
    if (value) sessionStorage.setItem("folio-checkout", JSON.stringify(value));
    else sessionStorage.removeItem("folio-checkout");
  } catch { /* The current page still retains its checkout key. */ }
}
function showPending() {
  id("cart-status").textContent = copy.uncertain;
  id("summary").hidden = true;
  id("cart-lines").replaceChildren();
  id("retry").hidden = false;
  id("country").disabled = id("language").disabled = true;
  id("retry").focus();
}
async function submitOrder() {
  if (writing || !fullStore || (!pending && (id("checkout").hidden || !cart?.canReview))) return;
  if (!pending) {
    const payload = {demoWallet:selectedWallet(), country:cart.country, currency:cart.currency, language:id("language").value,
      items:cart.items.map(line => ({
        bookId:line.id, quantity:line.quantity, expectedUnitCents:line.cents
      }))};
    rememberAttempt({key:crypto.randomUUID(), token:cartToken, account:cart.account?.id || "guest", payload});
  }
  busy(true);
  id("retry").hidden = true;
  id("place-order").disabled = true;
  id("cart-status").textContent = copy.placing;
  try {
    const response = await fetch("/api/orders", {method:"POST", headers:{
      "Content-Type":"application/json", Authorization:"Bearer " + pending.token, "Idempotency-Key":pending.key,
      ...(pending.account && {"Folio-Checkout-Account":pending.account})
    }, body:JSON.stringify(pending.payload)});
    if (response.status === 409 || response.status === 400 || response.status === 401) {
      rememberAttempt(null);
      await load();
      id("cart-status").textContent = copy.checkoutConflict;
      const adjust = id("cart-lines").querySelector("[data-action=remove]");
      (adjust ?? id("back")).focus();
      return;
    }
    if (!response.ok) throw new Error("Checkout incomplete");
    const order = await response.json();
    rememberAttempt(null);
    history.pushState(null, "", "#receipt/" + order.id);
    showReceipt(order);
    id("receipt-title").focus();
  } catch {
    showPending();
  } finally {
    busy(false);
    if (pending) id("country").disabled = id("language").disabled = true;
    id("place-order").disabled = false;
  }
}
window.addEventListener("hashchange", () => load(false, true));
id("place-order").onclick = submitOrder;
id("retry").onclick = () => pending ? submitOrder() : load();
load();
