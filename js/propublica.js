// Capa "Recuento ProPublica" (data/Ciudadanos_ProPublica_519.json): las 302 detenciones distintas ("incidents" de ProPublica) y 519 ciudadanos
// detenidos por agentes de inmigración que documenta ProPublica (ene 2025 – 21 oct 2026). Casi ninguno tiene nombre.
// Un círculo por localidad, de área proporcional a los ciudadanos detenidos allí; respeta la línea del tiempo y los
// filtros de ProPublica (grabando, menores, armas de control de multitudes, retenidos sin contacto).
// Vista propia en la pestaña "Ciudadanos" (pane "propublica") y bloque en la leyenda de ciudadanos.
// Usa esc(), link(), monthIdx() y TL_MONTHS de js/ice.js, y Side de js/layout.js.

const PP_FLAGS = [
  { key: "grabando",                 label: "Grababan a los agentes",            en: "Recording" },
  { key: "menores",                  label: "Menores",                           en: "Minors" },
  { key: "armas_control_multitudes", label: "Armas de control de multitudes",   en: "Crowd control weapons" },
  { key: "retenidos_sin_contacto",   label: "Retenidos sin poder contactar a nadie", en: "People held with no contact" },
];

function initPropublica({ data, projection, path, states, gPp, zoomTo, getK, getMonth, setMonth, onOpen = () => {}, named = { n: 0, verified: 0 } }) {
  const panel = d3.select("#pp-panel");
  const legend = d3.select("#legend-pp");
  const meta = data.metadata || {};
  const URL_PP = meta.url;

  // ---------- Datos ----------
  const stateByAbbr = { NE: "31" };
  const items = (data.incidentes || []).map((r) => {
    let xy = r.lat != null ? projection([r.lon, r.lat]) : null;
    if (!xy && r.lat == null && stateByAbbr[r.estado]) {
      const s = states.find((f) => f.id === stateByAbbr[r.estado]);
      xy = s && path.centroid(s);
    }
    return xy && { ...r, x: xy[0], y: xy[1], month: monthIdx(`${r.mes}-01`) };
  }).filter(Boolean);
  const totalCit = d3.sum(items, (d) => d.ciudadanos);

  // ---------- Estado ----------
  const F = { on: true, flag: "" }; // flag: "" = todos los incidentes; si no, solo los que tienen esa marca
  let month = getMonth ? getMonth() : TL_MONTHS - 1;
  let active = null; // localidad abierta en el panel (clave "lat,lon")
  const passes = (d) => !F.flag || d[F.flag] > 0;
  const visible = () => (F.on ? items.filter((d) => passes(d) && d.month <= month) : []);
  // Con un filtro de marca se cuentan solo las personas con esa marca (como hace ProPublica)
  const citOf = (d) => (F.flag ? d[F.flag] : d.ciudadanos);

  function sites(vis) {
    const m = d3.group(vis, (d) => `${d.x.toFixed(2)},${d.y.toFixed(2)}`);
    return [...m].map(([key, inc]) => ({
      key, inc: inc.sort((a, b) => d3.descending(a.mes + (a.fecha || ""), b.mes + (b.fecha || ""))),
      x: inc[0].x, y: inc[0].y, n: d3.sum(inc, citOf),
      lugares: [...new Set(inc.map((d) => d.lugar))],
    })).map((s) => ({ ...s, nombre: nombreSitio(s.lugares) })).sort((a, b) => b.n - a.n);
  }
  // Varios nombres en el mismo punto (barrios de Los Ángeles): "Los Angeles, CA (y 8 barrios más)"
  const nombreSitio = (ls) => (ls.length <= 2 ? ls.join(" · ") : `${ls[0]} y ${ls.length - 1} lugares más del mismo punto`);

  // ---------- Leyenda ----------
  legend.html(`
    <label class="layer-h"><input type="checkbox" id="pp-on" class="switch" checked><b class="ic ic-pp">${totalCit}</b>
      <span>Recuento de ProPublica<small>${items.length} detenciones distintas · casi todos sin nombre</small></span></label>
    <div class="pp-legend-body layer-b">
      <div class="pp-sizes" title="El área del círculo es proporcional a los ciudadanos detenidos en esa localidad">
        <svg width="74" height="26" aria-hidden="true"><circle cx="9" cy="17" r="4" class="pp-bub"/><circle cx="27" cy="14" r="7" class="pp-bub"/><circle cx="55" cy="11" r="11" class="pp-bub"/></svg>
        <span>ciudadanos por localidad</span>
      </div>
      <label class="pp-flag-sel">Detenciones con
        <select id="pp-flag"><option value="">todas</option>${PP_FLAGS.map((f) => `<option value="${f.key}">${esc(f.label.toLowerCase())}</option>`).join("")}</select>
      </label>
      <p class="cd-counter" id="pp-counter"></p>
      <button type="button" class="cd-open-list pp-open-list" id="pp-open-list">Ver detenciones por lugar →</button>
    </div>`);
  legend.select("#pp-on").on("change", function () { F.on = this.checked; render(); });
  legend.select("#pp-flag").on("change", function () { F.flag = this.value; render(); });
  legend.select("#pp-open-list").on("click", () => { active = null; showIndex(); Side.show("propublica"); });

  // ---------- Círculos (tamaño constante en pantalla) ----------
  const svgScale = () => { const r = gPp.node().ownerSVGElement.getBoundingClientRect(); return Math.min(r.width / W, r.height / H) || 1; };
  const rOf = d3.scaleSqrt().domain([0, d3.max(sites(items), (s) => s.n) || 1]).range([0, 26]);

  function renderMarks() {
    const kPx = getK() * svgScale();
    const ss = sites(visible());
    gPp.attr("display", F.on ? null : "none");
    gPp.selectAll("g.pp-node").data(ss, (d) => d.key).join((enter) => {
      const g = enter.append("g").attr("class", "pp-node");
      g.append("circle").attr("class", "pp-bub");
      return g;
    })
      .classed("active", (d) => d.key === active)
      .attr("transform", (d) => `translate(${d.x},${d.y}) scale(${1 / kPx})`)
      .call((g) => g.select("circle").attr("r", (d) => Math.max(3, rOf(d.n))))
      .on("click", (e, d) => { e.stopPropagation(); open(d.key, { fly: false }); })
      .on("mousemove", (e, d) => showTip(e, `<b>${esc(d.nombre)}</b><br>${d.n} ${d.n === 1 ? "ciudadano detenido" : "ciudadanos detenidos"}`
        + ` en ${d.inc.length} ${d.inc.length === 1 ? "detención" : "detenciones distintas"}<br><i>Recuento de ProPublica · clic para ver</i>`))
      .on("mouseleave", hideTip);
    gPp.selectAll("g.pp-node").sort((a, b) => b.n - a.n); // los pequeños encima de los grandes
    gPp.selectAll("g.pp-node.active").raise();
    return ss;
  }

  function render() {
    legend.select(".pp-legend-body").style("display", F.on ? null : "none");
    d3.select("#layer-pp").classed("off", !F.on);
    renderTimeline();
    const vis = visible();
    renderMarks();
    const nCit = d3.sum(vis, citOf);
    const flag = PP_FLAGS.find((f) => f.key === F.flag);
    legend.select("#pp-counter").html(`<b>${nCit} de ${totalCit}</b> ciudadanos${flag ? ` (${esc(flag.label.toLowerCase())})` : ""}
      en ${vis.length} detenciones distintas hasta la fecha elegida. Fuente: ${link(URL_PP, "ProPublica")}, sin nombres en la mayoría de los casos.`);
    if (Side.current === "propublica") active ? showSite(active) : showIndex();
  }

  // ---------- Pista en la línea del tiempo: ciudadanos por mes (barras) ----------
  const tl = d3.select("#tl-pp");
  function renderTimeline() {
    d3.select(tl.node().closest(".tl-lane")).style("display", F.on ? null : "none");
    const byMonth = d3.rollup(items.filter(passes), (v) => d3.sum(v, citOf), (d) => d.month);
    const data = d3.range(TL_MONTHS).map((m) => ({ m, n: byMonth.get(m) || 0 }));
    const max = d3.max(data, (d) => d.n) || 1;
    tl.selectAll("button").data(data).join("button")
      .attr("type", "button").attr("class", "tl-ppbar")
      .classed("future", (d) => d.m > month)
      .classed("empty", (d) => !d.n)
      .attr("aria-label", (d) => `${monthLabel(d.m)}: ${d.n} ciudadanos (ProPublica)`)
      .style("left", (d) => `${((d.m + 0.5) / TL_MONTHS * 100).toFixed(3)}%`)
      .style("height", (d) => `${d.n ? Math.max(2, (d.n / max) * 100) : 0}%`)
      .call(tlData, (d) => ({ m: d.m, fecha: monthLabel(d.m), titulo: `${d.n} ${d.n === 1 ? "ciudadano detenido" : "ciudadanos detenidos"}`, sub: "Recuento ProPublica (sin nombres)", n: d.n }))
      .attr("data-n", (d) => d.n)
      .on("click", (e, d) => { e.stopPropagation(); if (setMonth) setMonth(d.m); });
  }

  // ---------- Panel ----------
  const bindSwitch = () => panel.selectAll(".cd-switch button, .pp-named-go").on("click", function () { Side.show(this.dataset.pane); });
  // Cifra destacada (ProPublica) y recuadro con los ciudadanos con nombre del mapa
  const nSolo = items.filter((d) => d.ciudadanos === 1).length;
  const heroHtml = () => `<div class="pp-hero">
      <b class="pp-hero-n">${totalCit}</b>
      <span class="pp-hero-t"><b>ciudadanos estadounidenses detenidos</b> por agentes de inmigración en ${items.length} detenciones distintas
        (${esc(meta.periodo || "")}), según ${link(URL_PP, "ProPublica")}. Es casi seguro un recuento incompleto: el gobierno no registra estos casos.</span>
    </div>
    <p class="pp-explica"><b>¿Qué es una detención distinta?</b> Cada vez que agentes retuvieron a uno o más ciudadanos en un mismo hecho,
      en un mismo lugar y momento (ProPublica lo llama <i lang="en">incident</i>). Por eso hay menos detenciones que personas:
      en ${nSolo} solo había un ciudadano; en las otras ${items.length - nSolo}, varios a la vez. Por ejemplo, en la redada de Camarillo (California)
      del 10 de julio de 2025 detuvieron a 4. ProPublica solo cuenta una detención si la confirman al menos dos fuentes.</p>
    <div class="pp-named">
      <div class="pp-named-h"><b class="pp-named-n">${named.verified}</b><span><b>ciudadanos con nombre</b>, verificados uno por uno en prensa, ProPublica, ACLU o el informe del Senado${named.n > named.verified ? ` (más ${named.n - named.verified} con ciudadanía disputada, que no se cuenta)` : ""}. En el mapa son los marcadores violeta.</span></div>
      <button type="button" class="pp-named-go" data-pane="ciudadanos">Ver los casos con nombre →</button>
    </div>`;

  function showIndex() {
    const ss = sites(visible());
    const flag = PP_FLAGS.find((f) => f.key === F.flag);
    panel.html(`${heroHtml()}
      <div class="pp-tag pp-tag-c">Recuento de ProPublica por lugar</div>
      <h3>${d3.sum(ss, (s) => s.n)} ciudadanos detenidos en ${ss.length} localidades</h3>
      <p class="caso-intro">${esc((meta.metodo_propublica || "").replace(/^Cada incidente/, "Cada detención"))} Datos de ${link(URL_PP, "ProPublica")} (${esc(meta.periodo || "")}).
        ${flag ? `Filtro: <b>${esc(flag.label.toLowerCase())}</b>.` : ""} Los puntos están en el centro de cada localidad, no en el lugar exacto.</p>
      <ol class="pp-index">${ss.map((s) => `<li><button type="button" data-key="${esc(s.key)}">
        <b class="pp-n">${s.n}</b><span class="t">${esc(s.nombre)}<small>${s.inc.length} ${s.inc.length === 1 ? "detención" : "detenciones distintas"} · última: ${esc(s.inc[0].fecha_texto)}</small></span></button></li>`).join("")}</ol>
      ${ss.length ? "" : '<p class="fu-empty">Ninguna detención con el filtro y la fecha actuales.</p>'}
      ${typeof TrackingICE !== "undefined" ? TrackingICE.sectionHtml("Ciudadanos detenidos") : ""}`);
    bindSwitch();
    panel.selectAll(".pp-index button").on("click", function () { open(this.dataset.key, { fly: true }); });
  }

  const host = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };
  function showSite(key) {
    const s = sites(visible()).find((x) => x.key === key);
    if (!s) { active = null; return showIndex(); }
    panel.html(`<button class="pp-close" aria-label="Volver a la lista">×</button>
      <div class="pp-tag pp-tag-c">Recuento de ProPublica</div>
      <h3>${esc(s.lugares.length > 2 ? s.lugares[0] : s.nombre)}</h3>
      ${s.lugares.length > 2 ? `<p class="pp-also">Incluye: ${esc(s.lugares.slice(1).join(" · "))}</p>` : ""}
      <p class="pp-site-sum"><b>${s.n}</b> ${s.n === 1 ? "ciudadano detenido" : "ciudadanos detenidos"} en ${s.inc.length} ${s.inc.length === 1 ? "detención" : "detenciones distintas"}</p>
      <ol class="pp-incs">${s.inc.map((d) => `<li>
        <div class="pp-inc-h"><span>${esc(d.fecha_texto)}${d.fecha_aproximada ? " (aprox.)" : ""}</span><b>${d.ciudadanos} ${d.ciudadanos === 1 ? "ciudadano" : "ciudadanos"}</b></div>
        ${PP_FLAGS.some((f) => d[f.key] > 0) ? `<div class="pp-chips">${PP_FLAGS.filter((f) => d[f.key] > 0).map((f) => `<span>${esc(f.label)}${d[f.key] > 1 ? ` (${d[f.key]})` : ""}</span>`).join("")}</div>` : ""}
        ${d.descripcion_en ? `<p class="pp-desc" lang="en">${esc(d.descripcion_en)}<small>Texto original de ProPublica (inglés)</small></p>` : ""}
        <div class="pp-src">${d.fuentes.map((u) => link(u, host(u))).join(" · ")}</div>
        ${/Barrio|Varios|estado|Condado|Planta/.test(d.precision) ? `<div class="caso-precision">${esc(d.precision)}</div>` : ""}
      </li>`).join("")}</ol>
      <div class="caso-precision">Punto en el centro de la localidad (${link("https://www.census.gov/geographies/reference-files/time-series/geo/gazetteer-files.html", "Census Gazetteer")}). Fuente de los datos: ${link(URL_PP, "ProPublica")}.</div>`);
    bindSwitch();
    panel.select(".pp-close").on("click", () => { active = null; renderMarks(); showIndex(); });
  }

  function open(key, { fly = false } = {}) {
    active = key;
    onOpen();
    Side.show("propublica");
    showSite(key);
    panel.node().scrollTop = 0;
    renderMarks();
    const s = sites(visible()).find((x) => x.key === key);
    if (fly && s) zoomTo([[s.x - 25, s.y - 16], [s.x + 25, s.y + 16]]);
  }

  Side.onChange((name) => { if (name === "propublica" && !panel.html()) showIndex(); });
  render();
  showIndex();
  window.addEventListener("resize", renderMarks);

  return {
    onZoom: renderMarks,
    setMonth(m) { month = m; render(); },
    close() { if (active) { active = null; renderMarks(); showIndex(); } },
    // Para el buscador: localidades (con el nombre de ProPublica) y abrir una
    places: () => [...d3.group(items, (d) => d.lugar)].map(([lugar, v]) => ({ lugar, n: d3.sum(v, (d) => d.ciudadanos) })),
    openPlace(lugar) {
      const d = items.find((x) => x.lugar === lugar);
      if (!d) return false;
      if (!F.on) { F.on = true; legend.select("#pp-on").property("checked", true); }
      if (d.month > month && setMonth) setMonth(TL_MONTHS - 1);
      if (F.flag && !passes(d)) { F.flag = ""; legend.select("#pp-flag").property("value", ""); }
      render();
      open(`${d.x.toFixed(2)},${d.y.toFixed(2)}`, { fly: true });
      return true;
    },
    total: totalCit,
    switchHtml: (on) => `<div class="cd-switch" role="group" aria-label="Ciudadanos detenidos">
      <button type="button" data-pane="propublica" class="${on === "propublica" ? "on" : ""}">Recuento ProPublica (${totalCit})</button>
      <button type="button" data-pane="ciudadanos" class="${on === "ciudadanos" ? "on" : ""}">Con nombre (${named.verified})</button></div>`,
  };
}
