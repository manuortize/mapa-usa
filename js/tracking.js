// Sección "Tracking ICE" (data/Tracking_ICE.json): directorio de sitios externos que rastrean a ICE (trackers,
// tableros y bases de datos). No es una capa de puntos: pane "tracking" (#tr-panel) dentro del menú.
// - Cabecera (título, subtítulo, nota, fecha), aviso de datos oficiales y selector Tarjetas · Tabla.
// - Tarjetas agrupadas por categoría (orden de `categorias`); las no recomendadas van al final de su grupo.
// - Tabla ordenable; clic en una fila → tarjeta sola en el panel con «← Volver a la tabla».
// - Filtros comunes: categoría (botones), confiabilidad (casillas) y búsqueda (nombre, responsable, qué rastrea).
// - Chips de `capas_relacionadas` encienden esa capa (menu.setOn, que map.js entrega con setMenu()).
// - TrackingICE.sectionHtml(capa): sección "Para seguir los datos" de los paneles de Muertes, Ciudadanos y Casos.
// Las cifras de cada tracker van con su fecha y su fuente; no se suman ni se comparan entre trackers.
// Usa esc() y fechaLarga() (js/ice.js), FK.safeUrl() (js/fuentes-comun.js) y Side (js/layout.js).

// Gancho global para muertes.js, propublica.js, ciudadanos.js y casos.js (vacío hasta que se inicia la sección)
const TrackingICE = { sectionHtml: () => "" };

// Colores de confiabilidad (texto blanco con contraste ≥ 4,5:1, salvo Media-alta, que lleva texto oscuro)
const TR_CONF = {
  "Oficial": { bg: "#3f3f46", fg: "#fff" },
  "Alta": { bg: "#15803d", fg: "#fff" },
  "Media-alta": { bg: "#bbf7d0", fg: "#14532d" },
  "Media": { bg: "#b45309", fg: "#fff" },
  "No verificada": { bg: "#b91c1c", fg: "#fff" },
};
// Nombre de la capa del mapa → clave del menú
const TR_CAPAS = { "Muertes vinculadas a ICE": "mu", "Ciudadanos detenidos": "cd", "Casos emblemáticos": "casos" };

