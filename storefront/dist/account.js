const messages = {
  en: {back:"Browse the bookstore", language:"Language", account:"Your account", banner:"YOUR FOLIO", bannerTitle:"Your reading life, together", bannerNote:"Keep your orders and account details close at hand.", login:"Sign in", signup:"Create account",
    email:"Email address", password:"Password", newPassword:"Password (at least 12 characters)",
    register:"New to Folio? Create an account", existing:"Already registered? Sign in",
    logout:"Sign out", remove:"Delete account", confirm:"Permanently delete your profile and its orders?",
    cart:"Shopping cart", privacy:"Privacy and data", history:"View order history", unavailable:"Google sign-in is unavailable.", failed:"Please try again.",
    invalid:"Check your email and password.", conflict:"This email already has an account. Use the original sign-in method.",
    limited:"Too many attempts. Try again later."},
  "pt-BR": {back:"Voltar à livraria", language:"Idioma", account:"Sua conta", banner:"SUA FOLIO", bannerTitle:"Sua leitura, em um só lugar", bannerNote:"Acesse seus pedidos e os dados da sua conta.", login:"Entrar", signup:"Criar conta",
    email:"E-mail", password:"Senha", newPassword:"Senha (pelo menos 12 caracteres)",
    register:"Primeira vez na Folio? Crie uma conta", existing:"Já tem uma conta? Entre",
    logout:"Sair", remove:"Excluir conta", confirm:"Excluir permanentemente seu perfil e os pedidos associados?",
    cart:"Carrinho de compras", privacy:"Privacidade e dados", history:"Ver histórico de pedidos", unavailable:"O acesso pelo Google está indisponível.", failed:"Tente novamente.",
    invalid:"Confira seu e-mail e sua senha.", conflict:"Este e-mail já tem uma conta. Use a forma de acesso original.",
    limited:"Muitas tentativas. Tente novamente mais tarde."}
};
const el = key => document.getElementById(key);
let prefs = {};
try { prefs = JSON.parse(localStorage.getItem("folio-preferences")) || {}; } catch {}
const selected = new URLSearchParams(location.search).get("lang") || prefs.language;
const lang = selected === "pt-BR" ? selected : "en";
const copy = messages[lang];
let signup = false;
el("lang").value = lang;
document.documentElement.lang = lang;
document.title = "Folio · " + copy.account;
el("lang").setAttribute("aria-label", copy.language);
el("lang").onchange = () => {
  prefs.language = el("lang").value;
  try { localStorage.setItem("folio-preferences", JSON.stringify(prefs)); } catch {}
  location.search = "?lang=" + prefs.language;
};
function draw() {
  el("banner-kicker").textContent = copy.banner;
  el("banner-heading").textContent = copy.bannerTitle;
  el("banner-note").textContent = copy.bannerNote;
  el("heading").textContent = el("profile").hidden ? (signup ? copy.signup : copy.login) : copy.account;
  el("member-privacy").href = "privacy.html#" + (lang === "en" ? "en" : "pt");
  el("email-label").textContent = copy.email;
  el("password-label").textContent = signup ? copy.newPassword : copy.password;
  const password = el("credentials").elements.password;
  password.autocomplete = signup ? "new-password" : "current-password";
  password.minLength = signup ? 12 : 1;
  el("submit").textContent = signup ? copy.signup : copy.login;
  el("switch").textContent = signup ? copy.existing : copy.register;
  for (const [id,key] of [["back","back"],["logout","logout"],["delete","remove"],["history","history"],["member-cart","cart"],["member-privacy","privacy"]])
    el(id).textContent = copy[key];
}
el("switch").onclick = () => { signup = !signup; draw(); el("status").textContent = ""; };
async function send(action, data) {
  try {
    const response = await fetch("/api/account/" + action, {method:"POST",
      headers:{"Content-Type":"application/json"}, body:JSON.stringify(data)});
    if (!response.ok) {
      el("status").textContent = ({400:copy.invalid,401:copy.invalid,409:copy.conflict,429:copy.limited})[response.status] || copy.failed;
      return;
    }
    if (action === "logout" || action === "delete") {
      localStorage.removeItem("folio-cart-key");
      sessionStorage.removeItem("folio-checkout");
    }
    location.reload();
  } catch { el("status").textContent = copy.failed; }
}
el("credentials").onsubmit = event => {
  event.preventDefault();
  send(signup ? "signup" : "login", Object.fromEntries(new FormData(event.target)));
};
el("logout").onclick = () => send("logout", {});
el("delete").onclick = () => { if (window.confirm(copy.confirm)) send("delete", {}); };
async function load() {
  draw();
  const response = await fetch("/api/account", {cache:"no-store"});
  if (!response.ok) throw new Error();
  const account = await response.json();
  el("profile").hidden = !account.email;
  el("access").hidden = !!account.email;
  el("monogram").textContent = Array.from(account.email || "")[0]?.toLocaleUpperCase(lang) || "";
  el("identity").textContent = account.email || "";
  draw();
  if (account.email) return;
  el("google-note").textContent = copy.unavailable;
  if (!account.googleClientId) return;
  const script = document.createElement("script");
  script.src = "https://accounts.google.com/gsi/client?hl=" + lang;
  script.onload = () => {
    google.accounts.id.initialize({client_id:account.googleClientId, nonce:account.nonce,
      callback:result => send("google", {credential:result.credential})});
    google.accounts.id.renderButton(el("google"), {type:"standard", text:"continue_with", locale:lang});
    el("google-note").textContent = "";
  };
  document.head.append(script);
}
load().catch(() => { el("status").textContent = copy.failed; });
