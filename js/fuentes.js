// Panel general "Fuentes" (data/Fuentes_opinion_publica_ICE.json) y formato de fuente compartido con el
// panel de cada caso emblemático (js/casos.js). Usa esc() y fechaLarga() de js/ice.js.
// map.js la inicia con initFuentes(); onCaso(id) abre el caso indicado en un chip (CE-01 …).

function initFuentes({ data, onCaso, casoTitle = () => "", onOpen = () => {} }) {
  const panel = d3.select("#fuentes-panel");
  const btn = d3.select("#btn-fuentes");
  const fuentes = (data.fuentes || []).filter((f) => f && (f.titulo || f.url));
  const byId = new Map(fuentes.map((f) => [f.id, f]));
  // Orden de los grupos: el de `categorias`, y al final cualquier categoría que no esté en la lista
  const categorias = [...new Set([...(data.categorias || []), ...fuentes.map((f) => f.categoria || "Otras")])];

  let query = "";
  const hiddenCats = new Set();
  const openGroups = new Set(categorias); // grupos desplegados (se recuerda al filtrar)

  // Búsqueda sin distinguir mayúsculas ni acentos
  const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const matches = (f) => !query || [f.titulo, f.medio, f.resumen].some((v) => norm(v).includes(query));
  const byDateDesc = (a, b) => (b.fecha || "").localeCompare(a.fecha || ""); // sin fecha al final

  // ---------- Formato de una fuente (también lo usa el panel de cada caso) ----------
  const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? u : "");
  const extLink = (url, text, cls = "") => safeUrl(url)
    ? `<a${cls ? ` class="${cls}"` : ""} href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>`
    : esc(text);

  function itemHtml(f, { chips = true } = {}) {
    const meta = [f.medio, f.autor, f.fecha ? fechaLarga(f.fecha) : "", f.tipo].filter((v) => v && String(v).trim());
    const tags = [];
    if (f.muro_de_pago === true) {
      tags.push('<span class="fu-tag fu-pay">Requiere suscripción</span>');
      if (safeUrl(f.url_alternativa)) tags.push(extLink(f.url_alternativa, "Leer copia abierta", "fu-alt"));
    }
    if (f.verificado === false)
      tags.push(`<span class="fu-tag fu-unver" tabindex="0" title="${esc(f.nota_verificacion || "Sin nota de verificación")}">Por verificar</span>`);
    const rel = chips ? (f.casos_relacionados || []).filter(Boolean) : [];
    return `<li class="fu-item">
      <div class="fu-title">${extLink(f.url, f.titulo || f.url)}</div>
      ${meta.length ? `<div class="fu-meta">${meta.map(esc).join(" · ")}</div>` : ""}
      ${tags.length ? `<div class="fu-tags">${tags.join(" ")}</div>` : ""}
      ${f.resumen ? `<p class="fu-sum">${esc(f.resumen)}</p>` : ""}
      ${rel.length ? `<div class="fu-chips">${rel.map((id) =>
        `<button type="button" class="fu-chip" data-caso="${esc(id)}" title="${esc(casoTitle(id))}">${esc(id)}</button>`).join("")}</div>` : ""}
    </li>`;
  }

  // ---------- Panel general ----------
  function build() {
    panel.html(`<button class="pp-close" aria-label="Cerrar">×</button>
      <div class="pp-tag fu-tag-head">Fuentes</div>
      <h3>${esc(data.titulo || "Fuentes")}</h3>
      ${data.nota ? `<p class="fu-nota">${esc(data.nota)}</p>` : ""}
      <input type="search" class="fu-search" placeholder="Buscar por título, medio o resumen" aria-label="Buscar fuentes">
      <div class="fu-cats">${categorias.map((c) =>
        `<label><input type="checkbox" value="${esc(c)}" checked> ${esc(c)}</label>`).join("")}</div>
      <div class="fu-count" aria-live="polite"></div>
      <div class="fu-groups"></div>`);
    panel.select(".pp-close").on("click", close);
    panel.select(".fu-search").on("input", function () { query = norm(this.value.trim()); renderList(); });
    panel.selectAll(".fu-cats input").on("change", function () {
      this.checked ? hiddenCats.delete(this.value) : hiddenCats.add(this.value);
      renderList();
    });
    // Chips → abrir el caso (delegado: sirve para la lista y se reconstruye al filtrar)
    panel.on("click", (e) => {
      const chip = e.target.closest(".fu-chip");
      if (chip) onCaso(chip.dataset.caso);
    });
    renderList();
  }

  function renderList() {
    const shown = fuentes.filter(matches);
    const html = categorias.filter((c) => !hiddenCats.has(c)).map((c) => {
      const list = shown.filter((f) => (f.categoria || "Otras") === c).sort(byDateDesc);
      if (!list.length) return "";
      return `<details class="fu-group" data-cat="${esc(c)}"${openGroups.has(c) ? " open" : ""}>
        <summary>${esc(c)} <span class="fu-n">${list.length}</span></summary>
        <ul class="fu-list">${list.map((f) => itemHtml(f)).join("")}</ul>
      </details>`;
    }).join("");
    const n = shown.filter((f) => !hiddenCats.has(f.categoria || "Otras")).length;
    panel.select(".fu-count").text(n === fuentes.length ? `${n} fuentes` : `${n} de ${fuentes.length} fuentes`);
    panel.select(".fu-groups").html(html || '<p class="fu-empty">Ninguna fuente coincide con la búsqueda.</p>');
    panel.selectAll(".fu-group").on("toggle", function () {
      this.open ? openGroups.add(this.dataset.cat) : openGroups.delete(this.dataset.cat);
    });
  }

  const isOpen = () => !panel.property("hidden");
  function open() {
    onOpen(); // cierra el panel de videos (mismo lado del mapa)
    panel.attr("hidden", null).classed("front", true); // delante del panel del caso (en móvil se solapan)
    btn.attr("aria-expanded", "true").classed("on", true);
  }
  function close() {
    panel.attr("hidden", true);
    btn.attr("aria-expanded", "false").classed("on", false);
  }

  build();
  btn.attr("aria-controls", "fuentes-panel").attr("aria-expanded", "false")
    .on("click", () => (isOpen() ? close() : open()));

  return { byId, itemHtml, open, close, isOpen };
}
