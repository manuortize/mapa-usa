// Capa "Muertes vinculadas a ICE" (data/Muertes_operativos_ICE.geojson, casos con nombre o descripción) e
// infografía de cifras por fuente (data/Muertes_totales_por_fuente.json). Tres categorías con forma y color propios,
// borde según `verificacion`, aro para ciudadanos de EE. UU., clusters, pista en la línea del tiempo, panel con
// selector "Mapa | Infografía" (pane "muertes") y botón "Muertes" en la barra superior.
// Las cifras por fuente no se suman (no hay un total oficial único). Sí se cuentan los casos con nombre del archivo
// del mapa (resumen "Casos en este mapa", summaryHtml), dejando claro que no es el total de muertes.
// Usa esc(), link(), monthIdx(), fechaLarga(), monthLabel() y TL_MONTHS de js/ice.js, y Side de js/layout.js.

const MU_CATS = [
  { key: "da", value: "Disparos de agentes de inmigración", label: "Disparos de agentes de inmigración", cls: "mu-da", shape: "circle", r: 6 },
  { key: "om", value: "Otras muertes durante operativos", label: "Otras muertes durante operativos", cls: "mu-om", shape: "diamond", r: 6.5 },
  { key: "cu", value: "Muertes bajo custodia de ICE", label: "Muertes bajo custodia de ICE", cls: "mu-cu", shape: "circle", r: 4.2 },
];
const MU_VERIF = [
  { key: "v2", value: "Verificado (2 o más fuentes)", label: "Verificado (2 o más fuentes)", short: "2+ fuentes", cls: "muv-v2" },
  { key: "v1", value: "Verificado (1 fuente oficial o de investigación)", label: "Verificado (1 fuente)", short: "1 fuente", cls: "muv-v1" },
  { key: "par", value: "Parcial (las fuentes difieren en algún dato)", label: "Parcial (las fuentes difieren)", short: "Parcial", cls: "muv-par" },
  { key: "pen", value: "Pendiente (solo lista secundaria; falta cotejar comunicado de ICE)", label: "Pendiente (falta cotejar con ICE)", short: "Pendiente", cls: "muv-pen" },
];
const muCatOf = (v) => MU_CATS.find((c) => String(v || "").startsWith(c.value)) || MU_CATS[2];
const muVerifOf = (v) => MU_VERIF.find((x) => x.value === v) || MU_VERIF[3];

// Marcador como texto SVG (leyenda, listas, línea del tiempo de la infografía), centrado en (cx, cy)
function muSvg(cat, verif, cit, cx = 10, cy = 10, scale = 1) {
  const r = cat.r * scale;
  const shape = cat.shape === "diamond"
    ? `<path d="M${cx},${cy - r * 1.25}L${cx + r * 1.25},${cy}L${cx},${cy + r * 1.25}L${cx - r * 1.25},${cy}Z" class="mu-shape ${cat.cls} ${verif.cls}"/>`
    : `<circle cx="${cx}" cy="${cy}" r="${r}" class="mu-shape ${cat.cls} ${verif.cls}"/>`;
  return (cit ? `<circle cx="${cx}" cy="${cy}" r="${r * (cat.shape === "diamond" ? 1.25 : 1) + 3.2}" class="mu-ring ${cat.cls}"/>` : "")
    + shape
    + (verif.key === "par" ? `<text x="${cx + r + 1}" y="${cy - r + 1}" class="mu-flag">!</text>` : "")
    + (verif.key === "pen" ? `<text x="${cx}" y="${cy}" dy="0.35em" class="mu-q ${cat.cls}" font-size="${Math.max(7, r * 1.6)}">?</text>` : "");
}

