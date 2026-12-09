// Capa "Ciudadanos detenidos" (data/Ciudadanos_detenidos_ICE.geojson): ciudadanos estadounidenses detenidos por
// ICE y otras agencias del DHS. Marcadores pequeños con borde según `verificacion`, aro para los deportados,
// agrupación (clusters) cuando se solapan en pantalla, pestaña "Ciudadanos" del panel, puntos en la línea del
// tiempo y bloque propio en la leyenda (encender/apagar, filtros y contador).
// Usa esc(), link(), monthIdx(), fechaLarga() y TL_MONTHS de js/ice.js. map.js la inicia con initCiudadanos().

const CD_VERIF = [
  { key: "v2",  value: "Verificado (2 o más fuentes)",                      label: "Verificado (2 o más fuentes)",  cls: "cd-v2" },
  { key: "v1",  value: "Verificado (1 fuente oficial o de investigación)",  label: "Verificado (1 fuente)",         cls: "cd-v1" },
  { key: "par", value: "Parcial (las fuentes difieren en algún dato)",      label: "Parcial (fuentes difieren)",    cls: "cd-par" },
  { key: "nv",  value: "No verificado (ciudadanía disputada)",              label: "No verificado (ciudadanía disputada)", cls: "cd-nv" },
];
const CD_PROPUBLICA = "https://projects.propublica.org/american-citizens-detained-dhs-civil-rights/";

