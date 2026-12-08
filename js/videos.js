// Panel "Videos, ICE y opinión pública" (data/Fuentes_videos_ICE.json): hallazgos clave en tarjetas, lista de
// fuentes agrupada por categoría con etiqueta de tipo_afirmacion, filtros y búsqueda. Mismo estilo (clases fu-*)
// que el panel "Fuentes" (js/fuentes.js). Usa esc() y fechaLarga() de js/ice.js.
// map.js la inicia con initVideos(); onCaso(id) abre un caso emblemático (chips CE-xx) y onOpen() cierra el
// panel "Fuentes" (comparten el mismo lado del mapa). casos.js usa casoHtml(id) para su sección de videos.

function initVideos({ data, onCaso, casoTitle = () => "", onOpen = () => {} }) {
  const panel = d3.select("#videos-panel");
  const btn = d3.select("#btn-videos");
  const fuentes = (data.fuentes || []).filter((f) => f && (f.titulo || f.url));
  const byId = new Map(fuentes.map((f) => [f.id, f]));
  const hallazgos = data.hallazgos_clave || [];
  const categorias = [...new Set([...(data.categorias || []), ...fuentes.map((f) => f.categoria || "Otras")])];

  // Tipos de afirmación: clase de color y explicación corta para la leyenda
  const AFIRM = [
    { v: "Evidencia", cls: "af-ev", desc: "datos, documentos o mediciones" },
    { v: "Opinión experta", cls: "af-op", desc: "interpretación de especialistas" },
    { v: "Dato oficial no verificado", cls: "af-dov", desc: "cifra del gobierno sin confirmación independiente" },
  ];
  const afirmCls = (v) => (AFIRM.find((a) => a.v === v) || { cls: "af-otro" }).cls;
  const afirmTag = (v) => (v ? `<span class="fu-tag af-tag ${afirmCls(v)}">${esc(v)}</span>` : "");

  let query = "";
  const hiddenAfirm = new Set();
  const openGroups = new Set(categorias);

  const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const matches = (f) => (!query || [f.titulo, f.medio, f.autor, f.resumen].some((v) => norm(v).includes(query)))
    && !hiddenAfirm.has(f.tipo_afirmacion);
  // Fecha: "2026-01-13" → "13 ene 2026"; si es solo un año ("2021") se muestra tal cual
  const fullDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || "");
  const fmtFecha = (s) => (fullDate(s) ? fechaLarga(s) : String(s || "").trim());
  // Más reciente primero; fechas de solo año (o vacías) al final del grupo
  const byDate = (a, b) => (fullDate(b.fecha) - fullDate(a.fecha)) || String(b.fecha || "").localeCompare(String(a.fecha || ""));

  const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? u : "");
  const extLink = (url, text, cls = "") => safeUrl(url)
    ? `<a${cls ? ` class="${cls}"` : ""} href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>`
    : esc(text);

  function itemHtml(f, { chips = true } = {}) {
    const meta = [f.medio, f.autor, fmtFecha(f.fecha), f.tipo].filter((v) => v && String(v).trim());
    const tags = [afirmTag(f.tipo_afirmacion)];
    if (f.muro_de_pago === true) {
      tags.push('<span class="fu-tag fu-pay">Requiere suscripción</span>');
      if (safeUrl(f.url_alternativa)) tags.push(extLink(f.url_alternativa, "Leer copia abierta", "fu-alt"));
    }
    if (f.verificado === false) tags.push('<span class="fu-tag fu-unver">Por verificar</span>');
    const nota = f.nota_verificacion || (f.verificado === false ? "Sin nota de verificación" : "");
    if (nota) tags.push(`<span class="fu-info" tabindex="0" role="img" aria-label="Verificación: ${esc(nota)}" title="${esc(nota)}">i</span>`);
    const rel = chips ? (f.casos_relacionados || []).filter(Boolean) : [];
    return `<li class="fu-item" data-id="${esc(f.id)}">
      <div class="fu-title">${extLink(f.url, f.titulo || f.url)}</div>
      ${meta.length ? `<div class="fu-meta">${meta.map(esc).join(" · ")}</div>` : ""}
      <div class="fu-tags">${tags.filter(Boolean).join(" ")}</div>
      ${f.resumen ? `<p class="fu-sum">${esc(f.resumen)}</p>` : ""}
      ${rel.length ? `<div class="fu-chips">${rel.map((id) =>
        `<button type="button" class="fu-chip" data-caso="${esc(id)}" title="${esc(casoTitle(id))}">${esc(id)}</button>`).join("")}</div>` : ""}
    </li>`;
  }

  function hallazgoHtml(h) {
    return `<div class="vi-card ${afirmCls(h.tipo_afirmacion)}">
      <div class="vi-card-title">${esc(h.titulo)}</div>
      <p>${esc(h.texto)}</p>
      ${afirmTag(h.tipo_afirmacion)}
      ${h.advertencia ? `<div class="vi-warn">⚠ ${esc(h.advertencia)}</div>` : ""}
      ${(h.fuentes_ids || []).length ? `<div class="fu-chips">${h.fuentes_ids.map((id) =>
        `<button type="button" class="fu-chip vi-src" data-src="${esc(id)}" title="${esc(byId.get(id)?.titulo || "")}">${esc(id)}</button>`).join("")}</div>` : ""}
    </div>`;
  }

  // ---------- Panel ----------
  function build() {
    panel.html(`<button class="pp-close" aria-label="Cerrar">×</button>
      <div class="pp-tag fu-tag-head">Videos y opinión</div>
      <h3>${esc(data.titulo || "Videos, ICE y opinión pública")}</h3>
      ${data.fecha ? `<div class="fu-fecha">Actualizado: ${esc(fmtFecha(data.fecha))}</div>` : ""}
      ${data.nota ? `<p class="fu-nota">${esc(data.nota)}</p>` : ""}
      ${hallazgos.length ? `<h4 class="vi-h4">Hallazgos clave</h4><div class="vi-cards">${hallazgos.map(hallazgoHtml).join("")}</div>` : ""}
      <h4 class="vi-h4">Fuentes</h4>
      <div class="vi-legend">${AFIRM.map((a) => `<div>${afirmTag(a.v)} <span>${esc(a.desc)}</span></div>`).join("")}</div>
      <input type="search" class="fu-search" placeholder="Buscar por título, medio, autor o resumen" aria-label="Buscar fuentes de videos">
      <div class="fu-cats vi-afirm">${AFIRM.map((a) =>
        `<label><input type="checkbox" value="${esc(a.v)}" checked> ${esc(a.v)}</label>`).join("")}</div>
      <div class="fu-count" aria-live="polite"></div>
      <div class="fu-groups"></div>`);
    panel.select(".pp-close").on("click", close);
    panel.select(".fu-search").on("input", function () { query = norm(this.value.trim()); renderList(); });
    panel.selectAll(".vi-afirm input").on("change", function () {
      this.checked ? hiddenAfirm.delete(this.value) : hiddenAfirm.add(this.value);
      renderList();
    });
    panel.on("click", (e) => {
      const chip = e.target.closest(".fu-chip");
      if (!chip) return;
      if (chip.dataset.caso) onCaso(chip.dataset.caso);
      else if (chip.dataset.src) goToSource(chip.dataset.src);
    });
    renderList();
  }

  function renderList() {
    const shown = fuentes.filter(matches);
    const html = categorias.map((c) => {
      const list = shown.filter((f) => (f.categoria || "Otras") === c).sort(byDate);
      if (!list.length) return "";
      return `<details class="fu-group" data-cat="${esc(c)}"${openGroups.has(c) ? " open" : ""}>
        <summary>${esc(c)} <span class="fu-n">${list.length}</span></summary>
        <ul class="fu-list">${list.map((f) => itemHtml(f)).join("")}</ul>
      </details>`;
    }).join("");
    panel.select(".fu-count").text(shown.length === fuentes.length ? `${shown.length} fuentes` : `${shown.length} de ${fuentes.length} fuentes`);
    panel.select(".fu-groups").html(html || '<p class="fu-empty">Ninguna fuente coincide con la búsqueda.</p>');
    panel.selectAll(".fu-group").on("toggle", function () {
      this.open ? openGroups.add(this.dataset.cat) : openGroups.delete(this.dataset.cat);
    });
  }

  // Chip de un hallazgo: baja hasta la fuente y la resalta unos segundos. Si la ocultan la búsqueda, un filtro
  // o su grupo plegado, primero la vuelve visible
  let flashTimer = null;
  function goToSource(id) {
    const f = byId.get(id);
    if (!f) return;
    if (!matches(f)) {
      query = ""; panel.select(".fu-search").property("value", "");
      hiddenAfirm.delete(f.tipo_afirmacion);
      panel.selectAll(".vi-afirm input").property("checked", function () { return !hiddenAfirm.has(this.value); });
    }
    openGroups.add(f.categoria || "Otras");
    renderList();
    const li = panel.node().querySelector(`.fu-item[data-id="${CSS.escape(id)}"]`);
    if (!li) return;
    li.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
    panel.selectAll(".fu-item.flash").classed("flash", false);
    li.classList.add("flash");
    clearTimeout(flashTimer);
    flashTimer = setTimeout(() => li.classList.remove("flash"), 3000);
  }

  // Sección "Videos y opinión pública" del panel de un caso (vacía si no hay fuentes del caso)
  function casoHtml(casoId) {
    const list = fuentes.filter((f) => (f.casos_relacionados || []).includes(casoId)).sort(byDate);
    if (!list.length) return "";
    return `<div class="caso-fuentes-sec caso-videos-sec">
        <h4>Videos y opinión pública</h4>
        <ul class="fu-list">${list.map((f) => itemHtml(f, { chips: false })).join("")}</ul>
        <a href="#" class="fu-all vi-all">Ver la sección de videos</a>
      </div>`;
  }

  const isOpen = () => !panel.property("hidden");
  function open() {
    onOpen();
    panel.attr("hidden", null).classed("front", true);
    btn.attr("aria-expanded", "true").classed("on", true);
  }
  function close() {
    panel.attr("hidden", true);
    btn.attr("aria-expanded", "false").classed("on", false);
  }

  build();
  btn.attr("aria-controls", "videos-panel").attr("aria-expanded", "false")
    .on("click", () => (isOpen() ? close() : open()));

  return { byId, casoHtml, open, close, isOpen, goToSource };
}