function initTracking({ data }) {
  const panel = d3.select("#tr-panel");
  const trackers = data.trackers || [];
  const cats = [...new Set([...(data.categorias || []), ...trackers.map((t) => t.categoria)])];
  const confs = Object.keys(data.niveles_confiabilidad || TR_CONF);
  const byId = new Map(trackers.map((t) => [t.id, t]));
  let menu = null;

  // ---------- Piezas comunes ----------
  const ext = (url, text, cls = "") => (FK.safeUrl(url) ? `<a${cls ? ` class="${cls}"` : ""} href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>` : "");
  const fecha = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso || "") ? fechaCorta(iso) : esc(iso || ""));
  const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  function fechaCorta(iso) { const [y, m, d] = iso.split("-").map(Number); return `${d} ${MES[m - 1]} ${y}`; }
  const norm = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const confTag = (c) => {
    const s = TR_CONF[c] || { bg: "#52525b", fg: "#fff" };
    const help = (data.niveles_confiabilidad || {})[c] || "";
    return `<span class="tr-conf" style="--cb:${s.bg};--cf:${s.fg}" title="${esc(help)}" tabindex="0" aria-label="Confiabilidad: ${esc(c)}. ${esc(help)}">${esc(c)}</span>`;
  };

  // ---------- Estado ----------
  const F = { cat: "", confs: new Set(confs), q: "", qRaw: "" };
  const S = { view: "tarjetas", sort: { col: "categoria", dir: 1 }, detail: null };
  const passes = (t) => (!F.cat || t.categoria === F.cat) && F.confs.has(t.confiabilidad)
    && (!F.q || norm(`${t.nombre} ${t.responsable} ${t.que_rastrea}`).includes(F.q));
  const visible = () => trackers.filter(passes);
  // Dentro de cada grupo, las recomendadas primero (orden del archivo) y las no recomendadas al final
  const ordenGrupo = (list) => [...list.filter((t) => t.recomendado !== false), ...list.filter((t) => t.recomendado === false)];

  // ---------- Tarjeta ----------
  function cardHtml(t, { solo = false } = {}) {
    const rec = t.recomendado !== false;
    const cifras = (t.cifras || []).map((c, i) => {
      const qid = `tr-q-${t.id}-${i}`;
      const orig = c.cita_original && !String(c.cita_original).trim().startsWith("[");
      return `<div class="tr-cifra"><b>${esc(c.dato)}</b>${orig ? ` <button type="button" class="tr-quote-btn" aria-expanded="false" aria-controls="${qid}">Ver frase original</button>
        <blockquote class="tr-quote" id="${qid}" hidden><i>${esc(c.cita_original)}</i></blockquote>` : ""}</div>`;
    }).join("");
    const links = [ext(t.url_metodologia, "Metodología"), ext(t.url_datos, "Descargar datos"), ext(t.url_fuente_descripcion, "Fuente de esta descripción")].filter(Boolean);
    const info = [t.nota_verificacion, t.fecha_consulta ? `Consultado: ${fecha(t.fecha_consulta)}` : ""].filter(Boolean).join(" · ");
    return `<article class="tr-card${rec ? "" : " tr-norec"}${solo ? " tr-solo" : ""}" id="tr-card-${esc(t.id)}" data-id="${esc(t.id)}">
      <div class="tr-card-h">
        <h4>${esc(t.nombre)}</h4>
        ${info ? `<button type="button" class="tr-info" aria-label="Nota de verificación" aria-expanded="false" title="${esc(info)}">ⓘ</button>` : ""}
      </div>
      ${info ? `<p class="tr-info-t" hidden>${esc(info)}</p>` : ""}
      <div class="tr-tags">${confTag(t.confiabilidad)}<span class="tr-tag">${esc(t.tipo_responsable || "")}</span>
        ${t.id === "TR-01" ? '<span class="tr-star" title="Ejemplo de referencia">★ Ejemplo de referencia</span>' : ""}
        ${rec ? "" : '<span class="tr-tag tr-tag-norec">Colaborativo, no verificado</span>'}</div>
      <p class="tr-resp">${esc(t.responsable || "")}</p>
      ${ext(t.url, "Abrir tracker ↗", "tr-open")}
      ${t.alerta ? `<div class="tr-alert" role="note"><span aria-hidden="true">⚠</span><p>${esc(t.alerta)}</p></div>` : ""}
      <dl class="tr-dl">
        <dt>Qué rastrea</dt><dd>${esc(t.que_rastrea || "")}</dd>
        <dt>Fuente de los datos</dt><dd>${esc(t.fuente_datos || "")} ${t.tipo_fuente ? `<span class="tr-tag">${esc(t.tipo_fuente)}</span>` : ""}</dd>
        <dt>Actualización</dt><dd>${esc(t.actualizacion || "")}</dd>
        <dt>Último dato</dt><dd>${esc(t.ultimo_dato || "")}</dd>
      </dl>
      ${cifras ? `<div class="tr-cifras">${cifras}</div>` : ""}
      ${(t.capas_relacionadas || []).length ? `<div class="tr-chips"><span>En este mapa:</span>${t.capas_relacionadas.map((c) => TR_CAPAS[c]
        ? `<button type="button" class="tr-chip" data-key="${TR_CAPAS[c]}" title="Encender la capa «${esc(c)}»">${esc(c)}</button>` : `<span class="tr-chip tr-chip-off">${esc(c)}</span>`).join("")}</div>` : ""}
      ${links.length ? `<p class="tr-links">${links.join('<span aria-hidden="true"> · </span>')}</p>` : ""}
    </article>`;
  }

  // ---------- Cabecera, filtros y pie ----------
  const headHtml = () => `<div class="pp-tag tr-tagc">Tracking ICE</div>
    <h3>${esc(data.titulo || "Tracking ICE")}</h3>
    ${data.subtitulo ? `<p class="tr-sub">${esc(data.subtitulo)}</p>` : ""}
    <p class="tr-nota">${esc(data.nota || "")}${data.fecha ? ` <span class="tr-fecha">Fecha: ${fecha(data.fecha)}</span>` : ""}</p>
    ${data.aviso_datos_oficiales ? `<div class="tr-aviso" role="note"><b>Aviso sobre los datos oficiales</b><p>${esc(data.aviso_datos_oficiales)}</p>
      ${(data.fuentes_aviso || []).length ? `<p class="tr-aviso-f">Fuentes: ${data.fuentes_aviso.map((u) => ext(u, hostOf(u))).join(" · ")}</p>` : ""}</div>` : ""}
    <div class="cd-switch tr-switch" role="group" aria-label="Vista">
      ${[["tarjetas", "Tarjetas"], ["tabla", "Tabla"]].map(([k, l]) => `<button type="button" data-v="${k}" class="${S.view === k ? "on" : ""}" aria-pressed="${S.view === k}">${l}</button>`).join("")}
    </div>`;
  function hostOf(u) { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } }
  const filtersHtml = () => `<div class="tr-filters">
      <div class="tr-cats" role="group" aria-label="Categoría">
        ${["", ...cats].map((c) => `<button type="button" data-cat="${esc(c)}" class="${F.cat === c ? "on" : ""}" aria-pressed="${F.cat === c}">${esc(c || "Todas")}</button>`).join("")}
      </div>
      <fieldset class="tr-confs"><legend>Confiabilidad</legend>
        ${confs.map((c) => `<label class="chk"><input type="checkbox" class="tr-f-conf" value="${esc(c)}"${F.confs.has(c) ? " checked" : ""}> ${confTag(c)} <small>(${trackers.filter((t) => t.confiabilidad === c).length})</small></label>`).join("")}
      </fieldset>
      <input type="search" class="tr-q" placeholder="Buscar nombre, responsable o qué rastrea" aria-label="Buscar trackers por nombre, responsable o qué rastrea" value="${esc(F.qRaw)}">
      <p class="tr-count" aria-live="polite"><b>${visible().length}</b> de ${trackers.length} trackers</p>
    </div>`;
  const footHtml = () => `${(data.descartados || []).length ? `<details class="tr-fold"><summary>Sitios revisados y descartados <span class="fu-n">${data.descartados.length}</span></summary>
      <ul>${data.descartados.map((d) => `<li><b>${ext(d.url, d.nombre) || esc(d.nombre)}</b><p>${esc(d.motivo || "")}</p></li>`).join("")}</ul></details>` : ""}
    ${(data.no_encontrados || []).length ? `<details class="tr-fold tr-fold-sm"><summary>No encontrados <span class="fu-n">${data.no_encontrados.length}</span></summary>
      <ul>${data.no_encontrados.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></details>` : ""}`;

  // ---------- Vistas ----------
  function cardsHtml() {
    const vis = visible();
    if (!vis.length) return '<p class="fu-empty">Ningún tracker con estos filtros.</p>';
    return cats.map((c) => {
      const list = ordenGrupo(vis.filter((t) => t.categoria === c));
      return list.length ? `<section class="tr-group"><h4 class="tr-group-h">${esc(c)} <span class="fu-n">${list.length}</span></h4>
        <div class="tr-grid">${list.map((t) => cardHtml(t)).join("")}</div></section>` : "";
    }).join("");
  }
  const COLS = [
    ["nombre", "Nombre"], ["categoria", "Categoría"], ["responsable", "Responsable"], ["tipo_fuente", "Tipo de fuente"],
    ["actualizacion", "Actualización"], ["ultimo_dato", "Último dato"], ["confiabilidad", "Confiabilidad"],
  ];
  function sortKey(t, col) {
    if (col === "categoria") return String(cats.indexOf(t.categoria)).padStart(3, "0") + (t.recomendado === false ? "1" : "0") + t.id;
    if (col === "confiabilidad") return String(confs.indexOf(t.confiabilidad)).padStart(3, "0") + t.id;
    return norm(t[col]);
  }
  function tableHtml() {
    const vis = visible();
    if (!vis.length) return '<p class="fu-empty">Ningún tracker con estos filtros.</p>';
    const { col, dir } = S.sort;
    const rows = [...vis].sort((a, b) => sortKey(a, col).localeCompare(sortKey(b, col), "es") * dir);
    return `<div class="tr-table-wrap"><table class="tr-table">
      <thead><tr>${COLS.map(([k, l]) => `<th scope="col" aria-sort="${col === k ? (dir > 0 ? "ascending" : "descending") : "none"}">
        <button type="button" data-col="${k}">${l}<span aria-hidden="true">${col === k ? (dir > 0 ? " ▲" : " ▼") : ""}</span></button></th>`).join("")}</tr></thead>
      <tbody>${rows.map((t) => `<tr data-id="${esc(t.id)}" tabindex="0" class="${t.recomendado === false ? "tr-norec" : ""}" aria-label="Ver la tarjeta de ${esc(t.nombre)}">
        <td>${ext(t.url, t.nombre, "tr-tlink")}</td><td>${esc(t.categoria)}</td><td>${esc(t.responsable)}</td><td>${esc(t.tipo_fuente || "")}</td>
        <td>${esc(t.actualizacion || "")}</td><td>${esc(t.ultimo_dato || "")}</td><td>${confTag(t.confiabilidad)}</td></tr>`).join("")}</tbody>
    </table></div>`;
  }

  // ---------- Dibujo ----------
  let wide = false;
  const small = matchMedia("(max-width: 760px)");
  function setWide(v) {
    if (v === wide) return;
    wide = v;
    document.body.classList.toggle("tr-wide", v);
    if (!small.matches) requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
  }
  function render() {
    const q = panel.select(".tr-q").node();
    const hadFocus = q && document.activeElement === q;
    if (S.detail) {
      const t = byId.get(S.detail);
      panel.html(`<button type="button" class="dh-back tr-back">← Volver a la ${S.view === "tabla" ? "tabla" : "lista"}</button>${cardHtml(t, { solo: true })}`);
    } else {
      panel.html(`${headHtml()}${filtersHtml()}<div class="tr-body">${S.view === "tabla" ? tableHtml() : cardsHtml()}</div>${footHtml()}`);
    }
    bind();
    if (hadFocus) { const n = panel.select(".tr-q").node(); n.focus(); n.setSelectionRange(n.value.length, n.value.length); }
  }
  function bind() {
    panel.selectAll(".tr-switch button").on("click", function () { S.view = this.dataset.v; S.detail = null; render(); });
    panel.selectAll(".tr-cats button").on("click", function () { F.cat = this.dataset.cat; render(); });
    panel.selectAll(".tr-f-conf").on("change", function () { if (this.checked) F.confs.add(this.value); else F.confs.delete(this.value); render(); });
    panel.select(".tr-q").on("input", function () { F.qRaw = this.value; F.q = norm(this.value.trim()); render(); });
    panel.selectAll(".tr-table th button").on("click", function () {
      const c = this.dataset.col;
      S.sort = { col: c, dir: S.sort.col === c ? -S.sort.dir : 1 };
      render();
    });
    const openRow = (id) => { S.detail = id; render(); panel.node().scrollTop = 0; panel.select(".tr-back").node().focus(); };
    panel.selectAll(".tr-table tbody tr")
      .on("click", function (e) { if (!e.target.closest("a")) openRow(this.dataset.id); })
      .on("keydown", function (e) { if (e.key === "Enter" && !e.target.closest("a")) { e.preventDefault(); openRow(this.dataset.id); } });
    panel.select(".tr-back").on("click", () => { const id = S.detail; S.detail = null; render(); scrollToCard(id); });
    panel.selectAll(".tr-quote-btn").on("click", function () {
      const q = document.getElementById(this.getAttribute("aria-controls")), open = q.hidden;
      q.hidden = !open; this.setAttribute("aria-expanded", String(open)); this.textContent = open ? "Ocultar frase original" : "Ver frase original";
    });
    panel.selectAll(".tr-info").on("click", function () {
      const p = this.closest(".tr-card").querySelector(".tr-info-t"), open = p.hidden;
      p.hidden = !open; this.setAttribute("aria-expanded", String(open));
    });
    panel.selectAll(".tr-chip[data-key]").on("click", function () { if (menu) menu.setOn(this.dataset.key, true); this.classList.add("on"); });
  }
  function scrollToCard(id) {
    const n = S.view === "tabla" ? panel.select(`tr[data-id="${id}"]`).node() : document.getElementById(`tr-card-${id}`);
    if (n) { n.scrollIntoView({ block: "center" }); n.focus && n.setAttribute("tabindex", n.getAttribute("tabindex") || "-1"); n.focus({ preventScroll: true }); }
  }

  Side.onChange((name) => {
    setWide(name === "tracking");
    if (name === "tracking" && !panel.html()) render();
  });

  // ---------- Sección "Para seguir los datos" en otros paneles ----------
  TrackingICE.sectionHtml = (capa) => {
    const list = trackers.filter((t) => (t.capas_relacionadas || []).includes(capa));
    if (!list.length) return "";
    return `<section class="tr-follow"><h4>Para seguir los datos</h4>
      <p class="tr-follow-i">Sitios externos que rastrean estos datos (más en «Tracking ICE»):</p>
      <ul>${list.map((t) => `<li>${ext(t.url, t.nombre)} ${confTag(t.confiabilidad)}<small>Último dato: ${esc(t.ultimo_dato || "sin fecha")}</small></li>`).join("")}</ul></section>`;
  };

  return {
    n: trackers.length,
    fecha: data.fecha,
    nota: data.nota,
    setMenu(m) { menu = m; },
  };
}
