const prefs = stored("folio-preferences", {});
id("country").value = prefs.country === "BR" ? "BR" : "US";
id("language").value = prefs.language === "pt-BR" ? "pt-BR" : "en";
let cart, copy, formatter, generation = 0, writing = false;
const money = cents => formatter.format(cents / 100);

function localize() {
  const lang = id("language").value;
  copy = languages[lang];
  document.documentElement.lang = lang;
  document.title = "Folio · " + copy.cartTitle;
  for (const [key,text] of Object.entries({"cart-title":copy.cartTitle, "language-label":copy.language,
    "country-label":copy.country, "back":copy.browse, "summary-title":copy.summary,
    "total-label":copy.subtotal, "retry":copy.retry})) id(key).textContent = text;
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
      line.stock < line.quantity ? copy.insufficient(line.stock) : "";
  }
  for (const node of remaining.values()) node.remove();
  if (!cart.items.length) list.append(element("p",copy.emptyCart));
  id("summary").hidden = !cart.items.length;
  id("total").textContent = money(cart.totalCents);
  id("review").disabled = !cart.canReview;
  id("review").textContent = copy.review;
  id("review-note").textContent = cart.canReview ? copy.reviewNote : copy.adjust;
}
async function load(marketChanged = false) {
  const version = ++generation;
  const country = id("country").value, language = id("language").value;
  persist("folio-preferences",{country,language});
  localize();
  cart = null;
  id("summary").hidden = id("retry").hidden = true;
  id("cart-lines").replaceChildren();
  id("cart-status").textContent = copy.loading;
  try {
    const result = await cartRequest(country,language);
    if (version !== generation) return;
    display(result);
    id("cart-status").textContent = marketChanged && result.items.length ? copy.marketNote : "";
  } catch {
    if (version !== generation) return;
    id("cart-status").textContent = copy.cartError;
    id("retry").hidden = false;
  }
}
function busy(value) {
  writing = value;
  id("country").disabled = id("language").disabled = value;
}
id("cart-lines").onclick = async event => {
  const control = event.target.closest("button[data-action]");
  if (!control || writing || control.getAttribute("aria-disabled") === "true") return;
  const bookId = control.closest("article").dataset.book;
  const index = cart.items.findIndex(line => line.id === bookId);
  const line = cart.items[index];
  const action = control.dataset.action;
  const quantity = action === "remove" ? 0 : line.quantity + (action === "more" ? 1 : -1);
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
  if (writing || !cart?.canReview) return;
  busy(true);
  try {
    const result = await cartRequest(cart.country,id("language").value);
    const unchanged = JSON.stringify(result.items) === JSON.stringify(cart.items);
    display(result);
    id("cart-status").textContent = unchanged && result.canReview ? copy.confirmed : copy.cartConflict;
    if (unchanged && result.canReview) {
      id("review").textContent = copy.reviewed;
      id("review-note").textContent = copy.confirmed;
    }
  } catch {
    id("cart-status").textContent = copy.cartError;
    id("retry").hidden = false;
  } finally { busy(false); }
};
id("language").onchange = () => load();
id("country").onchange = () => load(true);
id("retry").onclick = () => load();
load();
