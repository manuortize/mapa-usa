// Panel "Videos, ICE y opinión pública" (data/Fuentes_videos_ICE.json): hallazgos clave en tarjetas, lista de
// fuentes agrupada por categoría con etiqueta de tipo_afirmacion, filtros y búsqueda. Mismo estilo (clases fu-*)
// que el panel "Fuentes" (js/fuentes.js); formato común en js/fuentes-comun.js (FK).
// map.js la inicia con initVideos(); onCaso(id) abre un caso emblemático (chips CE-xx) y onOpen() cierra los
// otros paneles del mismo lado. casos.js usa casoHtml(id) para su sección de videos.

function initVideos({ data, onCaso, casoTitle = () => "", onOpen = () => {} }) {
  const panel = d3.select("#videos-panel");
  const btn = d3.select("#tab-videos");
  const fuentes = (data.fuentes || []).filter((f) => f && (f.titulo || f.url));
  const byId = new Map(fuentes.map((f) => [f.id, f]));
  const hallazgos = data.hallazgos_clave || [];
  const categorias = [...new Set([...(data.categorias || []), ...fuentes.map((f) => f.categoria || "Otras")])];
  const itemOpts = { casoTitle };

  let query = "";
  const hiddenAfirm = new Set();
  const openGroups = new Set(categorias);
  const matches = (f) => (!query || [f.titulo, f.medio, f.autor, f.resumen].some((v) => FK.norm(v).includes(query)))
    && !hiddenAfirm.has(f.tipo_afirmacion);

  function build() {
    panel.html(`<button class="pp-close" aria-label="Cerrar">×</button>
      <div class="pp-tag fu-tag-head">Videos y opinión</div>
      <h3>${esc(data.titulo || "Videos, ICE y opinión pública")}</h3>
      ${data.fecha ? `<div class="fu-fecha">Actualizado: ${esc(FK.fmtFecha(data.fecha))}</div>` : ""}
      ${data.nota ? `<p class="fu-nota">${esc(data.nota)}</p>` : ""}
      ${hallazgos.length ? `<h4 class="vi-h4">Hallazgos clave</h4><div class="vi-cards">${hallazgos.map((h) => FK.hallazgoHtml(h, byId)).join("")}</div>` : ""}
      <h4 class="vi-h4">Fuentes</h4>
      ${FK.legendHtml()}
      <input type="search" class="fu-search" placeholder="Buscar por título, medio, autor o resumen" aria-label="Buscar fuentes de videos">
      <div class="fu-cats vi-afirm">${FK.AFIRM.map((a) =>
        `<label><input type="checkbox" value="${esc(a.v)}" checked> ${esc(a.v)}</label>`).join("")}</div>
      <div class="fu-count" aria-live="polite"></div>
      <div class="fu-groups"></div>`);
    panel.select(".pp-close").on("click", () => toggle.close());
    panel.select(".fu-search").on("input", function () { query = FK.norm(this.value.trim()); renderList(); });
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
    panel.select(".fu-count").text(shown.length === fuentes.length ? `${shown.length} fuentes` : `${shown.length} de ${fuentes.length} fuentes`);
    panel.select(".fu-groups").html(FK.groupsHtml(shown, categorias, openGroups, itemOpts) || '<p class="fu-empty">Ninguna fuente coincide con la búsqueda.</p>');
    FK.trackGroups(panel, openGroups);
  }

  // Chip de un hallazgo: si la búsqueda, un filtro o su grupo plegado ocultan la fuente, primero la muestra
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
    FK.flashItem(panel.node(), id);
  }

  // Sección "Videos y opinión pública" del panel de un caso (vacía si no hay fuentes del caso)
  function casoHtml(casoId) {
    const list = fuentes.filter((f) => (f.casos_relacionados || []).includes(casoId)).sort(FK.byDate);
    if (!list.length) return "";
    return `<div class="caso-fuentes-sec caso-videos-sec">
        <h4>Videos y opinión pública</h4>
        <ul class="fu-list">${list.map((f) => FK.itemHtml(f, { chips: false })).join("")}</ul>
        <a href="#" class="fu-all vi-all">Ver la sección de videos</a>
      </div>`;
  }

  const toggle = FK.togglePanel(panel, btn, onOpen);
  build();

  return { byId, casoHtml, goToSource, open: toggle.open, close: toggle.close, isOpen: toggle.isOpen };
}
