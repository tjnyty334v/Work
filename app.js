const state = { jobs: [], humanToken: null, verifying: false, authenticated: false };
const $ = (selector) => document.querySelector(selector);

async function loadJobs() {
  const list = $("#job-list");
  try {
    const response = await fetch("/api/jobs", { headers: { Accept: "application/json" }, cache: "no-store", credentials: "same-origin" });
    if (response.status === 401) { showPrivateArea(false); return; }
    if (!response.ok) throw new Error("No se pudo cargar el catálogo.");
    const data = await response.json();
    state.jobs = Array.isArray(data.jobs) ? data.jobs : [];
    $("#job-count").textContent = String(state.jobs.length).padStart(2, "0");
    populateFilters();
    renderJobs();
  } catch {
    $("#job-count").textContent = "—";
    $("#results-label").textContent = "No se pudo cargar el catálogo";
    list.innerHTML = '<div class="empty-state"><h3>Listado temporalmente no disponible</h3><p>Inténtalo de nuevo más tarde.</p></div>';
  }
}

function populateFilters() {
  const locations = [...new Set(state.jobs.map(j => j.location).filter(Boolean))].sort();
  const sectors = [...new Set(state.jobs.map(j => j.sector).filter(Boolean))].sort();
  addOptions($("#location-filter"), locations);
  addOptions($("#sector-filter"), sectors);
}
function addOptions(select, values) {
  for (const value of values) {
    const option = document.createElement("option");
    option.value = value; option.textContent = value; select.append(option);
  }
}
function renderJobs() {
  const query = $("#job-search").value.trim().toLocaleLowerCase();
  const location = $("#location-filter").value;
  const sector = $("#sector-filter").value;
  const filtered = state.jobs.filter(job => {
    const haystack = [job.title, job.company, job.description, job.location, job.sector].filter(Boolean).join(" ").toLocaleLowerCase();
    return (!query || haystack.includes(query)) && (!location || job.location === location) && (!sector || job.sector === sector);
  });
  $("#results-label").textContent = filtered.length + (filtered.length === 1 ? " oportunidad" : " oportunidades");
  const list = $("#job-list");
  list.replaceChildren();
  if (!filtered.length) {
    const empty = document.createElement("div"); empty.className = "empty-state";
    const heading = document.createElement("h3"); heading.textContent = state.jobs.length ? "No hay resultados para esta búsqueda" : "Próximamente nuevas oportunidades";
    const message = document.createElement("p"); message.textContent = state.jobs.length ? "Prueba con otros términos o filtros." : "El catálogo se publicará cuando las ofertas hayan sido recopiladas y verificadas. No mostramos anuncios inventados.";
    empty.append(heading, message); list.append(empty); return;
  }
  for (const job of filtered) {
    const card = document.createElement("article"); card.className = "job-card";
    const info = document.createElement("div");
    const title = document.createElement("h3"); title.textContent = job.title || "Puesto sin especificar";
    const detail = document.createElement("p"); detail.textContent = [job.company, job.location, job.salary].filter(Boolean).join(" · ");
    const tags = document.createElement("div"); tags.className = "job-tags";
    for (const value of [job.sector, job.modality, job.schedule].filter(Boolean)) { const tag = document.createElement("span"); tag.textContent = value; tags.append(tag); }
    info.append(title, detail, tags); card.append(info);
    const actions = document.createElement("div"); actions.className = "job-actions";
    const phone = String(job.phone || job.contact_phone || job.phone_number || job.telephone || "").trim();
    const digits = phone.replace(/\\D/g, "");
    const validPhone = /^\\+?[0-9][0-9\\s().-]*$/.test(phone) && digits.length >= 7 && digits.length <= 15;
    const sms = document.createElement("a");
    sms.className = "button button-primary sms-button";
    sms.textContent = validPhone ? "Contactar por SMS" : "SMS no disponible";
    if (validPhone) {
      const number = phone.replace(/[^+0-9]/g, "");
      const body = "Hola, estoy interesado/a en la oferta de trabajo: " + (job.title || "la oferta publicada en Work") + ". ¿Podría facilitarme más información?";
      sms.href = "sms:" + number + "?body=" + encodeURIComponent(body);
    } else {
      sms.href = "#"; sms.setAttribute("aria-disabled", "true"); sms.classList.add("is-disabled");
      sms.addEventListener("click", event => event.preventDefault());
      sms.title = "Este anuncio no contiene un número de teléfono válido.";
    }
    actions.append(sms);
    if (job.source_url && job.source_url.startsWith("https://")) { const link = document.createElement("a"); link.className = "job-link"; link.href = job.source_url; link.target = "_blank"; link.rel = "noopener noreferrer"; link.textContent = "Ver anuncio ↗"; actions.append(link); }
    card.append(actions); list.append(card);
  }
}

for (const selector of ["#job-search", "#location-filter", "#sector-filter"]) {
  $(selector).addEventListener(selector === "#job-search" ? "input" : "change", renderJobs);
}

const holdButton = $("#human-hold");
const holdTitle = $("#human-title");
const holdHelp = $("#human-help");
const loginButton = $(".login-button");
const loginStatus = $("#login-status");
let holdStartedAt = 0;
let challengePromise = null;
let holdPointerActive = false;

function setHumanState(title, help, verified = false) {
  holdTitle.textContent = title;
  holdHelp.textContent = help;
  holdButton.classList.toggle("is-verified", verified);
  loginButton.disabled = !verified;
}

async function sha256Hex(value) {
  const bytes = new TextEncoder().encode(value);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map(byte => byte.toString(16).padStart(2, "0")).join("");
}

