// Capa ICE de California: marcadores, línea del tiempo, cronología, filtros y popups.
// Solo usa los campos de data/California_ICE_mapa.geojson. map.js la inicia con initIce().

// Categorías de color: agrupan los valores de `tipo` que trae el GeoJSON (los que no están listados van a "contexto")
const ICE_CATS = {
  operativo:   { label: "Operativo federal",       tipos: ["Redada / operativo", "Militarización", "Muerte / violencia"] },
  resistencia: { label: "Resistencia / respuesta", tipos: ["Protesta", "Respuesta / resistencia", "Acción legal"] },
  contexto:    { label: "Contexto",                tipos: [] },
};
const catOf = (tipo) => Object.keys(ICE_CATS).find((c) => ICE_CATS[c].tipos.includes(tipo)) || "contexto";

// Línea del tiempo: enero 2025 → diciembre 2026, por meses
const TL_YEAR0 = 2025, TL_MONTHS = 24;
const MESES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
const monthIdx = (iso) => { const [y, m] = String(iso).split("-").map(Number); return (y - TL_YEAR0) * 12 + (m - 1); };
const monthLabel = (i) => `${MESES[i % 12]} ${TL_YEAR0 + Math.floor(i / 12)}`;
const fechaLarga = (iso) => { const [y, m, d] = String(iso).split("-").map(Number); return `${d} ${MESES[m - 1]} ${y}`; };
// Línea del tiempo lineal: cada mes ocupa 1/TL_MONTHS del ancho y el día se reparte dentro de su mes
const tlPos = (iso) => {
  const [y, m, d] = String(iso).split("-").map(Number);
  const frac = d ? (d - 0.5) / new Date(y, m, 0).getDate() : 0.5;
  return Math.max(0, Math.min(1, (monthIdx(iso) + frac) / TL_MONTHS));
};
const tlLeft = (iso) => `${(tlPos(iso) * 100).toFixed(3)}%`;
// Atributos que lee la franja de la línea del tiempo (js/linea.js): mes, fecha, título y detalle
const tlData = (sel, f) => sel.each(function (d) {
  const o = f(d);
  this.dataset.m = o.m; this.dataset.fecha = o.fecha; this.dataset.titulo = o.titulo; this.dataset.sub = o.sub || "";
});

const isUnconfirmed = (p) => /sin confirmar|no verificad/i.test(p.estado_verificacion || "");
const isCoarse = (p) => /centroide/i.test(p.precision_geo || "");