function initCiudadanos({ data, projection, gCd, zoomTo, getK, getMonth, setMonth, onOpen = () => {}, switchHtml = () => "" }) {
  const panel = d3.select("#cd-panel");
  const legend = d3.select("#legend-cd");
  const tlRow = d3.select("#tl-cd");

  // ---------- Datos ----------
  const verifOf = (v) => CD_VERIF.find((x) => x.value === v) || CD_VERIF[3];
  const items = data.features.map((f) => {
    const p = f.properties || {};
    const xy = f.geometry && projection(f.geometry.coordinates);
    if (!xy) return null;
    const verif = verifOf(p.verificacion);
    return {
      p, id: p.id, orden: +p.orden, x: xy[0], y: xy[1], verif,
      deportado: /^sí/i.test(String(p.deportado || "").trim()),
      month: monthIdx(p.fecha_inicio),
    };
  }).filter(Boolean).sort((a, b) => a.orden - b.orden);
  const byId = new Map(items.map((d) => [d.id, d]));

  // ---------- Estado y filtros ----------
  // Por defecto se ve todo: todas las verificaciones marcadas y "Solo deportados" sin marcar
  const F = { on: true, soloDeportados: false, verif: new Set(CD_VERIF.map((v) => v.key)) };
  let month = getMonth ? getMonth() : TL_MONTHS - 1;
  let active = null;
  const passesFilters = (d) => F.verif.has(d.verif.key) && (!F.soloDeportados || d.deportado);
  const visibleItems = () => (F.on ? items.filter((d) => passesFilters(d) && d.month <= month) : []);
  // Totales de ciudadanos: no cuentan el caso con ciudadanía disputada
  const countVerified = (arr) => arr.filter((d) => d.verif.key !== "nv").length;

  // ---------- Leyenda: encender/apagar, símbolos, filtros y contador ----------
  // Símbolos en dos columnas (texto completo en el title); filtros en un desplegable para no tapar el mapa
  const sym = (svg, short, full) => `<div class="cd-sym" title="${esc(full)}"><svg width="20" height="18" aria-hidden="true">${svg}</svg>${short}</div>`;
  legend.html(`
    <label class="layer-h"><input type="checkbox" id="cd-on" class="switch" checked><b class="ic ic-cd">${items.length}</b>
      <span>Ciudadanos con nombre<small>${countVerified(items)} verificados · con ficha propia</small></span></label>
    <div class="cd-legend-body layer-b">
      <div class="cd-syms">
        ${sym('<circle cx="10" cy="9" r="5" class="cd-dot cd-v2"/>', "2+ fuentes", "Verificado con 2 o más fuentes: borde sólido")}
        ${sym('<circle cx="10" cy="9" r="5" class="cd-dot cd-v1"/>', "1 fuente", "Verificado con 1 fuente oficial o de investigación: borde punteado")}
        ${sym('<circle cx="9" cy="10" r="5" class="cd-dot cd-par"/><text x="15" y="7" class="cd-flag">!</text>', "Parcial", "Parcial, las fuentes difieren en algún dato: borde punteado y signo «!»")}
        ${sym('<circle cx="10" cy="9" r="5" class="cd-dot cd-nv"/><text x="10" y="9" dy="0.35em" class="cd-q">?</text>', "No verificado", "Ciudadanía no verificada (las fuentes se contradicen): marcador gris con «?». No se cuenta en los totales")}
        ${sym('<circle cx="10" cy="9" r="8" class="cd-ring"/><circle cx="10" cy="9" r="5" class="cd-dot cd-v2"/>', "Deportado", "Aro exterior: la persona fue deportada")}
        ${sym('<circle cx="10" cy="9" r="8" class="cd-cluster"/><text x="10" y="9" dy="0.35em" class="cd-count">3</text>', "Grupo", "Casos cercanos agrupados: clic para acercar")}
      </div>
      <details class="cd-filters-box"><summary>Filtros</summary>
        <div class="cd-filters">
          <label class="chk"><input type="checkbox" id="cd-solo-dep"> Solo deportados</label>
          ${CD_VERIF.map((v) => `<label class="chk"><input type="checkbox" class="cd-verif" data-key="${v.key}" checked> ${esc(v.label)}
            (${items.filter((d) => d.verif.key === v.key).length})</label>`).join("")}
        </div>
      </details>
      <p class="cd-counter" id="cd-counter"></p>
      <button type="button" class="cd-open-list" id="cd-open-list">Ver lista de casos →</button>
    </div>`);
  legend.select("#cd-open-list").on("click", () => { if (active) close(); Side.show("ciudadanos"); });
  legend.select("#cd-on").on("change", function () { F.on = this.checked; render(); });
  legend.select("#cd-solo-dep").on("change", function () { F.soloDeportados = this.checked; render(); });
  legend.selectAll(".cd-verif").on("change", function () {
    this.checked ? F.verif.add(this.dataset.key) : F.verif.delete(this.dataset.key); render();
  });

  // ---------- Marcadores y clusters ----------
  // Tamaño constante en pantalla: kPx = zoom × escala del SVG (px de pantalla por unidad del mapa)
  const svgScale = () => { const r = gCd.node().ownerSVGElement.getBoundingClientRect(); return Math.min(r.width / W, r.height / H) || 1; };
  let kPx = 1;
  const CLUSTER_PX = 18; // dos casos a menos de 18 px en pantalla se agrupan
  const SPREAD_K = 20;   // con este zoom o más, los grupos que no se separan ni con el zoom máximo se abren en abanico
  // ¿El grupo sigue junto aun con el zoom máximo (60)? (p. ej. CD-12/CD-13, a unos cientos de metros)
  const inseparable = (ms) => d3.max(ms, (a) => d3.max(ms, (b) => Math.hypot(a.x - b.x, a.y - b.y))) * 60 * svgScale() < CLUSTER_PX;

  function clusterize(vis) {
    const clusters = [];
    for (const d of vis) {
      const c = clusters.find((c) => Math.hypot(c.seed.x - d.x, c.seed.y - d.y) * kPx < CLUSTER_PX);
      if (c) c.members.push(d); else clusters.push({ seed: d, members: [d] });
    }
    return clusters.flatMap((c) => {
      const ms = c.members;
      if (ms.length === 1) return [{ key: ms[0].id, single: ms[0], x: ms[0].x, y: ms[0].y, ox: 0, oy: 0 }];
      const cx = d3.mean(ms, (m) => m.x), cy = d3.mean(ms, (m) => m.y);
      if (getK() >= SPREAD_K && inseparable(ms)) {
        // Abanico alrededor del centro (offset en px de pantalla); cada marcador lleva una línea a su punto real
        const r = Math.max(11, 7 / Math.sin(Math.PI / ms.length));
        return ms.map((m, i) => {
          const a = -Math.PI / 2 + (2 * Math.PI * i) / ms.length;
          return { key: m.id, single: m, x: m.x, y: m.y,
            ox: (cx - m.x) * kPx + r * Math.cos(a), oy: (cy - m.y) * kPx + r * Math.sin(a) };
        });
      }
      return [{ key: ms.map((m) => m.id).join("|"), members: ms, x: cx, y: cy }];
    });
  }

  // render(): todo (filtros, fecha, contador, línea del tiempo y lista del panel); renderMarks(): solo el mapa (zoom)
  function render() {
    legend.select(".cd-legend-body").style("display", F.on ? null : "none");
    d3.select("#layer-cd").classed("off", !F.on);
    const vis = renderMarks();
    // Contador de la leyenda: casos visibles cuya verificación no es "No verificado"
    legend.select("#cd-open-list").text(`Ver lista de casos (${vis.length}) →`);
    legend.select("#cd-counter").html(`Ciudadanos detenidos con nombre: <b>${countVerified(vis)} verificados</b>
      (de 519 documentados por ${link(CD_PROPUBLICA, "ProPublica")} hasta el 21 oct 2026)`);
    renderTimeline();
    if (!active) showIndex();
  }

  function renderMarks() {
    kPx = getK() * svgScale();
    const vis = visibleItems();
    gCd.attr("display", F.on ? null : "none");

    gCd.selectAll("g.cd-node").data(clusterize(vis), (d) => d.key).join((enter) => {
      const g = enter.append("g").attr("class", "cd-node");
      g.filter((d) => d.members).call((c) => {
        c.classed("is-cluster", true);
        c.append("circle").attr("class", "cd-cluster").attr("r", 10);
        c.append("text").attr("class", "cd-count").attr("dy", "0.35em").text((d) => d.members.length);
      });
      g.filter((d) => d.single).call((s) => {
        s.append("line").attr("class", "cd-leader");
        s.filter((d) => d.single.deportado).append("circle").attr("class", "cd-ring").attr("r", 8.5);
        s.append("circle").attr("class", (d) => `cd-dot ${d.single.verif.cls}`).attr("r", 5);
        s.filter((d) => d.single.verif.key === "par").append("text").attr("class", "cd-flag").attr("x", 5).attr("y", -4).text("!");
        s.filter((d) => d.single.verif.key === "nv").append("text").attr("class", "cd-q").attr("dy", "0.35em").text("?");
      });
      return g;
    })
      .classed("active", (d) => d.single && d.single === active)
      .attr("transform", (d) => `translate(${d.x},${d.y}) scale(${1 / kPx}) translate(${d.ox || 0},${d.oy || 0})`
        + (d.single && d.single === active ? " scale(1.4)" : ""))
      .call((g) => g.select(".cd-leader").attr("x1", 0).attr("y1", 0)
        .attr("x2", (d) => -(d.ox || 0) / (d.single === active ? 1.4 : 1)).attr("y2", (d) => -(d.oy || 0) / (d.single === active ? 1.4 : 1)))
      .on("click", (e, d) => { e.stopPropagation(); d.single ? open(d.single, { fly: true }) : openCluster(d); })
      .on("mousemove", (e, d) => showTip(e, d.single ? tipOf(d.single)
        : `<b>${d.members.length} ciudadanos detenidos</b><br>${esc(d.members.slice(0, 4).map((m) => m.p.titulo).join(" · "))}${d.members.length > 4 ? " · …" : ""}<br><i>Clic para acercar</i>`))
      .on("mouseleave", hideTip);
    gCd.selectAll("g.cd-node.active").raise();
    return vis;
  }

  const tipOf = (d) => `<b>${esc(d.p.titulo)}</b><br>${esc(d.p.fecha_texto)} · ${esc(d.p.lugar)}`
    + (d.verif.key === "nv" ? "<br><i>Ciudadanía no verificada</i>" : "") + (d.deportado ? "<br>Deportado" : "");

  // Clic en un grupo: acerca el mapa hasta separarlo (los inseparables se abren en abanico al llegar al zoom alto)
  function openCluster(c) {
    const [x0, x1] = d3.extent(c.members, (m) => m.x), [y0, y1] = d3.extent(c.members, (m) => m.y);
    if (inseparable(c.members)) {
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, h = 10;
      return zoomTo([[cx - h * 1.6, cy - h], [cx + h * 1.6, cy + h]]); // zoom ≈ 26 (> SPREAD_K): se abre el abanico
    }
    const pad = Math.max(4, (x1 - x0) * 0.25, (y1 - y0) * 0.25);
    zoomTo([[x0 - pad, y0 - pad], [x1 + pad, y1 + pad]], 0.8);
  }

  // ---------- Puntos en la línea del tiempo ----------
  const posOf = (iso) => {
    const [y, m, d] = String(iso).split("-").map(Number);
    const days = new Date(y, m, 0).getDate();
    return Math.max(0, Math.min(1, (monthIdx(iso) + (d - 1) / days) / (TL_MONTHS - 1)));
  };
  function renderTimeline() {
    tlRow.style("display", F.on ? null : "none");
    tlRow.selectAll("button").data(F.on ? items.filter(passesFilters) : [], (d) => d.id).join("button")
      .attr("type", "button")
      .attr("class", (d) => `tl-cd ${d.verif.cls}`)
      .classed("dep", (d) => d.deportado)
      .classed("future", (d) => d.month > month)
      .classed("active", (d) => d === active)
      .attr("aria-label", (d) => `${d.p.titulo}, ${d.p.fecha_texto}`)
      .style("left", (d) => `calc(8px + (100% - 16px) * ${posOf(d.p.fecha_inicio)})`)
      .on("mousemove", (e, d) => showTip(e, `<b>${esc(d.p.titulo)}</b><br>${esc(fechaLarga(d.p.fecha_inicio))}`))
      .on("mouseleave", hideTip)
      .on("click", (e, d) => { e.stopPropagation(); open(d, { fly: true }); });
    // La línea del tiempo cambió de alto: la leyenda y el recorrido se colocan encima
    const tl = document.getElementById("timeline");
    if (tl) document.body.style.setProperty("--tl-h", `${tl.offsetHeight}px`);
  }

  // ---------- Pestaña "Ciudadanos" del panel ----------
  function open(d, { fly = false } = {}) {
    if (!F.on) { F.on = true; legend.select("#cd-on").property("checked", true); }
    // Si el caso queda oculto por los filtros o por la fecha, se quitan los filtros o se mueve la fecha a su mes
    if (!passesFilters(d)) {
      F.soloDeportados = false; F.verif = new Set(CD_VERIF.map((v) => v.key));
      legend.select("#cd-solo-dep").property("checked", false);
      legend.selectAll(".cd-verif").property("checked", true);
    }
    if (d.month > month && setMonth) setMonth(d.month); // avisa a todas las capas (llama a setMonth de esta)
    active = d;
    onOpen();
    history.replaceState(null, "", `#${d.id}`);
    panel.html(panelHtml(d));
    Side.show("ciudadanos");
    panel.node().scrollTop = 0;
    panel.select(".pp-close").on("click", close);
    panel.select(".cd-see-note").on("click", (e) => {
      e.preventDefault();
      const n = panel.select(".cd-nota").node();
      if (n) { n.scrollIntoView({ block: "center", behavior: "smooth" }); n.classList.add("flash"); setTimeout(() => n.classList.remove("flash"), 1600); }
    });
    panel.selectAll(".cd-prev, .cd-next").on("click", function () { open(byId.get(this.dataset.id), { fly: true }); });
    panel.select(".cd-all").on("click", close);
    render();
    if (fly) zoomTo([[d.x - 25, d.y - 16], [d.x + 25, d.y + 16]]);
  }

  const clearHash = () => { if (/^#CD-/.test(location.hash)) history.replaceState(null, "", location.pathname + location.search); };
  function close() { active = null; clearHash(); render(); }

  function closeQuiet() { active = null; clearHash(); renderMarks(); renderTimeline(); showIndex(); }

  // Sin caso elegido: introducción, contador y lista cronológica (o los casos de un grupo que no se separa)
  function showIndex(list = null) {
    const vis = list || visibleItems();
    panel.html(`${list ? "" : switchHtml()}<div class="pp-tag cd-tag">Ciudadanos detenidos</div>
      <h3>${list ? `${list.length} casos en el mismo punto` : "Ciudadanos estadounidenses detenidos por ICE y el DHS"}</h3>
      ${list ? "" : `<p class="caso-intro">Casos con nombre verificados en prensa, ProPublica, ACLU o el informe del Senado. No es un conteo completo:
        ${link(CD_PROPUBLICA, "ProPublica")} documenta 519 casos hasta el 21 oct 2026 (en «Recuento ProPublica»). Elige un caso en el mapa, en la línea del tiempo o en esta lista.</p>
        <p class="cd-index-count">${countVerified(vis)} verificados visibles${vis.some((d) => d.verif.key === "nv") ? " · 1 caso con ciudadanía disputada (no se cuenta)" : ""}</p>`}
      <ol class="cd-index">${vis.map((d) => `<li><button type="button" data-id="${esc(d.id)}">
        <svg width="20" height="20" aria-hidden="true">${d.deportado ? '<circle cx="10" cy="10" r="8.5" class="cd-ring"/>' : ""}<circle cx="10" cy="10" r="5" class="cd-dot ${d.verif.cls}"/>${d.verif.key === "nv" ? '<text x="10" y="10" dy="0.35em" class="cd-q">?</text>' : ""}${d.verif.key === "par" ? '<text x="15" y="6" class="cd-flag">!</text>' : ""}</svg>
        <span class="t">${esc(d.p.titulo)}<small>${esc(d.p.fecha_texto)} · ${esc(d.p.lugar)}, ${esc(d.p.estado)}</small></span></button></li>`).join("")}</ol>
      ${vis.length ? "" : '<p class="fu-empty">Ningún caso con los filtros y la fecha actuales.</p>'}`);
    panel.selectAll(".cd-index button").on("click", function () { open(byId.get(this.dataset.id), { fly: true }); });
    panel.selectAll(".cd-switch button").on("click", function () { Side.show(this.dataset.pane); });
  }

  function panelHtml(d) {
    const p = d.p;
    const i = items.indexOf(d);
    const dep = [p.deportado, p.destino && String(p.destino).trim() ? `a ${p.destino}` : ""].filter(Boolean).join(" ");
    const fuentes = (p.fuentes || []).filter((f) => f && (f.url || f.nombre));
    return `${d.verif.key === "nv" ? `<div class="cd-alert" role="alert"><b>Ciudadanía no verificada:</b> las fuentes se contradicen. <a href="#" class="cd-see-note">Ver nota.</a></div>` : ""}
      <button class="pp-close" aria-label="Cerrar caso">×</button>
      <div class="pp-tag cd-tag">Ciudadano detenido · ${esc(p.id)}</div>
      <h3>${esc(p.titulo)}</h3>
      <div class="caso-meta">
        <div><span>Fecha</span>${esc(p.fecha_texto)}</div>
        <div><span>Lugar</span>${esc(p.lugar)}</div>
        <div><span>Estado</span>${esc(p.estado)}</div>
        <div><span>Agencia</span>${esc(p.agencia)}</div>
      </div>
      ${p.resumen ? `<p class="caso-resumen">${esc(p.resumen)}</p>` : ""}
      <div class="cd-facts">
        <div><span>Duración</span>${esc(p.duracion || "—")}</div>
        <div><span>Resultado</span>${esc(p.resultado || "—")}</div>
        <div class="${d.deportado ? "dep" : ""}"><span>Deportado</span>${esc(dep || "—")}</div>
      </div>
      ${p.ciudadania ? `<div class="cd-row"><span>Ciudadanía</span>${esc(p.ciudadania)}</div>` : ""}
      <div class="cd-verif-sec">
        <span class="cd-badge ${d.verif.cls}">${esc(p.verificacion)}</span>
        ${p.nota ? `<p class="cd-nota">${esc(p.nota)}</p>` : ""}
      </div>
      <div class="caso-fuentes-sec">
        <h4>Fuentes</h4>
        ${fuentes.length ? `<ul class="cd-fuentes">${fuentes.map((f) => `<li>${link(f.url, f.nombre || f.url)}</li>`).join("")}</ul>` : '<p class="fu-empty">Sin fuentes registradas.</p>'}
      </div>
      <div class="caso-precision">Ubicación aproximada: ${esc(p.precision_geo)}</div>
      <div class="caso-nav cd-nav">
        ${i > 0 ? `<button type="button" class="cd-prev" data-id="${esc(items[i - 1].id)}">‹ ${esc(items[i - 1].id)}</button>` : "<span></span>"}
        <button type="button" class="cd-all caso-all">Todos los casos</button>
        ${i < items.length - 1 ? `<button type="button" class="cd-next" data-id="${esc(items[i + 1].id)}">${esc(items[i + 1].id)} ›</button>` : "<span></span>"}
      </div>`;
  }

  render();
  window.addEventListener("resize", renderMarks);

  return {
    onZoom: renderMarks,
    close() { if (active) closeQuiet(); },
    refreshIndex() { if (!active) showIndex(); },
    setMonth(m) { month = m; render(); },
    openById(id) { const d = byId.get(id); if (d) open(d, { fly: true }); return !!d; },
    get active() { return active && active.id; },
  };
}
