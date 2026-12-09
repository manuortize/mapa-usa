// Utilidades compartidas por los paneles de fuentes con tipo_afirmacion: "Videos y opinión" (js/videos.js) y
// "Opinión pública" (js/opinion.js). Formato de fuente, tarjetas de hallazgos, grupos plegables y resaltado.
// Usa esc() y fechaLarga() de js/ice.js. Todo vive en el objeto FK para no ensuciar el ámbito global.

const FK = (() => {
  // Tipos de afirmación: clase de color (css: .af-ev, .af-op, .af-dov) y explicación corta para la leyenda
  const AFIRM = [
    { v: "Evidencia", cls: "af-ev", desc: "datos, documentos o mediciones" },
    { v: "Opinión experta", cls: "af-op", desc: "interpretación de especialistas" },
    { v: "Dato oficial no verificado", cls: "af-dov", desc: "cifra del gobierno sin confirmación independiente" },
  ];
  const afirmCls = (v) => (AFIRM.find((a) => a.v === v) || { cls: "af-otro" }).cls;
  const afirmTag = (v) => (v ? `<span class="fu-tag af-tag ${afirmCls(v)}">${esc(v)}</span>` : "");

  const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const fullDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s || "");
  const yearOnly = (s) => /^\d{4}$/.test(String(s || "").trim());
  // "2026-01-13" → "13 ene 2026"; "2026-02" → "feb 2026"; "2021" se muestra tal cual
  const fmtFecha = (s) => {
    s = String(s || "").trim();
    if (fullDate(s)) return fechaLarga(s);
    const m = s.match(/^(\d{4})-(\d{2})$/);
    return m ? `${MES[+m[2] - 1]} ${m[1]}` : s;
  };
  // Más reciente primero; fechas de solo año (o vacías) al final del grupo
  const byDate = (a, b) => {
    const wa = yearOnly(a.fecha) || !a.fecha, wb = yearOnly(b.fecha) || !b.fecha;
    return (wa - wb) || String(b.fecha || "").localeCompare(String(a.fecha || ""));
  };

  const norm = (s) => String(s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const safeUrl = (u) => (/^https?:\/\//i.test(u || "") ? u : "");
  const extLink = (url, text, cls = "", title = "") => safeUrl(url)
    ? `<a${cls ? ` class="${cls}"` : ""}${title ? ` title="${esc(title)}"` : ""} href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>`
    : esc(text);

  function itemHtml(f, { chips = true, casoTitle = () => "" } = {}) {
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

  // Chips V-xx / O-xx que llevan a una fuente de la lista
  const srcChips = (ids, byId) => ((ids || []).length ? `<div class="fu-chips">${ids.map((id) =>
    `<button type="button" class="fu-chip vi-src" data-src="${esc(id)}" title="${esc(byId.get(id)?.titulo || "")}">${esc(id)}</button>`).join("")}</div>` : "");

  function hallazgoHtml(h, byId) {
    return `<div class="vi-card ${afirmCls(h.tipo_afirmacion)}">
      <div class="vi-card-title">${esc(h.titulo)}</div>
      <p>${esc(h.texto)}</p>
      ${afirmTag(h.tipo_afirmacion)}
      ${h.advertencia ? `<div class="vi-warn">⚠ ${esc(h.advertencia)}</div>` : ""}
      ${srcChips(h.fuentes_ids, byId)}
    </div>`;
  }

  const legendHtml = () => `<div class="vi-legend">${AFIRM.map((a) => `<div>${afirmTag(a.v)} <span>${esc(a.desc)}</span></div>`).join("")}</div>`;

  // Grupos plegables por categoría, en el orden dado, con contador; recuerda qué grupos están abiertos
  function groupsHtml(list, categorias, openGroups, opts) {
    return categorias.map((c) => {
      const g = list.filter((f) => (f.categoria || "Otras") === c).sort(byDate);
      if (!g.length) return "";
      return `<details class="fu-group" data-cat="${esc(c)}"${openGroups.has(c) ? " open" : ""}>
        <summary>${esc(c)} <span class="fu-n">${g.length}</span></summary>
        <ul class="fu-list">${g.map((f) => itemHtml(f, opts)).join("")}</ul>
      </details>`;
    }).join("");
  }
  function trackGroups(panel, openGroups) {
    panel.selectAll(".fu-group").on("toggle", function () {
      this.open ? openGroups.add(this.dataset.cat) : openGroups.delete(this.dataset.cat);
    });
  }

  // Baja hasta la fuente dentro del panel y la resalta 3 s
  const flashTimers = new WeakMap();
  function flashItem(panelNode, id) {
    const li = panelNode.querySelector(`.fu-groups .fu-item[data-id="${CSS.escape(id)}"]`);
    if (!li) return null;
    li.scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "center" });
    panelNode.querySelectorAll(".fu-item.flash").forEach((x) => x.classList.remove("flash"));
    li.classList.add("flash");
    clearTimeout(flashTimers.get(panelNode));
    flashTimers.set(panelNode, setTimeout(() => li.classList.remove("flash"), 3000));
    return li;
  }

  // Cada panel es una pestaña del panel único (Side, js/layout.js): abrir = mostrar su pestaña;
  // cerrar = volver a la pestaña "Caso" si era la visible
  function togglePanel(panel, btn, onOpen = () => {}) {
    const name = panel.attr("data-pane");
    const isOpen = () => Side.current === name;
    const open = () => { onOpen(); Side.show(name); };
    const close = () => { if (isOpen()) Side.show("caso"); };
    return { isOpen, open, close };
  }

  return { AFIRM, afirmCls, afirmTag, fmtFecha, byDate, norm, safeUrl, extLink, itemHtml, srcChips, hallazgoHtml, legendHtml, groupsHtml, trackGroups, flashItem, togglePanel };
})();