// Escapa texto del GeoJSON antes de meterlo en HTML; solo enlaza URL http(s)
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const link = (url, text) => /^https?:\/\//i.test(url || "")
  ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text || url)}</a>` : esc(text);
// Texto escapado con enlaces dentro de la frase: enlaces = [{texto, url}]; enlaza la primera aparición de cada texto
const linkify = (text, enlaces = []) => (enlaces || []).reduce((h, e) => {
  const t = esc(e.texto || ""), i = t ? h.indexOf(t) : -1;
  return i < 0 ? h : h.slice(0, i) + link(e.url, e.texto) + h.slice(i + t.length);
}, esc(text));
const row = (label, v, cls = "") => v ? `<div class="pp-row ${cls}"><span>${label}</span>${esc(v)}</div>` : "";

// onMonth(m): avisa al mover la línea del tiempo; label(m, nEv, total): texto del contador (por modo)
function initIce({ ice, projection, svg, root, gIce, zoomTo, getK, onMonth = () => {}, label = null }) {
  const popup = d3.select("#ice-popup");
  const list = d3.select("#ice-list");

  // ---------- Datos ----------
  const items = ice.features.map((f, i) => {
    const p = f.properties || {};
    const xy = f.geometry && projection(f.geometry.coordinates);
    if (!xy) return null;
    const capa = p.capa === "grupo" ? "grupo" : "evento";
    return {
      key: String(i), capa, p, x: xy[0], y: xy[1],
      cat: capa === "evento" ? catOf(p.tipo) : "grupo",
      month: capa === "evento" ? monthIdx(p.fecha_inicio) : null,
      unconfirmed: capa === "evento" && isUnconfirmed(p),
      coarse: capa === "evento" && isCoarse(p),
    };
  }).filter(Boolean);
  const events = items.filter((d) => d.capa === "evento")
    .sort((a, b) => d3.ascending(a.p.fecha_inicio, b.p.fecha_inicio) || d3.ascending(a.p.id, b.p.id));
  const groups = items.filter((d) => d.capa === "grupo");
  const eventById = new Map(events.map((d) => [d.p.id, d]));
  const linkedIds = (g) => String(g.p.eventos_vinculados || "").split(/[,;]\s*/).map((s) => s.trim()).filter(Boolean);

  // ---------- Filtros ----------
  const F = { events: true, groups: true, region: "", cats: new Set(Object.keys(ICE_CATS)), tipo: "", month: TL_MONTHS - 1 };
  let active = null;

  const eventPasses = (d) => F.events && F.cats.has(d.cat) && (!F.tipo || d.p.tipo === F.tipo)
    && (!F.region || d.p.region === F.region) && d.month <= F.month;
  // Grupos: coinciden si su región contiene la elegida; los de ámbito "California" se muestran en todas
  const groupPasses = (d) => F.groups && (!F.region || d.p.region === "California" || String(d.p.region).includes(F.region));
  const passes = (d) => (d.capa === "evento" ? eventPasses(d) : groupPasses(d));

  // Controles del panel
  const count = (arr, fn) => d3.rollup(arr, (v) => v.length, fn);
  d3.select("#n-ev").text(events.length);
  d3.select("#n-gr").text(groups.length);
  d3.select("#ice-show-events").on("change", function () { F.events = this.checked; render(); });
  d3.select("#ice-show-groups").on("change", function () { F.groups = this.checked; render(); });

  const regionCounts = count(events, (d) => d.p.region);
  d3.select("#ice-region").selectAll("option.r")
    .data([...regionCounts].sort((a, b) => b[1] - a[1])).join("option")
    .attr("class", "r").attr("value", (d) => d[0]).text((d) => `${d[0]} (${d[1]})`);
  d3.select("#ice-region").on("change", function () { F.region = this.value; render(); });

  const catCounts = count(events, (d) => d.cat);
  d3.select("#ice-cats").selectAll("label").data(Object.keys(ICE_CATS)).join("label")
    .attr("class", (c) => `chk cat-${c}`)
    .html((c) => `<input type="checkbox" checked><i class="sw"></i>${ICE_CATS[c].label} (${catCounts.get(c) || 0})`)
    .select("input").on("change", function (e, c) { this.checked ? F.cats.add(c) : F.cats.delete(c); render(); });

  const tipoCounts = count(events, (d) => d.p.tipo);
  d3.select("#ice-tipo").selectAll("option.t")
    .data([...tipoCounts].sort((a, b) => b[1] - a[1])).join("option")
    .attr("class", "t").attr("value", (d) => d[0]).text((d) => `${d[0]} (${d[1]})`);
  d3.select("#ice-tipo").on("change", function () { F.tipo = this.value; render(); });

  function resetFilters() {
    Object.assign(F, { events: true, groups: true, region: "", tipo: "", month: TL_MONTHS - 1 });
    F.cats = new Set(Object.keys(ICE_CATS));
    d3.select("#ice-show-events").property("checked", true);
    d3.select("#ice-show-groups").property("checked", true);
    d3.select("#ice-region").property("value", "");
    d3.select("#ice-tipo").property("value", "");
    d3.selectAll("#ice-cats input").property("checked", true);
    render(); onMonth(F.month);
  }

  // ---------- Línea del tiempo (manual: se arrastra o se avanza con ‹ ›; no se reproduce sola) ----------
  const range = d3.select("#tl-range").attr("min", 0).attr("max", TL_MONTHS - 1).property("value", F.month);
  d3.select("#tl-start").text(monthLabel(0));
  d3.select("#tl-end").text(monthLabel(TL_MONTHS - 1));
  range.on("input", function () { setMonth(+this.value); });

  function setMonth(m) {
    F.month = Math.max(0, Math.min(TL_MONTHS - 1, m));
    onMonth(F.month); // primero los casos: el contador de la línea del tiempo los cuenta
    render();
  }

  // ---------- Dibujo ----------
  const scaleOf = (d) => (d === active ? 1.5 : d.isNew ? 1.35 : 1) / getK();
  const place = (sel) => sel.attr("transform", (d) => `translate(${d.x},${d.y}) scale(${scaleOf(d)})`);

  function render() {
    const vis = items.filter(passes);
    const showNew = F.month < TL_MONTHS - 1;
    for (const d of items) d.isNew = showNew && d.capa === "evento" && d.month === F.month;
    if (active && !passes(active)) closePopup();

    gIce.selectAll("g.ice-item").data(vis, (d) => d.key).join((enter) => {
      const g = enter.append("g");
      g.filter((d) => d.coarse).append("circle").attr("class", "halo").attr("r", 9);
      g.append("path").attr("class", "mark")
        .attr("d", (d) => d3.symbol(d.capa === "grupo" ? d3.symbolDiamond : d3.symbolCircle, d.capa === "grupo" ? 80 : 64)());
      return g;
    })
      .attr("class", (d) => `ice-item cat-${d.cat}`)
      .classed("unconfirmed", (d) => d.unconfirmed)
      .classed("is-new", (d) => d.isNew)
      .classed("active", (d) => d === active)
      .call(place)
      .on("click", (e, d) => { e.stopPropagation(); select(d); })
      .on("mousemove", (e, d) => showTip(e, d.capa === "grupo"
        ? `<b>${esc(d.p.nombre)}</b><br>${esc(d.p.tipo)}`
        : `<b>${esc(d.p.id)}</b> · ${esc(d.p.localidad)} · ${esc(fechaLarga(d.p.fecha_inicio))}<br>${esc(d.p.tipo)}${d.unconfirmed ? " · <i>sin confirmar</i>" : ""}`))
      .on("mouseleave", hideTip);
    gIce.selectAll("g.ice-item.is-new").raise();
    gIce.selectAll("g.ice-item.active").raise();

    // Línea del tiempo y contador
    const nEv = vis.filter((d) => d.capa === "evento").length;
    range.property("value", F.month);
    range.attr("aria-valuetext", monthLabel(F.month));
    d3.select("#tl-label").html(label ? label(F.month, nEv, events.length)
      : `Hasta <b>${monthLabel(F.month)}</b> · ${nEv} de ${events.length} eventos`);

    renderList(vis.filter((d) => d.capa === "evento"));
    renderLane();
  }

  // Pista "California" en la línea del tiempo: un punto por evento (solo en el modo California con los eventos visibles)
  const lane = d3.select("#tl-cal");
  function renderLane() {
    const on = document.body.dataset.mode === "california" && F.events;
    d3.select(lane.node().closest(".tl-lane")).style("display", on ? null : "none");
    const evs = on ? events.filter((d) => F.cats.has(d.cat) && (!F.tipo || d.p.tipo === F.tipo) && (!F.region || d.p.region === F.region)) : [];
    lane.selectAll("button").data(evs, (d) => d.key).join("button")
      .attr("type", "button")
      .attr("class", (d) => `tl-ev cat-${d.cat}`)
      .classed("unconfirmed", (d) => d.unconfirmed)
      .classed("future", (d) => d.month > F.month)
      .classed("active", (d) => d === active)
      .attr("aria-label", (d) => `${d.p.tipo} · ${d.p.localidad}, ${fechaLarga(d.p.fecha_inicio)}`)
      .style("left", (d) => tlLeft(d.p.fecha_inicio))
      .call(tlData, (d) => ({ m: d.month, fecha: fechaLarga(d.p.fecha_inicio)
        + (d.p.fecha_fin && d.p.fecha_fin !== d.p.fecha_inicio ? ` → ${fechaLarga(d.p.fecha_fin)}` : ""),
        titulo: `${d.p.tipo} · ${d.p.localidad}`, sub: `California · ${d.p.id}${d.unconfirmed ? " · sin confirmar" : ""}` }))
      .on("click", (e, d) => { e.stopPropagation(); if (d.month > F.month) setMonth(d.month); flyTo(d); });
  }

  function renderList(visEvents) {
    d3.select("#chrono-count").text(`· ${visEvents.length} evento${visEvents.length === 1 ? "" : "s"}`);
    list.selectAll("li").data(visEvents, (d) => d.key).join((enter) => {
      const li = enter.append("li");
      li.append("div").attr("class", "li-date");
      li.append("div").attr("class", "li-title");
      li.append("div").attr("class", "li-sub");
      return li;
    })
      .attr("class", (d) => `cat-${d.cat}`)
      .classed("active", (d) => d === active)
      .classed("is-new", (d) => d.isNew)
      .order()
      .call((li) => {
        li.select(".li-date").html((d) => `<i class="sw"></i>${esc(fechaLarga(d.p.fecha_inicio))}`
          + (d.p.fecha_fin && d.p.fecha_fin !== d.p.fecha_inicio ? ` → ${esc(fechaLarga(d.p.fecha_fin))}` : "")
          + ` <span class="li-id">${esc(d.p.id)}</span>`);
        li.select(".li-title").text((d) => `${d.p.tipo} · ${d.p.localidad}`);
        li.select(".li-sub").html((d) => `${esc(d.p.region)}`
          + (d.unconfirmed ? ` <span class="badge b-unc">sin confirmar</span>` : "")
          + (d.coarse ? ` <span class="badge b-coarse">ubicación general</span>` : ""));
      })
      .on("click", (e, d) => flyTo(d));
  }

  // ---------- Selección, vuelo y popup ----------
  function select(d) {
    active = d;
    if (onSelect) onSelect(d);
    render();
    openPopup(d);
    // Desplaza solo la lista (no la página) hasta el elemento activo
    const li = list.selectAll("li").filter((x) => x === d).node(), ln = list.node();
    if (li && (li.offsetTop < ln.scrollTop || li.offsetTop + li.offsetHeight > ln.scrollTop + ln.clientHeight))
      ln.scrollTo({ top: li.offsetTop - ln.clientHeight / 3, behavior: "smooth" });
  }

  function flyTo(d) {
    if (!passes(d)) resetFilters();
    select(d);
    zoomTo([[d.x - 25, d.y - 16], [d.x + 25, d.y + 16]]);
  }

  function openPopup(d) {
    popup.html(d.capa === "grupo" ? groupHtml(d) : eventHtml(d)).attr("hidden", null);
    popup.select(".pp-close").on("click", () => { closePopup(); render(); });
    popup.selectAll("button.pp-ev").on("click", function () { flyTo(eventById.get(this.dataset.id)); });
    popup.selectAll("button.pp-gr").on("click", function () { flyTo(items[+this.dataset.key]); });
    positionPopup();
  }

  function closePopup() {
    active = null;
    popup.attr("hidden", true).html("");
  }

  // Coloca el popup junto al punto activo: encima, debajo o al lado, según quepa
  function positionPopup() {
    if (!active) return;
    const pt = svg.node().createSVGPoint();
    pt.x = active.x; pt.y = active.y;
    const s = pt.matrixTransform(root.node().getScreenCTM());
    const wrap = popup.node().parentNode.getBoundingClientRect();
    const node = popup.node(), w = node.offsetWidth, h = node.offsetHeight, gap = 16, m = 8;
    const x = s.x - wrap.left, y = s.y - wrap.top;
    const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
    let left, top;
    if (y - h - gap >= m) { left = x - w / 2; top = y - h - gap; }                     // encima
    else if (y + gap + h <= wrap.height - m) { left = x - w / 2; top = y + gap; }       // debajo
    else {                                                                               // al lado
      left = x + gap + w <= wrap.width - m ? x + gap : x - gap - w;
      top = y - h / 2;
    }
    popup.style("left", `${clamp(left, m, wrap.width - w - m)}px`).style("top", `${clamp(top, m, wrap.height - h - m)}px`);
  }

  function eventHtml(d) {
    const p = d.p;
    const fechas = p.fecha_fin && p.fecha_fin !== p.fecha_inicio
      ? `${fechaLarga(p.fecha_inicio)} → ${fechaLarga(p.fecha_fin)}` : fechaLarga(p.fecha_inicio);
    const mapGroups = groups.filter((g) => linkedIds(g).includes(p.id));
    const fuentes = [[p.url_1, p.fuente_1], [p.url_2, p.fuente_2]].filter(([u, t]) => u || t);
    return `<button class="pp-close" aria-label="Cerrar">×</button>
      <div class="pp-date">${esc(fechas)} · ${esc(p.id)}</div>
      <div class="pp-tag cat-${d.cat}">${esc(p.tipo)}</div>
      <h3>${esc(p.localidad)}</h3>
      <div class="pp-sub">${p.condado ? `Condado de ${esc(p.condado)} · ` : ""}${esc(p.region)}</div>
      ${d.unconfirmed ? `<div class="pp-warn">⚠ Sin confirmar: ${esc(p.estado_verificacion)}</div>` : ""}
      ${row("Lugar", p.lugar)}
      ${row("Descripción", p.descripcion)}
      ${row("Cifras", p.cifras)}
      ${row("Actor federal", p.actor_federal)}
      ${row("Grupos involucrados", p.grupos_resistencia_vinculados)}
      ${mapGroups.length ? `<div class="pp-row"><span>Grupos en el mapa</span>${mapGroups.map((g) =>
        `<button class="pp-gr" data-key="${g.key}">${esc(g.p.nombre)}</button>`).join("")}</div>` : ""}
      ${d.unconfirmed ? "" : row("Verificación", p.estado_verificacion)}
      ${row("Precisión de la ubicación", p.precision_geo, d.coarse ? "pp-coarse" : "")}
      ${row("Dirección / referencia", p.direccion_o_referencia)}
      ${row("Notas", p.notas)}
      ${fuentes.length ? `<div class="pp-row"><span>Fuente${fuentes.length > 1 ? "s" : ""}</span>${fuentes.map(([u, t]) => link(u, t)).join("<br>")}</div>` : ""}`;
  }

  function groupHtml(d) {
    const p = d.p;
    const ids = linkedIds(d);
    return `<button class="pp-close" aria-label="Cerrar">×</button>
      <div class="pp-tag cat-grupo">Grupo de resistencia</div>
      <h3>${esc(p.nombre)}</h3>
      <div class="pp-sub">${esc(p.tipo)} · ${esc(p.region)}</div>
      ${row("Área de acción", p.area_de_accion)}
      ${row("Desde", p.desde)}
      ${row("Actividad", p.actividad)}
      ${row("Contacto público", p.contacto_publico)}
      ${ids.length ? `<div class="pp-row"><span>Eventos vinculados</span>${ids.map((id) => eventById.has(id)
        ? `<button class="pp-ev" data-id="${esc(id)}">${esc(id)}</button>` : esc(id)).join("")}</div>` : ""}
      ${p.fuente || p.url ? `<div class="pp-row"><span>Fuente</span>${link(p.url, p.fuente)}</div>` : ""}`;
  }

  let onSelect = null;
  render();

  return {
    onZoom() { place(gIce.selectAll("g.ice-item")); positionPopup(); },
    close() { if (active) { closePopup(); render(); } },
    setMonth, getMonth: () => F.month, refresh: render,
    onSelect(f) { onSelect = f; },
  };
}