async function solveProofOfWork(nonce, difficulty) {
  const prefix = "0".repeat(difficulty);
  for (let counter = 0; counter < Number.MAX_SAFE_INTEGER; counter++) {
    if ((counter & 2047) === 0) await new Promise(resolve => setTimeout(resolve, 0));
    if ((await sha256Hex(nonce + ":" + counter)).startsWith(prefix)) return counter;
  }
  throw new Error("No se pudo completar el desafío.");
}

function startHold() {
  if (state.verifying || state.humanToken) return;
  holdPointerActive = true;
  holdStartedAt = performance.now();
  setHumanState("Suelta después de mantener", "Mantén la pulsación continua para iniciar la comprobación.");
  challengePromise = fetch("/api/human/challenge", { cache: "no-store" }).then(async response => {
    if (!response.ok) throw new Error("No se pudo iniciar el desafío.");
    return response.json();
  });
}
async function finishHold() {
  if (!holdPointerActive || state.verifying || state.humanToken) return;
  holdPointerActive = false;
  const holdMs = Math.round(performance.now() - holdStartedAt);
  if (holdMs < 900) {
    setHumanState("Mantén pulsado para verificar", "La pulsación fue demasiado corta. Inténtalo otra vez.");
    return;
  }
  state.verifying = true;
  holdButton.disabled = true;
  setHumanState("Comprobando…", "Resolviendo un desafío criptográfico local.");
  try {
    const challenge = await challengePromise;
    const counter = await solveProofOfWork(challenge.nonce, challenge.difficulty);
    const response = await fetch("/api/human/verify", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      cache: "no-store",
      body: JSON.stringify({
        challengeId: challenge.challengeId,
        counter,
        holdMs,
        website: $("#website").value
      })
    });
    const result = await response.json();
    if (!response.ok || !result.verified || !result.token) throw new Error(result.message || "Verificación rechazada.");
    state.humanToken = result.token;
    setHumanState("Verificación completada", "Tu comprobación fue aceptada por el servidor de Work.", true);
    loginStatus.textContent = "Verificación correcta. Ya puedes enviar la solicitud de acceso.";
  } catch (error) {
    state.humanToken = null;
    setHumanState("No se pudo verificar", error.message || "Inténtalo de nuevo.");
    loginStatus.textContent = "La verificación no se completó. Vuelve a intentarlo.";
  } finally {
    state.verifying = false;
    holdButton.disabled = Boolean(state.humanToken);
    challengePromise = null;
  }
}

holdButton.addEventListener("pointerdown", event => {
  if (event.button !== 0) return;
  event.preventDefault();
  if (holdButton.setPointerCapture) holdButton.setPointerCapture(event.pointerId);
  startHold();
});
holdButton.addEventListener("pointerup", finishHold);
holdButton.addEventListener("pointercancel", () => {
  holdPointerActive = false;
  challengePromise = null;
  setHumanState("Mantén pulsado para verificar", "La pulsación se canceló. Inténtalo de nuevo.");
});
holdButton.addEventListener("keydown", event => {
  if ((event.key === " " || event.key === "Enter") && !event.repeat) {
    event.preventDefault();
    startHold();
  }
});
holdButton.addEventListener("keyup", event => {
  if (event.key === " " || event.key === "Enter") {
    event.preventDefault();
    finishHold();
  }
});
holdButton.addEventListener("contextmenu", event => event.preventDefault());

$("#login-form").addEventListener("submit", async event => {
  event.preventDefault();
  if (!state.humanToken) {
    loginStatus.textContent = "Completa primero la verificación humana.";
    return;
  }
  loginButton.disabled = true;
  loginStatus.textContent = "Enviando solicitud segura…";
  try {
    const response = await fetch("/api/auth/login", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      cache: "no-store",
      body: JSON.stringify({
        userId: $("#user-id").value.trim(),
        accessCode: $("#access-code").value,
        humanToken: state.humanToken
      })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || "No se pudo validar el acceso.");
    state.authenticated = true;
    state.humanToken = null;
    loginStatus.textContent = "Acceso validado. Bienvenido/a a Work.";
    $("#login-form").reset();
    setHumanState("Mantén pulsado para verificar", "Tu sesión está protegida por el servidor.");
    showPrivateArea(true);
    await loadJobs();
  } catch (error) {
    state.humanToken = null;
    setHumanState("Mantén pulsado para verificar", "La verificación se consume al intentar acceder. Vuelve a verificar antes de intentarlo otra vez.");
    loginStatus.textContent = error.message || "Error de conexión.";
    loginButton.disabled = true;
  }
});

function showPrivateArea(visible) {
  state.authenticated = visible;
  $("#empleos").hidden = !visible;
  $("#acceso").hidden = visible;
  if (visible) $("#empleos").scrollIntoView({ behavior: "smooth", block: "start" });
}
$("#logout-button").addEventListener("click", async () => {
  try { await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }); } catch {}
  state.jobs = []; $("#job-list").replaceChildren(); $("#job-count").textContent = "—";
  showPrivateArea(false);
});
setHumanState("Mantén pulsado para verificar", "Mantén presionado durante un momento. No se utiliza ningún CAPTCHA externo.");
(async () => {
  try {
    const response = await fetch("/api/session", { cache: "no-store", credentials: "same-origin" });
    const session = await response.json();
    if (response.ok && session.authenticated) { showPrivateArea(true); await loadJobs(); return; }
  } catch {}
  showPrivateArea(false);
})();
