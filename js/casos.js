// Capa "Casos emblemáticos": 10 casos nacionales (data/Casos_emblematicos_ICE.geojson).
// Estrellas numeradas, panel lateral, hitos en la línea del tiempo, botón "Vista nacional" y recorrido.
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

  let visible = true, active = null, tour = null; // tour = índice en `casos` durante el recorrido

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
    gMarks.selectAll("g.caso-mark").classed("active", (d) => d === active).call(place);
    gExtras.selectAll("g.caso-mark").classed("active", (d) => d.caso === active).call(place);
    gMarks.selectAll("g.caso-mark.active").raise();
    hitos.style("display", visible ? null : "none")
      .selectAll("button").classed("active", (d) => d === active);
  }

  // ---------- Hitos en la línea del tiempo ----------
  // Posición = mes de fecha_inicio + fracción del día, sobre el recorrido del control deslizante (0 … TL_MONTHS-1)
  const posOf = (iso) => {
    const [y, m, d] = String(iso).split("-").map(Number);
    const days = new Date(y, m, 0).getDate();
    return Math.max(0, Math.min(1, (monthIdx(iso) + (d - 1) / days) / (TL_MONTHS - 1)));
  };
  hitos.selectAll("button").data(casos, (d) => d.p.id).join("button")
    .attr("class", "tl-hito")
    .attr("aria-label", (d) => `Caso ${d.orden}: ${d.p.titulo}`)
    .style("left", (d) => `calc(8px + (100% - 16px) * ${posOf(d.p.fecha_inicio)})`)
    .html('<span class="hito-dot"></span>')
    .on("mousemove", (e, d) => showTip(e, `<b>${esc(d.orden)}. ${esc(d.p.titulo)}</b><br>${esc(fechaLarga(d.p.fecha_inicio))}`))
    .on("mouseleave", hideTip)
    .on("click", (e, d) => { e.stopPropagation(); open(d, { fly: true }); });

  // ---------- Panel lateral ----------
  function open(d, { fly = false, flyTo: target = null } = {}) {
    if (!visible) setVisible(true);
    active = d;
    if (tour !== null) tour = casos.indexOf(d);
    if (onOpen) onOpen();
    panel.html(panelHtml(d)).attr("hidden", null);
    d3.selectAll("#fuentes-panel, #videos-panel").classed("front", false); // el caso pasa delante del panel de fuentes
    panel.node().scrollTop = 0;
    panel.select(".pp-close").on("click", close);
    panel.select(".tour-prev").on("click", () => step(-1));
    panel.select(".tour-next").on("click", () => step(1));
    panel.select(".tour-exit").on("click", () => { tour = null; open(d); });
    panel.select(".fu-all:not(.vi-all)").on("click", (e) => { e.preventDefault(); if (fuentesApi) fuentesApi.open(); });
    panel.select(".vi-all").on("click", (e) => { e.preventDefault(); if (videosApi) videosApi.open(); });
    render();
    if (target) flyTo(target);
    else if (fly) flyTo(d);
  }

  function close() {
    active = null; tour = null;
    panel.attr("hidden", true).html("");
    render();
  }

  function flyTo(d) {
    if (d.nacional) return zoomTo(nationalBounds(), 1);
    if (d.inInset) return zoomTo([[inset.x - 10, inset.y - 10], [inset.x + inset.w + 10, inset.y + inset.h + 10]], 0.7);
    zoomTo([[d.x - 25, d.y - 16], [d.x + 25, d.y + 16]]);
  }

  function panelHtml(d) {
    const p = d.p, n = casos.length;
    const extra = (p.lugares_adicionales || []);
    const tourBar = tour === null ? "" : `<div class="tour-bar">
        <button class="tour-prev" ${tour === 0 ? "disabled" : ""}>‹ Anterior</button>
        <span>Recorrido ${tour + 1} / ${n}</span>
        <button class="tour-next" ${tour === n - 1 ? "disabled" : ""}>Siguiente ›</button>
        <button class="tour-exit" aria-label="Salir del recorrido">Salir</button>
      </div>`;
    return `${tourBar}<button class="pp-close" aria-label="Cerrar">×</button>
      <div class="pp-tag caso-tag">Caso emblemático ${esc(d.orden)}</div>
      <h3>${esc(p.titulo)}</h3>
      <div class="caso-meta">
        <div><span>Fecha</span>${esc(p.fecha_texto)}</div>
        <div><span>Lugar</span>${esc(p.lugar)}</div>
        <div><span>Agencia</span>${esc(p.agencia)}</div>
      </div>
      ${p.sin_verificar ? `<div class="pp-warn"><b>⚠ Pendiente de verificar:</b> ${esc(p.sin_verificar)}</div>` : ""}
      ${p.resumen ? `<p class="caso-resumen">${esc(p.resumen)}</p>` : ""}
      ${p.impacto || p.encuestadoras ? `<div class="caso-impacto">
        <h4>Impacto en la opinión pública</h4>
        ${p.impacto ? `<p>${esc(p.impacto)}</p>` : ""}
        ${p.encuestadoras ? `<small>Encuestadoras: ${esc(p.encuestadoras)}</small>` : ""}
      </div>` : ""}
      ${fuentesHtml(p)}
      ${videosApi ? videosApi.casoHtml(p.id) : ""}
      ${p.foto ? `<div class="caso-foto">Foto: ${esc(p.foto)}</div>` : ""}
      <div class="caso-precision">Ubicación aproximada: ${esc(p.precision_geo)}${d.inInset ? " · fuera de la proyección de EE. UU., se muestra en el recuadro" : ""}
        ${extra.map((l) => `<br>Lugar adicional: ${esc(l.lugar)} (${esc(l.precision_geo)})`).join("")}</div>`;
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

  // ---------- Vista nacional y recorrido ----------
  function nationalBounds() {
    const b = path.bounds({ type: "FeatureCollection", features: states });
    if (visible) {
      b[0][0] = Math.min(b[0][0], inset.x); b[0][1] = Math.min(b[0][1], inset.y);
      b[1][0] = Math.max(b[1][0], inset.x + inset.w); b[1][1] = Math.max(b[1][1], inset.y + inset.h);
    }
    return b;
  }

  function step(dir) {
    const i = Math.max(0, Math.min(casos.length - 1, (tour ?? -1) + dir));
    tour = i;
    open(casos[i], { fly: true });
  }

  function setVisible(v) {
    visible = v;
    d3.select("#casos-show").property("checked", v);
    d3.select("#btn-tour").property("disabled", !v);
    if (!v) close(); else render();
  }

  d3.select("#n-casos").text(casos.length);
  d3.select("#casos-show").on("change", function () { setVisible(this.checked); });
  d3.select("#btn-national").on("click", () => zoomTo(nationalBounds(), 1));
  d3.select("#btn-tour").on("click", () => { tour = -1; step(1); });

  render();
  window.addEventListener("resize", render);

  return {
    onZoom() { render(); },
    close() { if (active) close(); },
    openById(id) { const d = casos.find((c) => c.p.id === id); if (d) open(d, { fly: true }); return !!d; },
    titleOf(id) { const d = casos.find((c) => c.p.id === id); return d ? `${d.orden}. ${d.p.titulo}` : ""; },
  };
}