function initMuertes({ data, totales, projection, path, states, gMu, zoomTo, getK, getMonth, setMonth, onOpen = () => {} }) {
  const panel = d3.select("#mu-panel");
  const legend = d3.select("#legend-mu");
  const tlRow = d3.select("#tl-mu");
  const meta = data.metadata || {};

  // ---------- Recuadros "fuera de escala" para los casos fuera de Albers USA ----------
  // Saipán (Islas Marianas del Norte) a la derecha de Hawái; Puerto Rico a la derecha de Miami
  const hi = states.find((s) => s.id === "15");
  const hb = hi ? path.bounds(hi) : [[300, 500], [380, 560]];
  const pMiami = projection([-80.19, 25.76]) || [880, 545];
  const INSETS = [
    { code: "MP", label: "Saipán (MP)", nombre: "Saipán", w: 70, h: 44, x: hb[1][0] + 10, y: (hb[0][1] + hb[1][1]) / 2 - 22 },
    { code: "PR", label: "Puerto Rico", nombre: "Puerto Rico", w: 70, h: 44, x: Math.min(pMiami[0] + 22, W - 74), y: pMiami[1] - 62 },
  ];
  INSETS.forEach((b) => {
    b.center = [b.x + b.w / 2, b.y + b.h / 2 + 5];
    b.g = gMu.append("g").attr("class", "caso-inset mu-inset").attr("display", "none");
    b.g.append("rect").attr("x", b.x).attr("y", b.y).attr("width", b.w).attr("height", b.h).attr("rx", 3);
    b.g.append("text").attr("class", "inset-title").datum({ size: 8.5, top: true }).text(b.label);
    b.g.append("text").attr("class", "inset-note").datum({ size: 6.5, top: false }).text("fuera de escala");
  });
  const insetOf = (p) => INSETS.find((b) => b.code === String(p.estado || "").trim()) || INSETS[0];

  // ---------- Datos ----------
  const items = data.features.map((f) => {
    const p = f.properties || {};
    const xy = f.geometry && projection(f.geometry.coordinates);
    const box = xy ? null : insetOf(p);
    return {
      p, id: p.id, orden: +p.orden, cat: muCatOf(p.categoria), verif: muVerifOf(p.verificacion),
      cit: String(p.ciudadano_eeuu || "").trim().toLowerCase() === "sí",
      x: xy ? xy[0] : box.center[0], y: xy ? xy[1] : box.center[1], inInset: !xy, box,
      month: monthIdx(p.fecha_inicio), date: new Date(`${p.fecha_inicio}T12:00:00`),
    };
  }).sort((a, b) => a.orden - b.orden);
  const byId = new Map(items.map((d) => [d.id, d]));
  const insetItems = items.filter((d) => d.inInset);

  // ---------- Estado ----------
  // Todas las categorías y verificaciones marcadas; "Solo ciudadanos" sin marcar (si no, solo se verían 4 casos)
  const F = { on: false, cats: new Set(MU_CATS.map((c) => c.key)), verif: new Set(MU_VERIF.map((v) => v.key)), soloCit: false };
  let month = getMonth ? getMonth() : TL_MONTHS - 1;
  let active = null;
  const passes = (d) => F.cats.has(d.cat.key) && F.verif.has(d.verif.key) && (!F.soloCit || d.cit);
  const visible = () => (F.on ? items.filter((d) => passes(d) && d.month <= month) : []);

  // ---------- Leyenda (sección del panel de capas) ----------
  const sym = (cat, verif, cit, label, title = label) => `<div class="mu-sym" title="${esc(title)}"><svg width="22" height="20" aria-hidden="true">${muSvg(cat, verif, cit, 11, 10)}</svg>${esc(label)}</div>`;
  const nOf = (pred) => items.filter(pred).length;
  legend.html(`
    <label class="layer-h"><input type="checkbox" id="mu-on" class="switch"><b class="ic ic-mu">${items.length}</b>
      <span>Muertes vinculadas a ICE<small>Casos con nombre o descripción · 3 categorías</small></span></label>
    <div class="mu-legend-body layer-b">
      <div class="mu-cats">${MU_CATS.map((c) => sym(c, MU_VERIF[0], false, `${c.label} (${nOf((d) => d.cat === c)})`)).join("")}</div>
      <div class="cd-syms mu-syms">
        ${sym(MU_CATS[2], MU_VERIF[0], false, "2+ fuentes", "Verificado con 2 o más fuentes: borde sólido")}
        ${sym(MU_CATS[2], MU_VERIF[1], false, "1 fuente", "Verificado con 1 fuente oficial o de investigación: borde punteado")}
        ${sym(MU_CATS[2], MU_VERIF[2], false, "Parcial", "Parcial, las fuentes difieren en algún dato: punteado y «!»")}
        ${sym(MU_CATS[2], MU_VERIF[3], false, "Pendiente", "Pendiente: solo lista secundaria, falta cotejar el comunicado de ICE. Relleno semitransparente y «?»")}
        ${sym(MU_CATS[0], MU_VERIF[0], true, "Ciudadano EE. UU.", "Aro exterior: ciudadano o ciudadana de EE. UU.")}
        <div class="mu-sym" title="Casos cercanos agrupados: clic para acercar"><svg width="22" height="20" aria-hidden="true"><circle cx="11" cy="10" r="8" class="mu-cluster"/><text x="11" y="10" dy="0.35em" class="cd-count">3</text></svg>Grupo</div>
      </div>
      <details class="cd-filters-box"><summary>Filtros</summary>
        <div class="cd-filters">
          ${MU_CATS.map((c) => `<label class="chk"><input type="checkbox" class="mu-cat" data-key="${c.key}" checked> ${esc(c.label)} (${nOf((d) => d.cat === c)})</label>`).join("")}
          ${MU_VERIF.map((v) => `<label class="chk"><input type="checkbox" class="mu-verif" data-key="${v.key}" checked> ${esc(v.label)} (${nOf((d) => d.verif === v)})</label>`).join("")}
          <label class="chk"><input type="checkbox" id="mu-solo-cit"> Solo ciudadanos estadounidenses (${nOf((d) => d.cit)})</label>
        </div>
      </details>
      <p class="cd-counter mu-counter"><b id="mu-count">Casos con nombre en el mapa: 0</b>
        <small>No es un conteo completo. <a href="#" id="mu-see-info">Ver Infografía.</a></small></p>
      ${INSETS.map((b) => { const n = insetItems.filter((d) => d.box === b).length;
        return n ? `<button type="button" class="mu-saipan mu-inset-btn" data-code="${b.code}" ${b.code === "MP" ? 'id="mu-saipan"' : ""}>${n} ${n === 1 ? "caso" : "casos"} en ${esc(b.nombre)} →</button>` : ""; }).join("")}
      <button type="button" class="cd-open-list mu-open-list" id="mu-open-list">Ver lista de casos →</button>
    </div>`);
  legend.select("#mu-on").on("change", function () { setOn(this.checked); });
  legend.selectAll(".mu-cat").on("change", function () { this.checked ? F.cats.add(this.dataset.key) : F.cats.delete(this.dataset.key); render(); });
  legend.selectAll(".mu-verif").on("change", function () { this.checked ? F.verif.add(this.dataset.key) : F.verif.delete(this.dataset.key); render(); });
  legend.select("#mu-solo-cit").on("change", function () { F.soloCit = this.checked; render(); });
  legend.select("#mu-see-info").on("click", (e) => { e.preventDefault(); showInfo(); });
  legend.selectAll(".mu-inset-btn").on("click", function () { open(insetItems.find((d) => d.box.code === this.dataset.code), { fly: true }); });
  legend.select("#mu-open-list").on("click", () => { if (active) closeCase(); view = "mapa"; Side.show("muertes"); showIndex(); });

  function setOn(v) {
    F.on = v;
    legend.select("#mu-on").property("checked", v);
    if (!v && active) { active = null; clearHash(); }
    render();
  }

  // ---------- Marcadores y clusters (tamaño constante en pantalla) ----------
  const svgScale = () => { const r = gMu.node().ownerSVGElement.getBoundingClientRect(); return Math.min(r.width / W, r.height / H) || 1; };
  let kPx = 1;
  const CLUSTER_PX = 16;
  const SPREAD_K = 20;
  // Mismo punto o casi (varios casos en un mismo centro de detención): no se separan ni con el zoom máximo
  const inseparable = (ms) => d3.max(ms, (a) => d3.max(ms, (b) => Math.hypot(a.x - b.x, a.y - b.y))) * 60 * svgScale() < CLUSTER_PX;

  function clusterize(vis) {
    const clusters = [];
    for (const d of vis) {
      const c = clusters.find((c) => c.seed.box === d.box && Math.hypot(c.seed.x - d.x, c.seed.y - d.y) * kPx < CLUSTER_PX);
      if (c) c.members.push(d); else clusters.push({ seed: d, members: [d] });
    }
    return clusters.flatMap((c) => {
      const ms = c.members;
      if (ms.length === 1) return [{ key: ms[0].id, single: ms[0], x: ms[0].x, y: ms[0].y, ox: 0, oy: 0 }];
      const cx = d3.mean(ms, (m) => m.x), cy = d3.mean(ms, (m) => m.y);
      if (getK() >= SPREAD_K && inseparable(ms)) {
        const r = Math.max(12, 8 / Math.sin(Math.PI / ms.length));
        return ms.map((m, i) => {
          const a = -Math.PI / 2 + (2 * Math.PI * i) / ms.length;
          return { key: m.id, single: m, x: m.x, y: m.y, ox: (cx - m.x) * kPx + r * Math.cos(a), oy: (cy - m.y) * kPx + r * Math.sin(a) };
        });
      }
      return [{ key: ms.map((m) => m.id).join("|"), members: ms, x: cx, y: cy }];
    });
  }

  function renderMarks() {
    const k = getK();
    kPx = k * svgScale();
    const vis = visible();
    gMu.attr("display", F.on ? null : "none");
    // Recuadros de Saipán y Puerto Rico: solo si su caso está visible
    INSETS.forEach((b) => {
      b.g.attr("display", vis.some((d) => d.box === b) ? null : "none");
      b.g.selectAll("text").attr("x", b.x + 5 / k)
        .attr("y", (t) => (t.top ? b.y + 10 / k : b.y + b.h - 4 / k)).attr("font-size", (t) => t.size / k);
    });

    gMu.selectAll("g.mu-node").data(clusterize(vis), (d) => d.key).join((enter) => {
      const g = enter.append("g").attr("class", "mu-node");
      g.filter((d) => d.members).call((c) => {
        c.classed("is-cluster", true);
        const cats = (d) => new Set(d.members.map((m) => m.cat.key));
        c.append("circle").attr("class", (d) => `mu-cluster ${cats(d).size === 1 ? d.members[0].cat.cls : ""}`).attr("r", 10);
        c.append("text").attr("class", "cd-count").attr("dy", "0.35em").text((d) => d.members.length);
      });
      g.filter((d) => d.single).call((s) => {
        s.append("line").attr("class", "mu-leader");
        s.append("g").attr("class", "mu-mark").html((d) => muSvg(d.single.cat, d.single.verif, d.single.cit, 0, 0));
      });
      return g;
    })
      .classed("active", (d) => d.single && d.single === active)
      .attr("transform", (d) => `translate(${d.x},${d.y}) scale(${1 / kPx}) translate(${d.ox || 0},${d.oy || 0})`
        + (d.single && d.single === active ? " scale(1.4)" : ""))
      .call((g) => g.select(".mu-leader").attr("x1", 0).attr("y1", 0)
        .attr("x2", (d) => -(d.ox || 0) / (d.single === active ? 1.4 : 1)).attr("y2", (d) => -(d.oy || 0) / (d.single === active ? 1.4 : 1)))
      .on("click", (e, d) => { e.stopPropagation(); d.single ? open(d.single, { fly: true }) : openCluster(d); })
      .on("mousemove", (e, d) => showTip(e, d.single ? tipOf(d.single)
        : `<b>${d.members.length} casos</b> · ${esc(d.members[0].p.lugar)}<br>${esc(d.members.slice(0, 4).map((m) => m.p.titulo).join(" · "))}${d.members.length > 4 ? " · …" : ""}<br><i>Clic para acercar</i>`))
      .on("mouseleave", hideTip);
    gMu.selectAll("g.mu-node.active").raise();
    return vis;
  }
  const tipOf = (d) => `<b>${esc(d.p.titulo)}</b><br>${esc(fechaTxt(d))} · ${esc(d.p.lugar)}, ${esc(d.p.estado)}<br>${esc(d.cat.label)}${d.cit ? " · ciudadano/a de EE. UU." : ""}`;
  const fechaTxt = (d) => (/^\d{4}-\d{2}-\d{2}$/.test(d.p.fecha_texto || "") ? fechaLarga(d.p.fecha_texto) : d.p.fecha_texto || fechaLarga(d.p.fecha_inicio));

  function openCluster(c) {
    if (c.members.every((m) => m.inInset)) return open(c.members[0], { fly: true });
    const [x0, x1] = d3.extent(c.members, (m) => m.x), [y0, y1] = d3.extent(c.members, (m) => m.y);
    if (inseparable(c.members)) {
      const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, h = 10;
      return zoomTo([[cx - h * 1.6, cy - h], [cx + h * 1.6, cy + h]]); // zoom ≈ 26 (> SPREAD_K): se abre en abanico
    }
    const pad = Math.max(4, (x1 - x0) * 0.25, (y1 - y0) * 0.25);
    zoomTo([[x0 - pad, y0 - pad], [x1 + pad, y1 + pad]], 0.8);
  }

  function render() {
    legend.select(".mu-legend-body").style("display", F.on ? null : "none");
    d3.select("#layer-mu").classed("off", !F.on);
    const vis = renderMarks();
    legend.select("#mu-count").text(`Casos con nombre en el mapa: ${vis.length}`);
    renderTimeline();
    if (Side.current === "muertes" && !active) showIndex();
    d3.select("#topbar [data-nav=muertes]").classed("layer-on", F.on);
  }

  // ---------- Pista en la línea del tiempo ----------
  function renderTimeline() {
    d3.select(tlRow.node().closest(".tl-lane")).style("display", F.on ? null : "none");
    tlRow.selectAll("button").data(F.on ? items.filter(passes) : [], (d) => d.id).join("button")
      .attr("type", "button")
      .attr("class", (d) => `tl-mu ${d.cat.cls} ${d.verif.cls} sh-${d.cat.shape}`)
      .classed("cit", (d) => d.cit)
      .classed("future", (d) => d.month > month)
      .classed("active", (d) => d === active)
      .attr("aria-label", (d) => `${d.p.titulo}, ${fechaTxt(d)}`)
      .style("left", (d) => tlLeft(d.p.fecha_inicio))
      .call(tlData, (d) => ({ m: d.month, fecha: fechaTxt(d), titulo: d.p.titulo, sub: d.cat.label }))
      .on("click", (e, d) => { e.stopPropagation(); open(d, { fly: true }); });
    const tl = document.getElementById("timeline");
    if (tl) document.body.style.setProperty("--tl-h", `${tl.offsetHeight}px`);
  }

  // ---------- Panel: selector Mapa | Infografía, lista y ficha ----------
  let view = "mapa";
  const switchHtml = () => `<div class="cd-switch mu-switch" role="group" aria-label="Vista">
      <button type="button" data-view="mapa" class="${view === "mapa" ? "on" : ""}">Mapa</button>
      <button type="button" data-view="info" class="${view === "info" ? "on" : ""}">Infografía</button></div>`;
  const bindSwitch = () => panel.selectAll(".mu-switch button").on("click", function () {
    if (this.dataset.view === "info") showInfo(); else { closeInfo(); }
  });
  const clearHash = () => { if (/^#(DA|OM|CU)-/.test(location.hash)) history.replaceState(null, "", location.pathname + location.search); };

  const iconOf = (d, size = 22) => `<svg width="${size}" height="${size}" aria-hidden="true">${muSvg(d.cat, d.verif, d.cit, size / 2, size / 2)}</svg>`;
  // ---------- Resumen "Casos en este mapa": todo sale de Muertes_operativos_ICE.geojson ----------
  // compact = versión del panel lateral; sin compact = bloque grande de la infografía
  function summaryHtml(compact = false) {
    const n = items.length;
    const byCat = new Map(MU_CATS.map((c) => [c.key, items.filter((d) => d.cat === c)]));
    const nOp = byCat.get("da").length + byCat.get("om").length;
    const cits = items.filter((d) => d.cit);
    const citCats = [...new Set(cits.map((d) => d.cat))];
    const [f0, f1] = d3.extent(items, (d) => d.p.fecha_inicio);
    const order = ["cu", "da", "om"].map((k) => MU_CATS.find((c) => c.key === k));
    const verif = MU_VERIF.map((v) => ({ v, n: items.filter((d) => d.verif === v).length })).filter((x) => x.n);
    const pct = (x) => `${((x / n) * 100).toFixed(2)}%`;
    return `<section class="mu-sum${compact ? " compact" : ""}" aria-label="Casos de muertes en este mapa">
      <div class="mu-sum-k">Casos con nombre en este mapa</div>
      <div class="mu-sum-total"><b>${n}</b><span>muertes vinculadas a ICE<small>del ${esc(fechaLarga(f0))} al ${esc(fechaLarga(f1))}</small></span></div>
      <div class="mu-sum-cats">${order.map((c) => `<div class="mu-sum-cat ${c.cls}">
        <b>${byCat.get(c.key).length}</b>
        <span><svg width="18" height="18" aria-hidden="true">${muSvg(c, MU_VERIF[0], false, 9, 9, 0.9)}</svg>${esc(c.label)}</span></div>`).join("")}</div>
      <div class="mu-sum-op"><b>${nOp}</b><span>muertes durante operativos <small>(${byCat.get("da").length} por disparos + ${byCat.get("om").length} por otras causas). Las otras ${byCat.get("cu").length} ocurrieron bajo custodia.</small></span></div>
      <div class="mu-sum-row">
        <div class="mu-sum-cit"><b>${cits.length}</b><span>ciudadanos estadounidenses${citCats.length === 1 ? ` <small>(todos: ${esc(citCats[0].label.toLowerCase())})</small>` : ""}</span></div>
        <div class="mu-sum-verif"><span class="mu-sum-vk">Verificación de los ${n} casos</span>
          <div class="mu-sum-vbar">${verif.map((x) => `<i class="vb-${x.v.key}" style="width:${pct(x.n)}" title="${esc(x.v.label)}: ${x.n}"></i>`).join("")}</div>
          <div class="mu-sum-vl">${verif.map((x) => `<span><i class="vb-${x.v.key}"></i><b>${x.n}</b> ${esc(x.v.label.toLowerCase())}</span>`).join("")}</div>
        </div>
      </div>
      <p class="mu-sum-note">Son los casos documentados uno por uno en el mapa, no el total de muertes.${compact
        ? ' Las cifras totales de cada fuente están en la <a href="#" class="mu-see-info">Infografía</a>.'
        : " Las cifras totales que da cada fuente están abajo, cada una con su periodo."}</p>
    </section>`;
  }

  function showIndex() {
    const vis = visible();
    panel.html(`${switchHtml()}
      <div class="pp-tag mu-tag">Muertes vinculadas a ICE</div>
      <h3>${esc(meta.titulo || "Muertes vinculadas a ICE")}</h3>
      ${summaryHtml(true)}
      <p class="caso-intro">${esc(meta.nota || "")}</p>
      <p class="cd-index-count">Mostrados ahora en el mapa (con los filtros y la fecha elegidos): <b>${vis.length}</b> de ${items.length}.</p>
      ${F.on ? "" : '<p class="fu-empty">La capa está apagada. Enciéndela en el panel de capas o con el botón «Muertes».</p>'}
      <ol class="cd-index mu-index">${vis.map((d) => `<li><button type="button" data-id="${esc(d.id)}">${iconOf(d)}
        <span class="t">${esc(d.p.titulo)}<small>${esc(fechaTxt(d))} · ${esc(d.p.lugar)}, ${esc(d.p.estado)}</small></span></button></li>`).join("")}</ol>
      ${F.on && !vis.length ? '<p class="fu-empty">Ningún caso con los filtros y la fecha actuales.</p>' : ""}
      ${typeof TrackingICE !== "undefined" ? TrackingICE.sectionHtml("Muertes vinculadas a ICE") : ""}`);
    bindSwitch();
    panel.select(".mu-see-info").on("click", (e) => { e.preventDefault(); showInfo(); });
    panel.selectAll(".mu-index button").on("click", function () { open(byId.get(this.dataset.id), { fly: true }); });
  }

  function open(d, { fly = false } = {}) {
    if (!d) return;
    if (!F.on) setOn(true);
    if (!passes(d)) {
      F.cats = new Set(MU_CATS.map((c) => c.key)); F.verif = new Set(MU_VERIF.map((v) => v.key)); F.soloCit = false;
      legend.selectAll(".mu-cat, .mu-verif").property("checked", true);
      legend.select("#mu-solo-cit").property("checked", false);
    }
    if (d.month > month && setMonth) setMonth(d.month);
    closeInfo(false);
    active = d;
    view = "mapa";
    onOpen();
    history.replaceState(null, "", `#${d.id}`);
    Side.show("muertes");
    panel.html(caseHtml(d));
    panel.node().scrollTop = 0;
    bindSwitch();
    panel.select(".pp-close").on("click", closeCase);
    panel.selectAll(".mu-prev, .mu-next").on("click", function () { open(byId.get(this.dataset.id), { fly: true }); });
    panel.select(".mu-all").on("click", closeCase);
    render();
    if (fly) {
      if (d.inInset) zoomTo([[d.box.x - 12, d.box.y - 12], [d.box.x + d.box.w + 12, d.box.y + d.box.h + 12]], 0.7);
      else zoomTo([[d.x - 25, d.y - 16], [d.x + 25, d.y + 16]]);
    }
  }
  function closeCase() { active = null; clearHash(); render(); showIndex(); }

  function caseHtml(d) {
    const p = d.p, i = items.indexOf(d);
    const fuentes = (p.fuentes || []).filter((f) => f && (f.url || f.nombre));
    return `${switchHtml()}
      <button class="pp-close" aria-label="Cerrar caso">×</button>
      <div class="pp-tag mu-tag ${d.cat.cls}">${esc(d.cat.label)} · ${esc(p.id)}</div>
      <h3>${esc(p.titulo)}</h3>
      <div class="caso-meta">
        <div><span>Fecha</span>${esc(fechaTxt(d))}</div>
        <div><span>Lugar</span>${esc(p.lugar)}</div>
        <div><span>Estado</span>${esc(p.estado)}</div>
        <div><span>Agencia</span>${esc(p.agencia)}</div>
      </div>
      <div class="cd-facts mu-facts">
        <div><span>Edad</span>${esc(p.edad || "—")}</div>
        <div><span>Nacionalidad</span>${esc(p.nacionalidad || "—")}</div>
        <div><span>Categoría</span>${esc(p.categoria)}</div>
      </div>
      ${d.cit ? '<p class="mu-cit">Ciudadano/a de EE. UU.</p>' : ""}
      ${p.resumen ? `<p class="caso-resumen">${esc(p.resumen)}</p>` : ""}
      <div class="cd-verif-sec">
        <span class="mu-badge ${d.verif.cls}">${esc(p.verificacion)}</span>
        ${p.nota ? `<p class="cd-nota">${esc(p.nota)}</p>` : ""}
      </div>
      <div class="caso-fuentes-sec">
        <h4>Fuentes</h4>
        ${fuentes.length ? `<ul class="cd-fuentes">${fuentes.map((f) => `<li>${link(f.url, f.nombre || f.url)}</li>`).join("")}</ul>` : '<p class="fu-empty">Sin fuentes registradas.</p>'}
      </div>
      ${typeof OrgDH !== "undefined" ? OrgDH.sectionHtml("muerte", p.id) : ""}
      ${typeof TrackingICE !== "undefined" ? TrackingICE.sectionHtml("Muertes vinculadas a ICE") : ""}
      <div class="caso-precision">Ubicación aproximada: ${esc(p.precision_geo)}${d.inInset ? ` · fuera de la proyección del mapa (recuadro de ${esc(d.box.nombre)})` : ""}</div>
      <div class="caso-nav cd-nav">
        ${i > 0 ? `<button type="button" class="mu-prev" data-id="${esc(items[i - 1].id)}">‹ ${esc(items[i - 1].id)}</button>` : "<span></span>"}
        <button type="button" class="mu-all caso-all">Todos los casos</button>
        ${i < items.length - 1 ? `<button type="button" class="mu-next" data-id="${esc(items[i + 1].id)}">${esc(items[i + 1].id)} ›</button>` : "<span></span>"}
      </div>`;
  }

  // ---------- Infografía (ventana casi a pantalla completa) ----------
  const info = d3.select("#mu-info"), sheet = d3.select("#mu-info-sheet");
  const tip = d3.select("body").append("div").attr("class", "mu-tip").attr("hidden", true);
  let infoBuilt = false;

  function showInfo() {
    if (!infoBuilt) { buildInfo(); infoBuilt = true; }
    view = "info";
    if (Side.current !== "muertes") Side.show("muertes");
    if (active) panel.html(caseHtml(active)); else showIndex();
    bindSwitch();
    info.property("hidden", false);
    info.select(".mu-info-close").node().focus();
  }
  function closeInfo(refresh = true) {
    if (view !== "info" && info.property("hidden")) return;
    view = "mapa";
    info.property("hidden", true);
    tip.attr("hidden", true);
    if (refresh && Side.current === "muertes") { if (active) { panel.html(caseHtml(active)); bindSwitch(); panel.select(".pp-close").on("click", closeCase); } else showIndex(); }
  }
  info.select(".mu-info-close").on("click", () => closeInfo());
  info.on("click", (e) => { if (e.target === info.node()) closeInfo(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !info.property("hidden")) closeInfo(); });
  info.select(".mu-info-png").on("click", downloadPng);

  const showMuTip = (e, html) => {
    tip.html(html).attr("hidden", null);
    const r = tip.node().getBoundingClientRect();
    tip.style("left", `${Math.min(e.clientX + 12, innerWidth - r.width - 6)}px`).style("top", `${Math.max(6, e.clientY - r.height - 10)}px`);
  };

  // Fichas de los casos con nombre de una categoría (por ahora, disparos): nombre, fecha y lugar, qué pasó y
  // enlaces a la cobertura de medios de primer nivel (`fuentes_destacadas`; si falta, las dos primeras `fuentes`)
  function casosHtml(cat) {
    if (cat.key !== "da") return "";
    const cs = items.filter((d) => d.cat === cat).sort((a, b) => d3.ascending(a.p.fecha_inicio, b.p.fecha_inicio));
    if (!cs.length) return "";
    return `<h4 class="mi-cases-h">Los ${cs.length} casos con nombre en el mapa</h4>
      <ol class="mi-cases">${cs.map((d) => {
        const src = (d.p.fuentes_destacadas || []).length ? d.p.fuentes_destacadas : (d.p.fuentes || []).slice(0, 2);
        return `<li class="mi-case">
          <div class="mi-case-h"><b class="mi-case-n">${esc(d.p.titulo)}</b>${d.p.edad ? `<span class="mi-case-e">${esc(d.p.edad)} años</span>` : ""}</div>
          <div class="mi-case-m">${esc(fechaTxt(d))} · ${esc(d.p.lugar)}, ${esc(d.p.estado)} · ${esc(d.p.agencia)}${d.cit ? " · ciudadano/a de EE. UU." : ""}</div>
          <p class="mi-case-q">${esc(d.p.que_paso || d.p.resumen || "")}</p>
          ${src.length ? `<div class="mi-case-s">Leer: ${src.map((s) => link(s.url, s.nombre)).join(" · ")}</div>` : ""}
        </li>`;
      }).join("")}</ol>`;
  }

  function buildInfo() {
    const fmtVal = (c) => (c.valor != null ? String(c.valor) : c.valor_texto || "—");
    const blocks = (totales.categorias || []).map((b) => {
      const cat = muCatOf(b.categoria);
      if (cat.key === "cu") return custodiaBlock(b, cat);
      return `<section class="mi-block ${cat.cls}">
        <h3><svg width="18" height="18" aria-hidden="true">${muSvg(cat, MU_VERIF[0], false, 9, 9)}</svg>${esc(b.categoria)}</h3>
        <div class="mi-cifras">${(b.cifras || []).map((c) => `<div class="mi-cifra">
          <b class="${c.valor == null ? "txt" : ""}">${esc(fmtVal(c))}</b>
          ${c.detalle ? `<span class="mi-det">${esc(c.detalle)}</span>` : ""}
          <span class="mi-per">${esc(c.periodo)}</span>
          <span class="mi-src">${link(c.url, c.fuente)}</span></div>`).join("")}</div>
        ${b.discrepancias ? `<p class="mi-disc"><b>Discrepancias.</b> ${esc(b.discrepancias)}</p>` : ""}
        ${casosHtml(cat)}
      </section>`;
    }).join("");
    const vc = MU_VERIF.map((v) => `${esc(v.value)}: <b>${items.filter((d) => d.verif === v).length}</b>`).join(" · ");
    sheet.html(`
      <header class="mi-head">
        <div class="mi-kicker">Muertes vinculadas a ICE · casos del mapa y cifras por fuente</div>
        <h2>${esc(totales.titulo)}</h2>
        <div class="mi-date">Datos al ${esc(fechaLarga(totales.fecha))}</div>
        <p class="mi-nota">${esc(totales.nota)}</p>
      </header>
      ${summaryHtml(false)}
      <h3 class="mi-blocks-h">Cifras totales según cada fuente</h3>
      <div class="mi-blocks">${blocks}</div>
      <section class="mi-sec">
        <h3>Casos con nombre en el mapa, por fecha</h3>
        <div id="mi-timeline"></div>
      </section>
      <section class="mi-sec">
        <h3>Casos con nombre en el mapa por mes y categoría</h3>
        <p class="mi-cap">Casos con nombre en el mapa, no conteo completo</p>
        <div id="mi-bars"></div>
      </section>
      <footer class="mi-foot">
        <p><b>Verificación de los ${items.length} casos del mapa.</b> ${vc}.</p>
        <p>${esc(meta.nota || "")}</p>
        <p>Archivos: Muertes_operativos_ICE.geojson y Muertes_totales_por_fuente.json (${esc(fechaLarga(totales.fecha))}).</p>
      </footer>`);
    drawInfoTimeline();
    drawInfoBars();
  }

  // ---------- Bloque "Muertes bajo custodia": filas por año calendario ----------
  // Agrupa las cifras del JSON por `periodo` (sin cambiar el archivo). Las de año fiscal (oct–sep) no se muestran.
  // El nombre de la fuente y su fecha de corte salen del texto de `fuente`; las aclaraciones largas van en una nota (i).
  const CU_ROWS = [
    { label: "2025", test: (c) => /^(año calendario )?2025$/i.test(c.periodo.trim()) },
    { label: "2026 (hasta la fecha)", test: (c) => /^2026 hasta/i.test(c.periodo) },
    { label: "Segundo mandato de Trump (desde el 20 ene 2025)", test: (c) => /^segundo mandato/i.test(c.periodo) },
  ];
  // Presentación de cada fuente: nombre corto, fecha de corte y nota (i). Se reconoce por el comienzo de `fuente`.
  const CU_SRC = [
    { re: /^CBS News/, name: "CBS News", corte: (c) => (c.fuente.match(/\(act\. ([^)]+)\)/) || [])[1] && `act. ${c.fuente.match(/\(act\. ([^)]+)\)/)[1]}` },
    { re: /^UCLA Law Behind Bars/, name: "UCLA Law Behind Bars Data Project", corte: (c) => (c.fuente.match(/\(act\. ([^)]+)\)/) || [])[1] && `act. ${c.fuente.match(/\(act\. ([^)]+)\)/)[1]}` },
    { re: /^Carta de Raskin y Jayapal/, name: "Carta de Raskin y Jayapal" },
    { re: /^The Guardian/, name: "The Guardian", corte: () => "lista actualizada",
      note: () => "Incluye a Josué Castro Rivera, muerto al huir, y a dos víctimas del ataque a la oficina de ICE en Dallas." },
    { re: /^TIME/, name: "TIME", note: (c) => (/^\d{4}$/.test(c.periodo.trim()) ? "No aclara el periodo exacto que cubre." : "") },
    { re: /^Detention Watch Network/, name: "Detention Watch Network" },
  ];
  // Fecha de corte: la del periodo ("2026 hasta el 19 nov" → "al 19 nov") o la fecha que acompaña a la fuente
  const corteOf = (c, src) => {
    if (src && src.corte) { const v = src.corte(c); if (v) return v; }
    const per = c.periodo.match(/hasta el (\d{1,2} \w{3})/i);
    if (per) return `al ${per[1]}`;
    const f = c.fuente.match(/(\d{1,2} \w{3}) \d{4}/);
    return f ? (/^segundo|^2026/i.test(c.periodo) ? `al ${f[1]}` : f[0]) : "";
  };
  function rangeOf(cs) {
    const nums = cs.map((c) => c.valor).filter((v) => v != null);
    const masDe = cs.map((c) => (String(c.valor_texto || "").match(/más de (\d+)/i) || [])[1]).filter(Boolean).map(Number);
    const lo = d3.min([...nums, ...masDe]), hi = d3.max(nums);
    if (masDe.length) return `${lo} o más muertes`;
    return lo === hi ? `${lo} muertes` : `Entre ${lo} y ${hi} muertes`;
  }
  function custodiaBlock(b, cat) {
    const cifras = (b.cifras || []).filter((c) => !/fiscal/i.test(c.periodo));
    const rows = CU_ROWS.map((r) => ({ ...r, cs: cifras.filter(r.test) })).filter((r) => r.cs.length);
    let nNote = 0;
    const line = (c) => {
      const src = CU_SRC.find((x) => x.re.test(c.fuente));
      const name = src ? src.name : c.fuente;
      const note = src && src.note ? src.note(c) : "";
      const corte = corteOf(c, src);
      const id = note ? `mi-note-${++nNote}` : "";
      return `<li><b class="mi-v">${esc(c.valor != null ? String(c.valor) : c.valor_texto)}</b>
        <span class="mi-s">${link(c.url, name)}${note ? ` <button type="button" class="mi-i" aria-label="Nota sobre ${esc(name)}" aria-expanded="false" aria-describedby="${id}">i</button>` : ""}</span>
        ${corte ? `<span class="mi-c">${esc(corte)}</span>` : ""}${note ? `<span class="mi-note" id="${id}" role="tooltip">${esc(note)}</span>` : ""}</li>`;
    };
    // En el mapa: casos con nombre de esta categoría por año (de Muertes_operativos_ICE.geojson)
    const cu = items.filter((d) => d.cat === cat);
    const y25 = cu.filter((d) => d.p.fecha_inicio.startsWith("2025")).length;
    const c26 = cu.filter((d) => d.p.fecha_inicio.startsWith("2026"));
    const last26 = d3.max(c26, (d) => d.p.fecha_inicio);
    return `<section class="mi-block mi-cu ${cat.cls}">
      <h3><svg width="18" height="18" aria-hidden="true">${muSvg(cat, MU_VERIF[0], false, 9, 9)}</svg>${esc(b.categoria)}</h3>
      <p class="mi-cu-intro">Cifras por año calendario (enero a diciembre). Cada fuente tiene su propia fecha de corte.</p>
      <div class="mi-rows">${rows.map((r) => `<div class="mi-prow">
        <div class="mi-row-h"><b>${esc(r.label)}</b><span class="mi-range">${esc(rangeOf(r.cs))}</span>
          <span class="mi-range-n">${r.cs.length > 1 ? `Varía según la fuente (${r.cs.length} fuentes)` : "Una sola fuente"}</span></div>
        <ul class="mi-list">${r.cs.map(line).join("")}</ul></div>`).join("")}</div>
      <p class="mi-disc">En el mapa: ${cu.length} casos con nombre (${y25} de 2025 y ${c26.length} de 2026 hasta el ${esc(fechaLarga(last26).replace(/ \d{4}$/, ""))}).</p>
    </section>`;
  }
  // (i): se muestra al pasar el cursor o con el foco; en pantallas táctiles, al tocar
  sheet.on("click.minote", (e) => {
    const b = e.target.closest(".mi-i");
    sheet.selectAll(".mi-i").filter(function () { return this !== b; }).attr("aria-expanded", "false");
    if (b) b.setAttribute("aria-expanded", String(b.getAttribute("aria-expanded") !== "true"));
  });

  const t0 = new Date(TL_YEAR0, 0, 1), t1 = new Date(TL_YEAR0, TL_MONTHS, 1);
  function drawInfoTimeline() {
    const Wd = 1000, rowH = 42, m = { l: 200, r: 16, t: 8, b: 24 };
    const Hd = m.t + rowH * MU_CATS.length + m.b;
    const x = d3.scaleTime().domain([t0, t1]).range([m.l, Wd - m.r]);
    const svgI = d3.select("#mi-timeline").append("svg").attr("viewBox", [0, 0, Wd, Hd]).attr("class", "mi-svg").attr("role", "img")
      .attr("aria-label", "Línea del tiempo de los casos con nombre por categoría");
    MU_CATS.forEach((c, ci) => {
      const y0 = m.t + rowH * ci;
      svgI.append("line").attr("class", "mi-row").attr("x1", m.l).attr("x2", Wd - m.r).attr("y1", y0 + rowH / 2).attr("y2", y0 + rowH / 2);
      svgI.append("text").attr("class", "mi-rowlab").attr("x", m.l - 10).attr("y", y0 + rowH / 2).attr("dy", "0.35em").text(c.label.replace(" de inmigración", "").replace(" durante operativos", " en operativos"));
      // Dodge: los casos de fechas cercanas se apilan en vertical para que no se tapen
      const placed = [];
      items.filter((d) => d.cat === c).sort((a, b) => a.date - b.date).forEach((d) => {
        const px = x(d.date);
        let lvl = 0;
        while (placed.some((q) => q.lvl === lvl && Math.abs(q.px - px) < c.r * 2 + 2)) lvl++;
        placed.push({ px, lvl, d });
      });
      placed.forEach(({ px, lvl, d }) => {
        const off = (lvl % 2 ? -1 : 1) * Math.ceil(lvl / 2) * (c.r * 2 + 1.5);
        svgI.append("g").attr("class", "mi-dot").attr("tabindex", 0).attr("role", "button")
          .attr("aria-label", `${d.p.titulo}, ${fechaTxt(d)}`)
          .html(muSvg(d.cat, d.verif, d.cit, px, y0 + rowH / 2 + off))
          .on("mousemove focus", (e) => showMuTip(e.type === "focus" ? { clientX: e.target.getBoundingClientRect().x, clientY: e.target.getBoundingClientRect().y } : e,
            `<b>${esc(d.p.titulo)}</b><br>${esc(fechaTxt(d))}`))
          .on("mouseleave blur", () => tip.attr("hidden", true))
          .on("click keydown", (e) => { if (e.type === "keydown" && e.key !== "Enter") return; closeInfo(false); open(d, { fly: true }); });
      });
    });
    const ax = svgI.append("g").attr("class", "mi-axis").attr("transform", `translate(0,${Hd - m.b + 4})`)
      .call(d3.axisBottom(x).tickValues(d3.timeMonth.every(3).range(t0, t1)).tickFormat((t) => monthLabel((t.getFullYear() - TL_YEAR0) * 12 + t.getMonth())).tickSizeOuter(0));
    ax.select(".domain").remove();
  }

  function drawInfoBars() {
    const Wd = 1000, Hd = 210, m = { l: 200, r: 16, t: 30, b: 26 };
    const months = d3.range(TL_MONTHS);
    const rows = months.map((mi) => {
      const o = { mi };
      MU_CATS.forEach((c) => { o[c.key] = items.filter((d) => d.month === mi && d.cat === c).length; });
      return o;
    });
    const stack = d3.stack().keys(MU_CATS.map((c) => c.key))(rows);
    const x = d3.scaleBand().domain(months).range([m.l, Wd - m.r]).padding(0.25);
    const y = d3.scaleLinear().domain([0, d3.max(rows, (r) => MU_CATS.reduce((s, c) => s + r[c.key], 0)) || 1]).nice().range([Hd - m.b, m.t]);
    const svgB = d3.select("#mi-bars").append("svg").attr("viewBox", [0, 0, Wd, Hd]).attr("class", "mi-svg").attr("role", "img")
      .attr("aria-label", "Casos con nombre en el mapa por mes y categoría, barras apiladas");
    svgB.append("g").attr("class", "mi-grid").attr("transform", `translate(${m.l},0)`)
      .call(d3.axisLeft(y).ticks(4).tickSize(-(Wd - m.l - m.r)).tickFormat(d3.format("d"))).select(".domain").remove();
    stack.forEach((s) => {
      const cat = MU_CATS.find((c) => c.key === s.key);
      svgB.append("g").attr("class", `mi-bar ${cat.cls}`).selectAll("rect").data(s.filter((v) => v[1] > v[0])).join("rect")
        .attr("x", (v) => x(v.data.mi)).attr("width", x.bandwidth())
        .attr("y", (v) => y(v[1])).attr("height", (v) => y(v[0]) - y(v[1]))
        .on("mousemove", (e, v) => showMuTip(e, `<b>${monthLabel(v.data.mi)}</b><br>${esc(cat.label)}: ${v.data[s.key]}`))
        .on("mouseleave", () => tip.attr("hidden", true));
    });
    svgB.append("g").attr("class", "mi-axis").attr("transform", `translate(0,${Hd - m.b + 2})`)
      .call(d3.axisBottom(x).tickValues(months.filter((mi) => mi % 3 === 0)).tickFormat(monthLabel).tickSizeOuter(0)).select(".domain").remove();
    // Leyenda en una fila, encima del gráfico (no tapa el eje)
    const lg = svgB.append("g").attr("class", "mi-legend").attr("transform", `translate(${m.l},12)`);
    MU_CATS.forEach((c, i) => {
      const g = lg.append("g").attr("transform", `translate(${i * 190},0)`);
      g.append("rect").attr("width", 10).attr("height", 10).attr("y", -8).attr("class", `mi-sw ${c.cls}`);
      g.append("text").attr("x", 14).text(c.label.replace(" de inmigración", "").replace(" durante operativos", " en operativos"));
    });
  }

  function downloadPng() {
    const btn = info.select(".mu-info-png");
    if (typeof html2canvas !== "function") { btn.text("No se pudo cargar html2canvas"); return; }
    btn.property("disabled", true).text("Generando…");
    // Se exporta la infografía completa, no solo la parte visible: en la copia se quita el scroll del contenedor
    const node = sheet.node(), fullH = node.scrollHeight, fullW = node.scrollWidth;
    html2canvas(node, { scale: 2, backgroundColor: "#ffffff", useCORS: true, width: fullW, height: fullH, windowWidth: Math.max(innerWidth, fullW), windowHeight: Math.max(innerHeight, fullH) + 100,
      onclone: (doc) => {
        const el = doc.getElementById("mu-info-sheet");
        el.classList.add("mi-print"); // las notas (i) se ven como texto pequeño en el PNG
        el.style.overflow = "visible"; el.style.height = "auto"; el.style.flex = "none";
        const win = doc.querySelector(".mu-info-win"); win.style.height = "auto"; win.style.overflow = "visible";
        const ov = doc.getElementById("mu-info"); ov.style.position = "absolute"; ov.style.height = "auto"; ov.style.alignItems = "flex-start";
      } }).then((canvas) => {
      const url = canvas.toDataURL("image/png");
      info.attr("data-png-bytes", url.length); // para las pruebas
      const a = document.createElement("a");
      a.href = url; a.download = `muertes-ice-infografia-${totales.fecha || "datos"}.png`;
      document.body.appendChild(a); a.click(); a.remove();
      btn.property("disabled", false).text("Descargar PNG");
    }).catch((err) => { btn.property("disabled", false).text("Error al generar el PNG"); console.error(err); });
  }

  // ---------- Botón "Muertes" de la barra superior ----------
  // Enciende la capa y abre su panel; si ya estaba abierto, apaga la capa y vuelve al panel anterior
  let prevPane = "caso";
  Side.onChange((name) => { if (name !== "muertes") prevPane = name; else if (!panel.html()) showIndex(); });
  d3.select("#topbar [data-nav=muertes]").on("click.mu", () => {
    if (F.on && Side.current === "muertes") { closeInfo(false); setOn(false); Side.show(prevPane); }
    else { setOn(true); view = "mapa"; Side.show("muertes"); if (active) open(active); else showIndex(); }
  });

  render();
  window.addEventListener("resize", renderMarks);

  return {
    onZoom: renderMarks,
    setMonth(m) { month = m; render(); },
    close() { if (active) { active = null; clearHash(); renderMarks(); renderTimeline(); if (Side.current === "muertes") showIndex(); } },
    openById(id) { const d = byId.get(id); if (d) open(d, { fly: true }); return !!d; },
    list: () => items.map((d) => ({ id: d.id, titulo: d.p.titulo, sub: `${fechaTxt(d)} · ${d.p.lugar}, ${d.p.estado}`, key: `${d.p.titulo} ${d.p.lugar} ${d.id}` })),
    showInfo, closeInfo,
    get on() { return F.on; },
    get active() { return active && active.id; },
  };
}
