const API_BASE = ""; // Configure aquí la URL del backend cuando esté desplegado.
const state = { jobs: [] };
const $ = (selector) => document.querySelector(selector);

async function loadJobs() {
  const list = $("#job-list");
  try {
    const response = await fetch("data/jobs.json", { headers: { Accept: "application/json" }, cache: "no-store" });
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
    if (job.source_url && /^https:\/\//i.test(job.source_url)) { const link = document.createElement("a"); link.className = "job-link"; link.href = job.source_url; link.target = "_blank"; link.rel = "noopener noreferrer"; link.textContent = "Ver anuncio ↗"; card.append(link); }
    list.append(card);
  }
}

for (const selector of ["#job-search", "#location-filter", "#sector-filter"]) $(selector).addEventListener(selector === "#job-search" ? "input" : "change", renderJobs);

$("#login-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  const status = $("#login-status");
  status.textContent = "El servidor de autenticación aún no está configurado.";
  // No se validan códigos en el navegador ni se guardan credenciales en archivos públicos.
  if (!API_BASE) return;
  const button = $(".login-button"); button.disabled = true;
  try {
    const response = await fetch(API_BASE + "/api/auth/login", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: $("#user-id").value.trim(), accessCode: $("#access-code").value, captchaToken: window.workCaptchaToken || "" })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.message || "No se pudo validar el acceso.");
    status.textContent = "Acceso validado.";
  } catch (error) { status.textContent = error.message || "Error de conexión."; }
  finally { button.disabled = false; }
});

loadJobs();