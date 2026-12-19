// Capa "Casos emblemáticos": 10 casos nacionales (data/Casos_emblematicos_ICE.geojson).
// Marcadores numerados, pestaña "Caso" del panel único, hitos en la línea del tiempo y botón "Vista nacional".
// El recorrido paso a paso está en js/tour.js. Los casos posteriores al mes de la línea del tiempo se atenúan.
// Usa esc(), link(), monthIdx(), fechaLarga() y TL_MONTHS de js/ice.js. map.js la inicia con initCasos().

function initCasos({ data, projection, path, states, gCasos, zoomTo, getK, onOpen, fuentes: fuentesApi = null, videos: videosApi = null }) {
  const panel = d3.select("#caso-panel");
  const hitos = d3.select("#tl-hitos");

  // Recuadro para lo que queda fuera de la proyección Albers USA (El Salvador), como hace la propia proyección
  // con Alaska y Hawái. Va en el Atlántico frente a Georgia: abajo (golfo de México) lo tapa la línea del tiempo.
  const pGA = projection([-79.6, 31.2]);
  const inset = { w: 104, h: 62 };
  inset.x = Math.min(pGA[0] + 6, W - inset.w - 4);
  inset.y = pGA[1] - inset.h / 2;
  const insetCenter = [inset.x + inset.w / 2, inset.y + inset.h / 2 + 6];

  // ---------- Datos ----------
  const casos = data.features.map((f) => {
    const p = f.properties || {};
    const [lon, lat] = f.geometry.coordinates;
    const xy = projection([lon, lat]);
    return {
      p, orden: +p.orden, lon, lat,
      x: xy ? xy[0] : insetCenter[0], y: xy ? xy[1] : insetCenter[1], inInset: !xy,
      nacional: /^nacional/i.test(p.precision_geo || "") || p.estado === "Nacional",
    };
  }).sort((a, b) => a.orden - b.orden);

  // Marcadores secundarios (lugares_adicionales), enlazados a su caso
  const extras = casos.flatMap((c) => (c.p.lugares_adicionales || []).map((l, i) => {
    const xy = projection([+l.lon, +l.lat]);
    return xy && { caso: c, l, key: `${c.p.id}-${i}`, x: xy[0], y: xy[1] };
  }).filter(Boolean));

  let visible = true, active = null, month = TL_MONTHS - 1; // month = mes elegido en la línea del tiempo
  const caseMonth = (d) => monthIdx(d.p.fecha_inicio);
  const isFuture = (d) => caseMonth(d) > month;

  // ---------- Dibujo ----------
  const gInset = gCasos.append("g").attr("class", "caso-inset");
  gInset.append("rect").attr("x", inset.x).attr("y", inset.y).attr("width", inset.w).attr("height", inset.h).attr("rx", 3);
  // Textos con tamaño constante en pantalla (se escalan con 1/k en render)
  gInset.append("text").attr("class", "inset-title").datum({ size: 9, dy: 11 }).text("El Salvador");
  gInset.append("text").attr("class", "inset-note").datum({ size: 7, dy: inset.h - 5 }).text("fuera de escala");

  const gLeaders = gCasos.append("g").attr("class", "caso-leaders");
  const gExtras = gCasos.append("g");
  const gMarks = gCasos.append("g");
  // Marcador de alerta: círculo de 24 px con número y anillo que pulsa (CSS). Tamaño constante en pantalla;
  // el crecimiento al pasar el cursor o seleccionar lo hace el CSS (.caso-body)
  // px de pantalla por unidad del viewBox (el SVG se escala con la ventana, preserveAspectRatio "meet")
  const svgScale = () => { const r = gCasos.node().ownerSVGElement.getBoundingClientRect(); return Math.min(r.width / W, r.height / H) || 1; };
  let kPx = 1; // zoom × escala del SVG = px de pantalla por unidad del mapa; se actualiza en render()
  const place = (sel) => sel.attr("transform", (d) => `translate(${d.dx ?? d.x},${d.dy ?? d.y}) scale(${1 / kPx})`);

  // Separa los marcadores que se solapan en pantalla (p. ej. los casos 7, 8 y 9 en Minneapolis): los reparte
  // en abanico alrededor de su centro y deja una línea fina hasta la ubicación real
  const MIN_SEP = 27; // px de pantalla (círculo de 24 px + margen)
  function declutter(k) {
    const parent = casos.map((_, i) => i);
    const find = (i) => (parent[i] === i ? i : (parent[i] = find(parent[i])));
    for (let i = 0; i < casos.length; i++)
      for (let j = i + 1; j < casos.length; j++)
        if (Math.hypot(casos[i].x - casos[j].x, casos[i].y - casos[j].y) * k < MIN_SEP) parent[find(j)] = find(i);
    const clusters = d3.groups(casos, (_, i) => find(i)).map(([, v]) => v);
    for (const cl of clusters) {
      if (cl.length === 1) { cl[0].dx = cl[0].x; cl[0].dy = cl[0].y; continue; }
      const cx = d3.mean(cl, (d) => d.x), cy = d3.mean(cl, (d) => d.y);
      const r = (MIN_SEP / 2 + 1) / Math.sin(Math.PI / cl.length) / k; // radio en unidades del mapa
      cl.sort((a, b) => a.orden - b.orden).forEach((d, i) => {
        const a = -Math.PI / 2 + (2 * Math.PI * i) / cl.length;
        d.dx = cx + r * Math.cos(a); d.dy = cy + r * Math.sin(a);
      });
    }
    gLeaders.selectAll("line").data(casos.filter((d) => Math.hypot(d.dx - d.x, d.dy - d.y) * k > 1), (d) => d.p.id)
      .join("line").attr("x1", (d) => d.x).attr("y1", (d) => d.y).attr("x2", (d) => d.dx).attr("y2", (d) => d.dy);
    gLeaders.selectAll("circle").data(casos.filter((d) => Math.hypot(d.dx - d.x, d.dy - d.y) * k > 1), (d) => d.p.id)
      .join("circle").attr("cx", (d) => d.x).attr("cy", (d) => d.y).attr("r", 2 / k);
  }

  gExtras.selectAll("g").data(extras, (d) => d.key).join((enter) => {
    const g = enter.append("g").attr("class", "caso-mark caso-extra");
    g.append("g").attr("class", "caso-body").append("circle").attr("class", "caso-dot").attr("r", 7);
    return g;
  })
    .on("click", (e, d) => { e.stopPropagation(); open(d.caso, { flyTo: d }); }) // abre el caso y centra en este lugar
    .on("mousemove", (e, d) => showTip(e, `<b>${esc(d.caso.orden)}. ${esc(d.caso.p.titulo)}</b><br>${esc(d.l.lugar)} · lugar adicional`))
    .on("mouseleave", hideTip);

  gMarks.selectAll("g").data(casos, (d) => d.p.id).join((enter) => {
    const g = enter.append("g").attr("class", "caso-mark");
    g.append("circle").attr("class", "caso-ring").attr("r", 12);
    const body = g.append("g").attr("class", "caso-body");
    body.append("circle").attr("class", "caso-dot").attr("r", 12);
    body.append("text").attr("dy", "0.35em").text((d) => d.orden);
    return g;
  })
    .on("click", (e, d) => { e.stopPropagation(); open(d, { fly: true }); })
    .on("mousemove", (e, d) => showTip(e, `<b>${esc(d.orden)}. ${esc(d.p.titulo)}</b><br>${esc(d.p.fecha_texto)}`))
    .on("mouseleave", hideTip);

  function render() {
    gCasos.attr("display", visible ? null : "none");
    const k = getK();
    kPx = k * svgScale();
    gInset.selectAll("text").attr("x", inset.x + 6 / k)
      .attr("y", (t) => inset.y + (t.dy === 11 ? 11 / k : inset.h - 5 / k)).attr("font-size", (t) => t.size / k);
    declutter(kPx);
    gMarks.selectAll("g.caso-mark").classed("active", (d) => d === active).classed("future", isFuture).call(place);
    gExtras.selectAll("g.caso-mark").classed("active", (d) => d.caso === active).classed("future", (d) => isFuture(d.caso)).call(place);
    gMarks.selectAll("g.caso-mark.active").raise();
    d3.select(hitos.node().closest(".tl-lane")).style("display", visible ? null : "none");
    hitos
      .selectAll("button").classed("active", (d) => d === active).classed("future", isFuture);
    stackHitos();
  }

  // ---------- Hitos en la línea del tiempo ----------
  hitos.selectAll("button").data(casos, (d) => d.p.id).join("button")
    .attr("class", "tl-hito")
    .attr("aria-label", (d) => `Caso ${d.orden}: ${d.p.titulo}`)
    .style("left", (d) => tlLeft(d.p.fecha_inicio))
    .html((d) => `<span class="hito-dot">${d.orden}</span>`)
    .call(tlData, (d) => ({ m: monthIdx(d.p.fecha_inicio), fecha: fechaLarga(d.p.fecha_inicio), titulo: d.p.titulo, sub: `Caso emblemático ${d.orden}` }))
    .on("click", (e, d) => { e.stopPropagation(); open(d, { fly: true }); });

  // Hitos que coinciden en la línea (4·5 y 7·8·9) se apilan hacia arriba en vez de solaparse
  const HITO_PX = 19;
  function stackHitos() {
    const w = hitos.node().clientWidth;
    if (!w) return;
    const placed = [];
    for (const d of casos.slice().sort((a, b) => tlPos(a.p.fecha_inicio) - tlPos(b.p.fecha_inicio))) {
      const x = w * tlPos(d.p.fecha_inicio);
      let lvl = 0;
      while (placed.some((q) => q.lvl === lvl && Math.abs(q.x - x) < HITO_PX)) lvl++;
      placed.push({ x, lvl });
      d.lvl = lvl;
    }
    hitos.selectAll("button").style("--lvl", (d) => d.lvl);
    const tl = d3.select("#timeline").style("--lvls", d3.max(casos, (d) => d.lvl) + 1).node();
    // Altura de la línea del tiempo: la leyenda y la tarjeta del recorrido se colocan encima
    document.body.style.setProperty("--tl-h", `${tl.offsetHeight}px`);
  }

  // ---------- Pestaña "Caso" del panel único ----------
  function open(d, { fly = false, flyTo: target = null, tab = true } = {}) {
    if (!visible) setVisible(true);
    active = d;
    if (onOpen) onOpen();
    history.replaceState(null, "", `#${d.p.id}`);
    panel.html(panelHtml(d));
    if (tab) Side.show("caso");
    panel.node().scrollTop = 0;
    panel.select(".pp-close").on("click", close);
    panel.selectAll(".caso-prev, .caso-next").on("click", function () { open(byKey(this.dataset.id), { fly: true }); });
    panel.select(".caso-all").on("click", close);
    panel.select(".fu-all:not(.vi-all)").on("click", (e) => { e.preventDefault(); if (fuentesApi) fuentesApi.open(); });
    panel.select(".vi-all").on("click", (e) => { e.preventDefault(); if (videosApi) videosApi.open(); });
    render();
    if (target) flyTo(target);
    else if (fly) flyTo(d);
  }

  // Sin caso elegido, la pestaña muestra el índice de los 10 casos
  function close() {
    active = null;
    if (/^#CE-/.test(location.hash)) history.replaceState(null, "", location.pathname + location.search);
    showIndex();
    render();
  }
  function showIndex() {
    panel.html(`<div class="pp-tag caso-tag">Casos emblemáticos</div>
      <h3>Diez casos que marcaron la opinión pública</h3>
      <p class="caso-intro">Elige un caso en el mapa, en la línea del tiempo o en esta lista. También puedes seguir la <b>historia</b> capítulo a capítulo.</p>
      <ol class="caso-index">${casos.map((c) => `<li><button type="button" data-id="${esc(c.p.id)}" class="${isFuture(c) ? "future" : ""}">
        <span class="n">${esc(c.orden)}</span><span class="t">${esc(c.p.titulo)}<small>${esc(c.p.fecha_texto)} · ${esc(c.p.lugar.split(/[,(·]/)[0].trim())}</small></span></button></li>`).join("")}</ol>
      ${typeof TrackingICE !== "undefined" ? TrackingICE.sectionHtml("Casos emblemáticos") : ""}`);
    panel.selectAll(".caso-index button").on("click", function () { open(casos.find((c) => c.p.id === this.dataset.id), { fly: true }); });
  }

  function flyTo(d) {
    if (d.nacional) return zoomTo(nationalBounds(), 1);
    if (d.inInset) return zoomTo([[inset.x - 10, inset.y - 10], [inset.x + inset.w + 10, inset.y + inset.h + 10]], 0.7);
    zoomTo([[d.x - 25, d.y - 16], [d.x + 25, d.y + 16]]);
  }

  function panelHtml(d) {
    const p = d.p;
    const extra = (p.lugares_adicionales || []);
    const i = casos.indexOf(d);
    const nav = `<div class="caso-nav">
        ${i > 0 ? `<button type="button" class="caso-prev" data-id="${esc(casos[i - 1].p.id)}">‹ Caso ${esc(casos[i - 1].orden)}</button>` : "<span></span>"}
        <button type="button" class="caso-all">Todos los casos</button>
        ${i < casos.length - 1 ? `<button type="button" class="caso-next" data-id="${esc(casos[i + 1].p.id)}">Caso ${esc(casos[i + 1].orden)} ›</button>` : "<span></span>"}
      </div>`;
    return `<button class="pp-close" aria-label="Cerrar caso">×</button>
      <div class="pp-tag caso-tag">Caso emblemático ${esc(d.orden)}</div>
      <h3>${esc(p.titulo)}</h3>
      <div class="caso-meta">
        <div><span>Fecha</span>${esc(p.fecha_texto)}</div>
        <div><span>Lugar</span>${esc(p.lugar)}</div>
        <div><span>Agencia</span>${esc(p.agencia)}</div>
      </div>
      ${p.sin_verificar ? `<div class="pp-warn"><b>⚠ Pendiente de verificar:</b> ${esc(p.sin_verificar)}</div>` : ""}
      ${p.resumen ? `<p class="caso-resumen">${linkify(p.resumen, p.enlaces_texto)}</p>` : ""}
      ${p.impacto || (p.encuestadoras && p.encuestadoras.length) ? `<div class="caso-impacto">
        <h4>Impacto en la opinión pública</h4>
        ${p.impacto ? `<p>${linkify(p.impacto, p.enlaces_texto)}</p>` : ""}
        ${p.encuestadoras && p.encuestadoras.length ? `<small>Encuestadoras: ${
          // Cada encuestadora enlaza a su publicación ({nombre, url}); se admite también texto plano
          (Array.isArray(p.encuestadoras) ? p.encuestadoras.map((e) => link(e.url, e.nombre)).join("; ") : esc(p.encuestadoras))}</small>` : ""}
      </div>` : ""}
      ${fuentesHtml(p)}
      ${videosApi ? videosApi.casoHtml(p.id) : ""}
      ${typeof OrgDH !== "undefined" ? OrgDH.sectionHtml("caso", p.id) : ""}
      ${typeof PapersICE !== "undefined" ? PapersICE.sectionHtml(p.id) : ""}
      ${typeof TrackingICE !== "undefined" ? TrackingICE.sectionHtml("Casos emblemáticos") : ""}
      ${p.foto ? `<div class="caso-foto">Foto: ${esc(p.foto)}</div>` : ""}
      <div class="caso-precision">Ubicación aproximada: ${esc(p.precision_geo)}${d.inInset ? " · fuera de la proyección de EE. UU., se muestra en el recuadro" : ""}
        ${extra.map((l) => `<br>Lugar adicional: ${esc(l.lugar)} (${esc(l.precision_geo)})`).join("")}</div>
      ${nav}`;
  }

  // "Fuentes del caso": primero las propias (campo fuentes) y luego las del JSON general (fuentes_ids),
  // sin repetir una URL que ya haya salido. Mismo formato que el panel general (fuentesApi.itemHtml)
  function fuentesHtml(p) {
    const key = (u) => String(u || "").trim().toLowerCase().replace(/^https?:\/\/(www\.)?/, "").replace(/\/+$/, "");
    const seen = new Set();
    const items = [];
    for (const f of p.fuentes || []) {
      if (!f || !(f.url || f.nombre)) continue;
      if (f.url && seen.has(key(f.url))) continue;
      if (f.url) seen.add(key(f.url));
      items.push(fuentesApi ? fuentesApi.itemHtml({ titulo: f.nombre || f.url, url: f.url }, { chips: false })
        : `<li>${link(f.url, f.nombre || f.url)}</li>`);
    }
    for (const id of p.fuentes_ids || []) {
      const f = fuentesApi && fuentesApi.byId.get(id);
      if (!f || (f.url && seen.has(key(f.url)))) continue;
      if (f.url) seen.add(key(f.url));
      items.push(fuentesApi.itemHtml(f, { chips: false }));
    }
    if (!items.length && !fuentesApi) return "";
    return `<div class="caso-fuentes-sec">
        <h4>Fuentes del caso</h4>
        ${items.length ? `<ul class="fu-list">${items.join("")}</ul>` : '<p class="fu-empty">Sin fuentes registradas.</p>'}
        ${fuentesApi ? '<a href="#" class="fu-all">Ver todas las fuentes</a>' : ""}
      </div>`;
  }

  // ---------- Vista nacional ----------
  function nationalBounds() {
    const b = path.bounds({ type: "FeatureCollection", features: states });
    if (visible) {
      b[0][0] = Math.min(b[0][0], inset.x); b[0][1] = Math.min(b[0][1], inset.y);
      b[1][0] = Math.max(b[1][0], inset.x + inset.w); b[1][1] = Math.max(b[1][1], inset.y + inset.h);
    }
    return b;
  }

  function setVisible(v) {
    visible = v;
    d3.select("#casos-on").property("checked", v);
    d3.select("#layer-casos").classed("off", !v);
    if (!v) close(); else render();
  }
  d3.select("#casos-on").on("change", function () { setVisible(this.checked); });

  // Encuadre de varios casos (para el recorrido); el recuadro de El Salvador y los casos "nacionales" amplían a todo el país
  function boundsOf(ids) {
    const sel = casos.filter((c) => ids.includes(c.p.id) || ids.includes(c.orden));
    if (!sel.length || sel.some((c) => c.nacional)) return nationalBounds();
    const pts = sel.flatMap((c) => (c.inInset ? [[inset.x, inset.y], [inset.x + inset.w, inset.y + inset.h]] : [[c.x, c.y]]));
    const [x0, x1] = d3.extent(pts, (q) => q[0]), [y0, y1] = d3.extent(pts, (q) => q[1]);
    const padX = Math.max(60, (x1 - x0) * 0.15), padY = Math.max(40, (y1 - y0) * 0.15);
    return [[x0 - padX, y0 - padY], [x1 + padX, y1 + padY]];
  }

  d3.select("#btn-national").on("click", () => zoomTo(nationalBounds(), 1));

  showIndex();
  render();
  window.addEventListener("resize", render);

  const byKey = (id) => casos.find((c) => c.p.id === id || c.orden === id);
  return {
    onZoom() { render(); },
    close() { if (active) close(); },
    openById(id, opts = { fly: true }) { const d = byKey(id); if (d) open(d, opts); return !!d; },
    titleOf(id) { const d = byKey(id); return d ? `${d.orden}. ${d.p.titulo}` : ""; },
    setMonth(m) { month = m; render(); if (!active) showIndex(); },
    months: () => [...new Set(casos.map(caseMonth))].sort((a, b) => a - b),
    count: () => casos.filter((c) => !isFuture(c)).length,
    total: casos.length,
    boundsOf, nationalBounds,
    get active() { return active && active.p.id; },
  };
}
