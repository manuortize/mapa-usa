// Panel "Opinión pública: inmigración y Trump" (data/Opinion_inmigracion_Trump.json): tarjeta destacada,
// hallazgos clave, tres gráficos SVG hechos con d3 (sin librería de gráficos), dos tablas y lista de fuentes.
// Mismo estilo que "Videos y opinión" (formato común en js/fuentes-comun.js, FK).
// map.js la inicia con initOpinion(); onOpen() cierra los otros paneles del mismo lado.

function initOpinion({ data, onOpen = () => {} }) {
  const panel = d3.select("#opinion-panel");
  const btn = d3.select("#tab-opinion");
  const fuentes = (data.fuentes || []).filter((f) => f && (f.titulo || f.url));
  const byId = new Map(fuentes.map((f) => [f.id, f]));
  const categorias = [...new Set([...(data.categorias || []), ...fuentes.map((f) => f.categoria || "Otras")])];
  const S = data.series || {};
  const dest = data.destacado;

  let query = "";
  const openGroups = new Set(categorias);
  const matches = (f) => !query || [f.titulo, f.medio, f.autor, f.resumen].some((v) => FK.norm(v).includes(query));

  const pct = (v) => (v === null || v === undefined || v === "" ? "" : `${v} %`);
  // Enlaces a las fuentes de una serie: "O-02 · O-03", cada uno a su URL (pestaña nueva)
  const srcLinks = (ids) => [].concat(ids || []).filter(Boolean).map((id) => {
    const f = byId.get(id);
    return f ? FK.extLink(f.url, id, "op-src", f.titulo) : esc(id);
  }).join(" · ");
  // "2025-01-21","2025-01-27" → "21–27 ene 2025"; meses distintos → "21 ene–3 feb 2025"
  const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  function rango(a, b) {
    const [ya, ma, da] = a.split("-").map(Number), [yb, mb, db] = b.split("-").map(Number);
    if (ya !== yb) return `${da} ${MES[ma - 1]} ${ya}–${db} ${MES[mb - 1]} ${yb}`;
    return ma === mb ? `${da}–${db} ${MES[ma - 1]} ${ya}` : `${da} ${MES[ma - 1]}–${db} ${MES[mb - 1]} ${ya}`;
  }

  // ---------- Tooltip propio (el del mapa queda debajo de los paneles) ----------
  const tip = d3.select("body").append("div").attr("class", "op-tip").attr("role", "tooltip").attr("hidden", true);
  function showTip(e, html) {
    tip.html(html).attr("hidden", null);
    const r = tip.node().getBoundingClientRect();
    let x, y;
    if (e.clientX !== undefined && (e.clientX || e.clientY)) { x = e.clientX + 12; y = e.clientY + 12; }
    else { const b = e.target.getBoundingClientRect(); x = b.left + b.width / 2; y = b.top - r.height - 6; } // teclado
    x = Math.max(4, Math.min(x, innerWidth - r.width - 4));
    if (y + r.height > innerHeight - 4) y = (e.clientY ?? y) - r.height - 12;
    tip.style("left", `${x}px`).style("top", `${Math.max(4, y)}px`);
  }
  const hideTip = () => tip.attr("hidden", true);
  // Zona sensible: ratón, toque (clic) y teclado (Tab) muestran el mismo texto
  const hover = (sel, html) => sel.attr("tabindex", 0).attr("role", "img").attr("aria-label", (d) => html(d).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim())
    .on("pointerenter pointermove click focus", (e, d) => { showTip(e, html(d)); sel.classed("hot", (x) => x === d); })
    .on("pointerleave blur", () => { hideTip(); sel.classed("hot", false); });

  // ---------- Gráficos (SVG con viewBox: se ajustan al ancho del panel) ----------
  const VW = 340;

  // A: barras verticales Gallup "algo bueno", con línea de referencia y "Récord"
  function chartA(node) {
    const s = S.gallup_inmigracion_algo_bueno; if (!s) return;
    const pts = s.puntos || [];
    const H = 200, m = { t: 26, r: 10, b: 24, l: 30 };
    const svg = d3.select(node).append("svg").attr("viewBox", `0 0 ${VW} ${H}`).attr("class", "op-chart");
    const x = d3.scaleBand(pts.map((p) => p.anio), [m.l, VW - m.r]).padding(0.38);
    const y = d3.scaleLinear([0, 100], [H - m.b, m.t]);
    yAxis(svg, y, m, VW);
    svg.append("g").attr("class", "op-xaxis").selectAll("text").data(pts).join("text")
      .attr("x", (p) => x(p.anio) + x.bandwidth() / 2).attr("y", H - m.b + 15).text((p) => p.anio);
    const rec = pts.reduce((a, p) => (p.algo_bueno > (a?.algo_bueno ?? -1) ? p : a), null);
    const bars = svg.append("g").selectAll("g").data(pts).join("g").attr("class", "op-bar");
    bars.append("rect").attr("class", "op-fill-bueno").attr("x", (p) => x(p.anio)).attr("width", x.bandwidth())
      .attr("y", (p) => y(p.algo_bueno)).attr("height", (p) => y(0) - y(p.algo_bueno)).attr("rx", 2);
    bars.append("text").attr("class", "op-val").attr("x", (p) => x(p.anio) + x.bandwidth() / 2).attr("y", (p) => y(p.algo_bueno) - 5).text((p) => pct(p.algo_bueno));
    bars.filter((p) => p === rec).append("text").attr("class", "op-record")
      .attr("x", (p) => x(p.anio) + x.bandwidth() / 2).attr("y", (p) => y(p.algo_bueno) - 19).text("Récord");
    if (s.referencia) {
      const ry = y(s.referencia.valor);
      svg.append("line").attr("class", "op-ref").attr("x1", m.l).attr("x2", VW - m.r).attr("y1", ry).attr("y2", ry);
      // Leyenda arriba a la izquierda (sobre la línea taparía las barras)
      const lg = svg.append("g").attr("class", "op-legend").attr("transform", `translate(${m.l + 4},${m.t - 14})`);
      lg.append("line").attr("class", "op-ref").attr("x1", 0).attr("x2", 16).attr("y1", -3.5).attr("y2", -3.5);
      lg.append("text").attr("class", "op-ref-label").attr("x", 20).attr("y", 0).text(`${s.referencia.etiqueta}: ${s.referencia.valor} %`);
    }
    // Zona sensible: la columna completa de cada año
    hover(svg.append("g").selectAll("rect").data(pts).join("rect").attr("class", "op-hit")
      .attr("x", (p) => x(p.anio) - (x.step() * x.paddingInner()) / 2).attr("width", x.step())
      .attr("y", m.t - 20).attr("height", H - m.b - m.t + 20),
    (p) => `<b>Gallup ${esc(p.anio)}</b><br>Algo bueno: <b>${pct(p.algo_bueno)}</b>${p.algo_malo != null ? `<br>Algo malo: ${pct(p.algo_malo)}` : ""}`
      + `<br><span class="op-tip-sub">Encuesta anual de Gallup, ${esc(p.anio)}${p.nota ? ` · ${esc(p.nota)}` : ""}</span>`);
  }

  // B: dos líneas (aprueba / desaprueba), X = punto medio del campo, Y de 0 a 100 %
  function chartB(node) {
    const s = S.gallup_aprobacion_trump_2025; if (!s) return;
    const pts = (s.puntos || []).map((p) => {
      const a = new Date(p.inicio + "T12:00"), b = new Date(p.fin + "T12:00");
      return { ...p, mid: new Date((+a + +b) / 2) };
    });
    const H = 210, m = { t: 22, r: 34, b: 24, l: 34 };
    const svg = d3.select(node).append("svg").attr("viewBox", `0 0 ${VW} ${H}`).attr("class", "op-chart");
    const year = pts[0]?.mid.getFullYear() ?? 2025;
    const x = d3.scaleTime([new Date(year, 0, 1), new Date(year, 11, 31)], [m.l, VW - m.r]);
    const y = d3.scaleLinear([0, 100], [H - m.b, m.t]);
    yAxis(svg, y, m, VW);
    svg.append("g").attr("class", "op-xaxis").selectAll("text").data(d3.range(0, 12, 2)).join("text")
      .attr("x", (i) => x(new Date(year, i, 15))).attr("y", H - m.b + 15).text((i) => MES[i]);
    const guide = svg.append("line").attr("class", "op-guide").attr("y1", m.t).attr("y2", H - m.b).attr("visibility", "hidden");
    for (const [key, cls] of [["aprueba", "op-ap"], ["desaprueba", "op-des"]]) {
      const g = svg.append("g").attr("class", cls);
      g.append("path").attr("class", "op-line").attr("d", d3.line((p) => x(p.mid), (p) => y(p[key]))(pts));
      g.selectAll("circle").data(pts).join("circle").attr("cx", (p) => x(p.mid)).attr("cy", (p) => y(p[key])).attr("r", 2.6);
      // Primer y último valor
      const f = pts[0], l = pts[pts.length - 1], up = key === "desaprueba";
      g.append("text").attr("class", "op-end").attr("x", x(f.mid) - 5).attr("y", y(f[key]) + (up ? -6 : 13)).attr("text-anchor", "end").text(pct(f[key]));
      g.append("text").attr("class", "op-end").attr("x", x(l.mid) + 5).attr("y", y(l[key]) + 4).attr("text-anchor", "start").text(pct(l[key]));
    }
    // Leyenda
    const lg = svg.append("g").attr("class", "op-legend").attr("transform", `translate(${m.l + 4},${m.t - 9})`);
    [["Aprueba", "op-ap", 0], ["Desaprueba", "op-des", 70]].forEach(([t, cls, dx]) => {
      const it = lg.append("g").attr("class", cls).attr("transform", `translate(${dx},0)`);
      it.append("line").attr("class", "op-line").attr("x1", 0).attr("x2", 14).attr("y1", -3).attr("y2", -3);
      it.append("text").attr("x", 18).attr("y", 0).text(t);
    });
    // Zona sensible: una franja vertical por encuesta
    const xs = pts.map((p) => x(p.mid));
    const hits = svg.append("g").selectAll("rect").data(pts).join("rect").attr("class", "op-hit")
      .attr("x", (p, i) => (i ? (xs[i - 1] + xs[i]) / 2 : m.l)).attr("y", m.t)
      .attr("width", (p, i) => (i < xs.length - 1 ? (xs[i] + xs[i + 1]) / 2 : VW - m.r) - (i ? (xs[i - 1] + xs[i]) / 2 : m.l))
      .attr("height", H - m.b - m.t);
    hover(hits, (p) => `<b>Gallup · campo ${esc(rango(p.inicio, p.fin))}</b><br><span class="op-k op-ap-t">Aprueba: <b>${pct(p.aprueba)}</b></span><br><span class="op-k op-des-t">Desaprueba: <b>${pct(p.desaprueba)}</b></span>`);
    hits.on("pointerenter.g pointermove.g click.g focus.g", (e, p) => guide.attr("x1", x(p.mid)).attr("x2", x(p.mid)).attr("visibility", "visible"))
      .on("pointerleave.g blur.g", () => guide.attr("visibility", "hidden"));
  }

  // C: tres barras NBC News/SurveyMonkey
  function chartC(node) {
    const s = S.nbc_desaprobacion_fuerte_inmigracion; if (!s) return;
    const pts = s.puntos || [];
    const H = 180, m = { t: 18, r: 10, b: 24, l: 30 };
    const svg = d3.select(node).append("svg").attr("viewBox", `0 0 ${VW} ${H}`).attr("class", "op-chart");
    const x = d3.scaleBand(pts.map((p) => p.periodo), [m.l, VW - m.r]).padding(0.38);
    const y = d3.scaleLinear([0, 100], [H - m.b, m.t]);
    yAxis(svg, y, m, VW);
    svg.append("g").attr("class", "op-xaxis").selectAll("text").data(pts).join("text")
      .attr("x", (p) => x(p.periodo) + x.bandwidth() / 2).attr("y", H - m.b + 15).text((p) => p.periodo);
    const bars = svg.append("g").selectAll("g").data(pts).join("g").attr("class", "op-bar");
    bars.append("rect").attr("class", "op-fill-des").attr("x", (p) => x(p.periodo)).attr("width", x.bandwidth())
      .attr("y", (p) => y(p.valor)).attr("height", (p) => y(0) - y(p.valor)).attr("rx", 2);
    bars.append("text").attr("class", "op-val").attr("x", (p) => x(p.periodo) + x.bandwidth() / 2).attr("y", (p) => y(p.valor) - 5).text((p) => pct(p.valor));
    hover(svg.append("g").selectAll("rect").data(pts).join("rect").attr("class", "op-hit")
      .attr("x", (p) => x(p.periodo) - (x.step() * x.paddingInner()) / 2).attr("width", x.step()).attr("y", m.t).attr("height", H - m.b - m.t),
    (p) => `<b>NBC News/SurveyMonkey · campo ${esc(p.periodo)}</b><br>Desaprueba con fuerza: <b>${pct(p.valor)}</b>`);
  }

  function yAxis(svg, y, m, w) {
    const g = svg.append("g").attr("class", "op-yaxis");
    g.selectAll("line").data([0, 25, 50, 75, 100]).join("line").attr("x1", m.l).attr("x2", w - m.r).attr("y1", y).attr("y2", y);
    g.selectAll("text").data([0, 25, 50, 75, 100]).join("text").attr("x", m.l - 5).attr("y", (v) => y(v) + 3.5).text((v) => `${v} %`);
  }

  // ---------- Tablas ----------
  function tabla(puntos, cols) {
    return `<div class="op-table-wrap"><table class="op-table"><thead><tr>${cols.map((c) => `<th class="${c.cls || ""}">${esc(c.t)}</th>`).join("")}</tr></thead>
      <tbody>${(puntos || []).map((p) => `<tr>${cols.map((c) => `<td class="${c.cls || ""}">${c.f(p)}</td>`).join("")}</tr>`).join("")}</tbody></table></div>`;
  }
  const colAp = { t: "Aprueba", cls: "num op-ap-t", f: (p) => pct(p.aprueba) };
  const colDes = { t: "Desaprueba", cls: "num op-des-t", f: (p) => pct(p.desaprueba) };
  const colSrc = { t: "Fuente", f: (p) => srcLinks(p.fuente_id) };

  // ---------- Panel ----------
  function destacadoHtml() {
    if (!dest) return "";
    const cifra = (String(dest.texto || "").match(/\d+(?:[.,]\d+)?\s?%/) || [""])[0].replace(/\s?%/, " %");
    return `<div class="op-dest">
      ${cifra ? `<div class="op-big" aria-hidden="true">${esc(cifra)}</div>` : ""}
      <div class="op-dest-body">
        <div class="op-dest-title">${esc(dest.titulo)}</div>
        <p>${esc(dest.texto)}</p>
        <div class="fu-tags">
          ${FK.extLink(dest.enlace_principal, "Leer en The Washington Post", "op-main")} <span class="fu-tag fu-pay">Requiere suscripción</span>
          ${FK.safeUrl(dest.enlace_alternativo) ? FK.extLink(dest.enlace_alternativo, "Leer copia abierta", "fu-alt") : ""}
        </div>
        ${FK.srcChips(dest.fuentes_ids, byId)}
      </div>
    </div>`;
  }

  function build() {
    const sA = S.gallup_inmigracion_algo_bueno, sB = S.gallup_aprobacion_trump_2025, sC = S.nbc_desaprobacion_fuerte_inmigracion;
    const t26 = S.aprobacion_trump_2026_otras, tInm = S.aprobacion_trump_inmigracion;
    panel.html(`<button class="pp-close" aria-label="Cerrar">×</button>
      <div class="pp-tag fu-tag-head">Opinión pública</div>
      <h3>${esc(data.titulo || "Opinión pública: inmigración y Trump")}</h3>
      ${data.fecha ? `<div class="fu-fecha">Actualizado: ${esc(FK.fmtFecha(data.fecha))}</div>` : ""}
      ${data.nota ? `<p class="fu-nota">${esc(data.nota)}</p>` : ""}
      ${destacadoHtml()}
      ${(data.hallazgos_clave || []).length ? `<h4 class="vi-h4">Hallazgos clave</h4><div class="vi-cards">${data.hallazgos_clave.map((h) => FK.hallazgoHtml(h, byId)).join("")}</div>` : ""}
      <h4 class="vi-h4">Datos</h4>
      ${sA ? `<figure class="op-fig" id="op-chart-a"><figcaption>¿La inmigración es algo bueno para el país? (Gallup)</figcaption>
        <div class="op-svg"></div><div class="op-foot">Porcentaje que responde “algo bueno”. Fuente: Gallup (${srcLinks(sA.fuente_id)})</div></figure>` : ""}
      ${sB ? `<figure class="op-fig" id="op-chart-b"><figcaption>Aprobación de Trump, 2025 (Gallup)</figcaption>
        <div class="op-svg"></div><div class="op-foot">${esc(sB.nota || "")} Fuente: Gallup (${srcLinks(sB.fuente_id)})</div></figure>` : ""}
      ${t26 ? `<div class="op-fig"><div class="op-cap">Aprobación de Trump en 2026 (otras encuestadoras)</div>
        <div class="op-foot op-foot-top">Encuestadoras distintas, con métodos y poblaciones distintas: no forman una serie.</div>
        ${tabla(t26.puntos, [{ t: "Encuestadora · población", f: (p) => `${esc(p.encuestadora).replace(/\//g, "/<wbr>")}<span class="op-pob">${esc(p.poblacion)}</span>` },
          { t: "Campo", f: (p) => esc(p.campo) }, colAp, colDes, colSrc])}</div>` : ""}
      ${sC ? `<figure class="op-fig" id="op-chart-c"><figcaption>Desaprueba con fuerza el manejo de la inmigración por parte de Trump (NBC News/SurveyMonkey)</figcaption>
        <div class="op-svg"></div><div class="op-foot">${esc(sC.nota || "")} Fuente: NBC News/SurveyMonkey (${srcLinks(sC.fuente_id)})</div></figure>` : ""}
      ${tInm ? `<div class="op-fig"><div class="op-cap">Aprobación de Trump en inmigración</div>
        ${tabla(tInm.puntos, [{ t: "Encuestadora", f: (p) => esc(p.encuestadora).replace(/\//g, "/<wbr>") }, { t: "Campo", f: (p) => esc(p.campo) }, colAp, colDes, colSrc])}</div>` : ""}
      <h4 class="vi-h4">Fuentes</h4>
      ${FK.legendHtml()}
      <input type="search" class="fu-search" placeholder="Buscar por título, medio, autor o resumen" aria-label="Buscar fuentes de opinión pública">
      <div class="fu-count" aria-live="polite"></div>
      <div class="fu-groups"></div>`);
    chartA(panel.select("#op-chart-a .op-svg").node());
    chartB(panel.select("#op-chart-b .op-svg").node());
    chartC(panel.select("#op-chart-c .op-svg").node());
    panel.select(".pp-close").on("click", () => toggle.close());
    panel.select(".fu-search").on("input", function () { query = FK.norm(this.value.trim()); renderList(); });
    panel.on("click", (e) => {
      const chip = e.target.closest(".fu-chip");
      if (chip && chip.dataset.src) goToSource(chip.dataset.src);
    });
    panel.on("scroll", hideTip);
    renderList();
  }

  function renderList() {
    const shown = fuentes.filter(matches);
    panel.select(".fu-count").text(shown.length === fuentes.length ? `${shown.length} fuentes` : `${shown.length} de ${fuentes.length} fuentes`);
    panel.select(".fu-groups").html(FK.groupsHtml(shown, categorias, openGroups, {}) || '<p class="fu-empty">Ninguna fuente coincide con la búsqueda.</p>');
    FK.trackGroups(panel, openGroups);
  }

  function goToSource(id) {
    const f = byId.get(id);
    if (!f) return;
    if (!matches(f)) { query = ""; panel.select(".fu-search").property("value", ""); }
    openGroups.add(f.categoria || "Otras");
    renderList();
    FK.flashItem(panel.node(), id);
  }

  const toggle = FK.togglePanel(panel, btn, onOpen);
  const close0 = toggle.close;
  toggle.close = () => { hideTip(); close0(); };
  build();

  return { byId, goToSource, open: toggle.open, close: toggle.close, isOpen: toggle.isOpen };
}
