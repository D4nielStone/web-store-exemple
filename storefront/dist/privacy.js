const keys = ["folio-preferences","folio-shelf","folio-preview-cart"];
const result = document.getElementById("result");
async function manage(erase) {
  if (erase && !window.confirm("Permanently delete this cart and its receipts? / Excluir este carrinho e seus comprovantes definitivamente?")) return;
  const controls = document.querySelectorAll("button");
  controls.forEach(button => {button.disabled = true;});
  try {
    const token = JSON.parse(localStorage.getItem("folio-cart-key") || "null");
    const records = {};
    if (document.documentElement.dataset.mode === "api" && token) {
      const response = await fetch("/api/cart/data", {method:erase ? "DELETE" : "GET",
        headers:{Authorization:"Bearer " + token}, cache:"no-store"});
      if (!response.ok) throw new Error("Data request failed");
      if (!erase) records.server = await response.json();
    }
    if (erase) {
      for (const key of [...keys,"folio-cart-key"]) localStorage.removeItem(key);
      sessionStorage.removeItem("folio-checkout");
      result.textContent = "Demo records deleted. / Registros de demonstração excluídos.";
    } else {
      for (const key of keys) records[key] = JSON.parse(localStorage.getItem(key) || "null");
      const url = URL.createObjectURL(new Blob([JSON.stringify(records,null,2)],{type:"application/json"}));
      const a = document.createElement("a"); a.href = url; a.download = "folio-data.json"; a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      result.textContent = "Download ready. / Download pronto.";
    }
  } catch {
    result.textContent = "Request failed. Try again. / Falha na solicitação. Tente novamente.";
  } finally {controls.forEach(button => {button.disabled = false;});}
}
document.getElementById("download").onclick = () => manage(false);
document.getElementById("erase").onclick = () => manage(true);

if (document.documentElement.dataset.mode === "api") {
  document.getElementById("private-forms").hidden = false;
  document.getElementById("preview-note").hidden = true;
}
document.getElementById("rights-form").onsubmit = async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const result = document.getElementById("reference");
  form.querySelector("button").disabled = true;
  try {
    const response = await fetch("/api/privacy/requests", {method:"POST",
      headers:{"Content-Type":"application/json"}, body:JSON.stringify(Object.fromEntries(new FormData(form)))});
    if (!response.ok) throw new Error();
    const {reference} = await response.json();
    result.textContent = "Save this private reference / Guarde a referência privada: " + reference;
    document.querySelector('[name="reference"]').value = reference;
    form.reset();
  } catch { result.textContent = "Submission unconfirmed. / Envio não confirmado."; }
  finally {form.querySelector("button").disabled = false;}
};
document.getElementById("reply-form").onsubmit = async event => {
  event.preventDefault();
  const token = new FormData(event.currentTarget).get("reference").trim();
  const output = document.getElementById("reply");
  try {
    const response = await fetch("/api/privacy/requests/reply",{headers:{Authorization:"Bearer "+token},cache:"no-store"});
    if (!response.ok) throw new Error();
    output.textContent = (await response.json()).reply || "Awaiting reply. / Aguardando resposta.";
  } catch {output.textContent = "Check the reference and try again. / Confira a referência e tente novamente.";}
};
