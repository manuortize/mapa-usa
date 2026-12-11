// Vista "Infografía" de cada capa y sección (mismo modelo que la de "Muertes vinculadas a ICE", js/muertes.js).
// - Componente común (Infografia): ventana casi a pantalla completa (#ig-info), encabezado (título y fecha de los
//   datos), pie con las fuentes enlazadas, botón "Descargar PNG" (html2canvas, infografía entera) y tooltip.
// - Selector "Mapa | Infografía" o "Lista | Infografía" (#side-view) encima del panel lateral, según el pane abierto.
//   El pane "muertes" tiene su propio selector y no lo usa.
// - Todas las cifras se calculan a partir de los archivos de cada capa; si un dato no está, no se muestra.
// Usa esc(), link(), monthIdx(), monthLabel(), fechaLarga(), catOf(), ICE_CATS, isUnconfirmed() y TL_MONTHS de
// js/ice.js, FK de js/fuentes-comun.js y Side de js/layout.js.

const Infografia = (() => {
  const info = d3.select("#ig-info"), sheet = d3.select("#ig-info-sheet"), barLabel = info.select(".mu-info-bar span");
  const tip = d3.select("body").append("div").attr("class", "mu-tip").attr("hidden", true);
  const defs = new Map();
  const closeListeners = [];
  let current = null;

  // ---------- Piezas comunes ----------
  const fmtN = (n) => d3.format(",")(n).replace(/,/g, " ");
  const head = (d) => `<header class="mi-head">
      <div class="mi-kicker">${esc(d.kicker)}</div>
      <h2>${esc(d.title)}</h2>
      ${d.sub ? `<p class="mi-sub">${esc(d.sub)}</p>` : ""}
      ${d.fecha ? `<div class="mi-date">Datos al ${esc(fechaLarga(d.fecha))}</div>` : ""}
      ${d.periodo ? `<div class="mi-date">${esc(d.periodo)}</div>` : ""}
      ${d.nota ? `<p class="mi-nota">${esc(d.nota)}</p>` : ""}
    </header>`;
  // Fuentes del pie: sin repetir URL (se compara sin protocolo, www. ni / final)
  const normUrl = (u) => String(u || "").replace(/^https?:\/\/(www\.)?/i, "").replace(/\/$/, "");
  function foot(d) {
    const seen = new Set(), list = [];
    (d.fuentes || []).forEach((f) => {
      if (!/^https?:\/\//i.test(f.url || "")) return;
      const k = normUrl(f.url);
      if (seen.has(k)) return;
      seen.add(k); list.push(f);
    });
    return `<footer class="mi-foot">
      ${(d.verif || []).length ? `<p><b>${esc(d.verifTitle || "Verificación")}.</b> ${d.verif.map((v) => `${esc(v.label)}: <b>${v.n}</b>`).join(" · ")}.</p>` : ""}
      ${(d.footNotes || []).map((t) => `<p>${esc(t)}</p>`).join("")}
      ${list.length ? `<p class="ig-src-h"><b>Fuentes (${list.length})</b></p>
        <ol class="ig-srcs">${list.map((f) => `<li>${link(f.url, f.nombre || normUrl(f.url))}</li>`).join("")}</ol>` : ""}
      <p>Archivo${/ y /.test(d.archivo) ? "s" : ""}: ${esc(d.archivo)}.</p>
    </footer>`;
  }
  // Tarjetas de cifras grandes
  const cifras = (items) => `<div class="mi-cifras">${items.map((c) => `<div class="mi-cifra"${c.color ? ` style="--mc:${c.color}"` : ""}>
      <b>${esc(typeof c.n === "number" ? fmtN(c.n) : c.n)}</b><span class="mi-det">${esc(c.label)}</span>
      ${c.sub ? `<span class="mi-src">${c.sub}</span>` : ""}</div>`).join("")}</div>`;
  // Barras horizontales en HTML (se ajustan al ancho y salen bien en el PNG)
  function hbars(rows, { unit = "", max } = {}) {
    const m = max || d3.max(rows, (r) => r.n) || 1;
    return `<div class="ig-hbars">${rows.map((r) => `<div class="ig-hrow">
        <span class="ig-hl">${esc(r.label)}</span>
        <span class="ig-ht"><i style="width:${(r.n / m) * 100}%;${r.color ? `background:${r.color}` : ""}"></i></span>
        <b class="ig-hv">${fmtN(r.n)}${unit}</b></div>`).join("")}</div>`;
  }
  const countBy = (arr, f) => d3.rollups(arr, (v) => v.length, f).sort((a, b) => b[1] - a[1] || String(a[0]).localeCompare(String(b[0]), "es"));
  const sec = (title, body, cap = "") => `<section class="mi-sec"><h3>${esc(title)}</h3>${cap ? `<p class="mi-cap">${esc(cap)}</p>` : ""}${body}</section>`;

  const showTip = (e, html) => {
    tip.html(html).attr("hidden", null);
    const r = tip.node().getBoundingClientRect();
    tip.style("left", `${Math.min(e.clientX + 12, innerWidth - r.width - 6)}px`).style("top", `${Math.max(6, e.clientY - r.height - 10)}px`);
  };
  const hideTip = () => tip.attr("hidden", true);

  // Barras por mes (ene 2025 – dic 2026), apiladas por serie. rows: [{mi, valores por key}], keys: [{key,label,color}]
  function monthBars(node, rows, keys, { label = "casos" } = {}) {
    const Wd = 1000, Hd = 200, m = { l: 40, r: 10, t: keys.length > 1 ? 30 : 10, b: 26 };
    const months = d3.range(TL_MONTHS);
    const byM = new Map(rows.map((r) => [r.mi, r]));
    const data = months.map((mi) => { const o = { mi }; keys.forEach((k) => { o[k.key] = (byM.get(mi) || {})[k.key] || 0; }); return o; });
    const stack = d3.stack().keys(keys.map((k) => k.key))(data);
    const x = d3.scaleBand().domain(months).range([m.l, Wd - m.r]).padding(0.25);
    const y = d3.scaleLinear().domain([0, d3.max(data, (r) => d3.sum(keys, (k) => r[k.key])) || 1]).nice().range([Hd - m.b, m.t]);
    const svg = d3.select(node).append("svg").attr("viewBox", [0, 0, Wd, Hd]).attr("class", "mi-svg").attr("role", "img").attr("aria-label", `${label} por mes`);
    svg.append("g").attr("class", "mi-grid").attr("transform", `translate(${m.l},0)`)
      .call(d3.axisLeft(y).ticks(4).tickSize(-(Wd - m.l - m.r)).tickFormat(d3.format("d"))).select(".domain").remove();
    stack.forEach((s, i) => {
      svg.append("g").attr("fill", keys[i].color).selectAll("rect").data(s.filter((v) => v[1] > v[0])).join("rect")
        .attr("x", (v) => x(v.data.mi)).attr("width", x.bandwidth()).attr("y", (v) => y(v[1])).attr("height", (v) => y(v[0]) - y(v[1]))
        .on("mousemove", (e, v) => showTip(e, `<b>${monthLabel(v.data.mi)}</b><br>${esc(keys.length > 1 ? keys[i].label + ": " : "")}${v.data[s.key]} ${esc(label)}`))
        .on("mouseleave", hideTip);
    });
    svg.append("g").attr("class", "mi-axis").attr("transform", `translate(0,${Hd - m.b + 2})`)
      .call(d3.axisBottom(x).tickValues(months.filter((mi) => mi % 3 === 0)).tickFormat(monthLabel).tickSizeOuter(0)).select(".domain").remove();
    if (keys.length > 1) {
      const lg = svg.append("g").attr("class", "mi-legend").attr("transform", `translate(${m.l},12)`);
      let off = 0;
      keys.forEach((k) => {
        const g = lg.append("g").attr("transform", `translate(${off},0)`);
        g.append("rect").attr("width", 10).attr("height", 10).attr("y", -8).attr("fill", k.color);
        g.append("text").attr("x", 14).text(k.label);
        off += 30 + k.label.length * 6.2;
      });
    }
  }

  // ---------- Ventana ----------
  function register(key, def) { defs.set(key, def); }
  function show(key) {
    const def = defs.get(key);
    if (!def) return;
    current = key;
    const d = def.build();
    current = { key, d, def };
    sheet.attr("style", `--mc:${d.color || "#3f3f46"}`).html(`${head(d)}<div class="ig-body">${d.body}</div>${foot(d)}`);
    (d.after || []).forEach((f) => f(sheet.node()));
    barLabel.text(`Infografía · ${d.barLabel || d.kicker}`);
    info.select(".mu-info-close").text(`Volver ${d.back || "al mapa"} ✕`);
    info.attr("aria-label", `Infografía: ${d.title}`).property("hidden", false);
    sheet.node().scrollTop = 0;
    info.select(".mu-info-close").node().focus();
  }
  function close() {
    if (info.property("hidden")) return;
    info.property("hidden", true);
    hideTip();
    current = null;
    closeListeners.forEach((f) => f());
  }
  info.select(".mu-info-close").on("click", close);
  info.on("click", (e) => { if (e.target === info.node()) close(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !info.property("hidden")) close(); });
  // Las notas (i) de la infografía se abren al tocar
  sheet.on("click.ignote", (e) => {
    const b = e.target.closest(".mi-i");
    sheet.selectAll(".mi-i").filter(function () { return this !== b; }).attr("aria-expanded", "false");
    if (b) b.setAttribute("aria-expanded", String(b.getAttribute("aria-expanded") !== "true"));
  });

  // Descargar PNG: la infografía entera (en la copia se quita el scroll del contenedor)
  function downloadPng() {
    if (!current) return;
    const btn = info.select(".mu-info-png");
    if (typeof html2canvas !== "function") { btn.text("No se pudo cargar html2canvas"); return; }
    btn.property("disabled", true).text("Generando…");
    const node = sheet.node(), fullH = node.scrollHeight, fullW = node.scrollWidth, { key, d } = current;
    html2canvas(node, { scale: 2, backgroundColor: "#ffffff", useCORS: true, width: fullW, height: fullH,
      windowWidth: Math.max(innerWidth, fullW), windowHeight: Math.max(innerHeight, fullH) + 100,
      onclone: (doc) => {
        const el = doc.getElementById("ig-info-sheet");
        el.classList.add("mi-print");
        el.style.overflow = "visible"; el.style.height = "auto"; el.style.flex = "none";
        const win = el.closest(".mu-info-win"); win.style.height = "auto"; win.style.overflow = "visible";
        const ov = doc.getElementById("ig-info"); ov.style.position = "absolute"; ov.style.height = "auto"; ov.style.alignItems = "flex-start";
      } }).then((canvas) => {
      const url = canvas.toDataURL("image/png");
      info.attr("data-png-bytes", url.length); // para las pruebas
      const a = document.createElement("a");
      a.href = url; a.download = `infografia-${key}-${d.fecha || "datos"}.png`;
      document.body.appendChild(a); a.click(); a.remove();
      btn.property("disabled", false).text("Descargar PNG");
    }).catch((err) => { btn.property("disabled", false).text("Error al generar el PNG"); console.error(err); });
  }
  info.select(".mu-info-png").on("click", downloadPng);

  return { register, show, close, onClose: (f) => closeListeners.push(f), get current() { return current && current.key; },
    fmtN, cifras, hbars, countBy, sec, monthBars, showTip, hideTip };
})();

// ---------- Infografías de cada capa y sección ----------
function initInfografias({ ice, casos, ciudadanos, propublica, fuentes, videos, opinion, casosLayer, cdLayer }) {
  const IG = Infografia;
  const { cifras, hbars, countBy, sec, monthBars, fmtN } = IG;
  const css = (v) => getComputedStyle(document.documentElement).getPropertyValue(v).trim() || "#3f3f46";
  const C = {
    caso: css("--c-caso"), cd: css("--c-cd"), cdNv: css("--c-cd-nv"), pp: css("--c-pp-dark"),
    op: css("--c-op"), res: css("--c-res"), ctx: css("--c-ctx"), gr: css("--c-gr"),
    ap: css("--op-ap"), des: css("--op-des"), bueno: css("--op-bueno"),
    af: { "Evidencia": css("--af-ev"), "Opinión experta": css("--af-op"), "Dato oficial no verificado": css("--af-dov") },
  };
  const iso = (s) => /^\d{4}-\d{2}(-\d{2})?$/.test(s || "");
  const periodoDe = (fechas) => {
    const f = fechas.filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s)).sort();
    return f.length ? `Del ${fechaLarga(f[0])} al ${fechaLarga(f[f.length - 1])}` : "";
  };

  // 1. California: línea del tiempo (eventos)
  const evs = ice.features.map((f) => f.properties).filter((p) => p.capa === "evento");
  const grs = ice.features.map((f) => f.properties).filter((p) => p.capa === "grupo");
  const CAL_CATS = [
    { key: "operativo", label: ICE_CATS.operativo.label, color: C.op },
    { key: "resistencia", label: ICE_CATS.resistencia.label, color: C.res },
    { key: "contexto", label: ICE_CATS.contexto.label, color: C.ctx },
  ];
  IG.register("california", { build() {
    const catColor = (tipo) => CAL_CATS.find((c) => c.key === catOf(tipo)).color;
    const byMonth = d3.rollups(evs.filter((p) => iso(p.fecha_inicio)), (v) => {
      const o = {}; CAL_CATS.forEach((c) => { o[c.key] = v.filter((p) => catOf(p.tipo) === c.key).length; }); return o;
    }, (p) => monthIdx(p.fecha_inicio)).map(([mi, o]) => ({ mi, ...o }));
    // Ciudad: localidad sin el barrio entre paréntesis ("Los Ángeles (Westlake)" → "Los Ángeles")
    const ciudad = (p) => String(p.localidad || "").replace(/\s*\(.*\)\s*$/, "").trim();
    const ciudades = countBy(evs.filter((p) => p.localidad), ciudad);
    const top = ciudades.slice(0, 10);
    const conf = evs.filter((p) => /^confirmado/i.test(p.estado_verificacion || "")).length;
    const unc = evs.filter(isUnconfirmed).length;
    const otros = evs.length - conf - unc;
    const lit = countBy(evs, (p) => p.estado_verificacion || "—");
    return {
      kicker: "California · línea del tiempo", barLabel: "California: eventos", color: C.op,
      title: "Eventos de ICE en California", periodo: periodoDe(evs.map((p) => p.fecha_inicio)),
      body: cifras([
        { n: evs.length, label: "eventos", color: "#1f2328" },
        ...CAL_CATS.map((c) => ({ n: evs.filter((p) => catOf(p.tipo) === c.key).length, label: c.label, color: c.color })),
      ])
        + sec("Eventos por tipo", hbars(countBy(evs, (p) => p.tipo).map(([t, n]) => ({ label: t, n, color: catColor(t) }))),
          "Color según la categoría del mapa: operativo federal, resistencia / respuesta y contexto.")
        + sec("Eventos por mes de inicio", '<div class="ig-months"></div>')
        + sec(`Ciudades con más eventos (${top.length} de ${ciudades.length})`, hbars(top.map(([c, n]) => ({ label: c, n }))),
          "Los barrios se cuentan en su ciudad (por ejemplo, Westlake y Van Nuys en Los Ángeles).")
        + sec("Estado de verificación (campo estado_verificacion)", `<ul class="ig-plain">${lit.map(([v, n]) => `<li><b>${n}</b> ${esc(v)}</li>`).join("")}</ul>`),
      after: [(n) => monthBars(n.querySelector(".ig-months"), byMonth, CAL_CATS, { label: "eventos" })],
      verifTitle: `Verificación de los ${evs.length} eventos`,
      verif: [{ label: "Confirmado (con o sin aclaración)", n: conf }, { label: "Sin confirmar o no verificado", n: unc }, ...(otros ? [{ label: "Otros", n: otros }] : [])],
      fuentes: evs.flatMap((p) => [{ nombre: p.fuente_1, url: p.url_1 }, { nombre: p.fuente_2, url: p.url_2 }]),
      archivo: "California_ICE_mapa.geojson (eventos)",
    };
  } });

  // 2. California: grupos de resistencia
  IG.register("grupos", { build() {
    return {
      kicker: "California · grupos de resistencia", barLabel: "California: grupos", color: C.gr,
      title: "Grupos de resistencia en California",
      body: cifras([{ n: grs.length, label: "grupos" }, { n: new Set(grs.map((p) => p.tipo)).size, label: "tipos distintos" }])
        + sec("Grupos por tipo", hbars(countBy(grs, (p) => p.tipo).map(([t, n]) => ({ label: t, n, color: C.gr }))), "Tal como aparecen en el campo «tipo».")
        + sec("Grupos por región", hbars(countBy(grs, (p) => p.region).map(([t, n]) => ({ label: t, n, color: C.gr }))))
        + sec("Área de acción de cada grupo", `<table class="ig-table"><thead><tr><th>Grupo</th><th>Tipo</th><th>Área de acción</th></tr></thead>
            <tbody>${[...grs].sort((a, b) => a.region.localeCompare(b.region, "es") || a.nombre.localeCompare(b.nombre, "es"))
              .map((p) => `<tr><td>${esc(p.nombre)}</td><td>${esc(p.tipo)}</td><td>${esc(p.area_de_accion)}</td></tr>`).join("")}</tbody></table>`),
      fuentes: grs.map((p) => ({ nombre: `${p.nombre}: ${p.fuente}`, url: p.url })),
      archivo: "California_ICE_mapa.geojson (grupos)",
    };
  } });

  // 3. Casos emblemáticos
  const cm = casos.metadata || {};
  const cs = casos.features.map((f) => f.properties).sort((a, b) => a.orden - b.orden);
  IG.register("casos", { build() {
    const sinV = cs.filter((p) => p.sin_verificar);
    return {
      kicker: "Casos emblemáticos", color: C.caso, title: cm.titulo || "Casos emblemáticos", fecha: cm.fecha,
      body: sec("Los 10 casos en el tiempo", '<div class="ig-casos-tl"></div>', "Fecha de inicio de cada caso. Clic en un número para verlo en el mapa.")
        + sec("Impacto en la opinión pública", `<div class="ig-cards">${cs.map((p) => `<article class="ig-card">
            <div class="ig-card-h"><span class="ig-num">${p.orden}</span><div><b>${esc(p.titulo)}</b>
              <span class="ig-meta">${esc(p.fecha_texto)} · ${esc(p.lugar)}</span></div></div>
            ${p.que_paso ? `<p class="ig-que"><b>Qué pasó:</b> ${linkify(p.que_paso, p.enlaces_texto)}</p>` : ""}
            ${p.impacto ? `<p class="ig-imp"><b>Impacto en la opinión pública:</b> ${linkify(p.impacto, p.enlaces_texto)}</p>` : ""}
            <p class="ig-enc">${p.encuestadoras && p.encuestadoras.length ? `Encuestadoras: <b>${Array.isArray(p.encuestadoras)
              ? p.encuestadoras.map((e) => link(e.url, e.nombre)).join("; ") : esc(p.encuestadoras)}</b>` : "Encuestadora: no consta en el archivo"}</p>
          </article>`).join("")}</div>`, "Qué pasó, cuándo y dónde; después, el impacto en la opinión pública de cada caso, con sus encuestadoras."),
      after: [drawCasosTl],
      verifTitle: "Verificación",
      verif: [{ label: "Casos con algún dato sin verificar (campo sin_verificar)", n: sinV.length }, { label: "Sin ese campo", n: cs.length - sinV.length }],
      footNotes: [cm.nota].filter(Boolean),
      fuentes: cs.flatMap((p) => p.fuentes || []),
      archivo: "Casos_emblematicos_ICE.geojson",
    };
  } });
  function drawCasosTl(node) {
    const Wd = 1000, Hd = 124, m = { l: 40, r: 30 };
    const t0 = new Date(TL_YEAR0, 0, 1), t1 = new Date(TL_YEAR0, TL_MONTHS, 1);
    const x = d3.scaleTime().domain([t0, t1]).range([m.l, Wd - m.r]);
    const svg = d3.select(node.querySelector(".ig-casos-tl")).append("svg").attr("viewBox", [0, 0, Wd, Hd]).attr("class", "mi-svg")
      .attr("role", "img").attr("aria-label", "Línea del tiempo de los 10 casos emblemáticos");
    const yLine = 92;
    svg.append("line").attr("class", "mi-row").attr("x1", m.l).attr("x2", Wd - m.r).attr("y1", yLine).attr("y2", yLine);
    const placed = [];
    cs.filter((p) => iso(p.fecha_inicio)).forEach((p) => {
      const px = x(new Date(p.fecha_inicio));
      let lvl = 0;
      while (placed.some((q) => q.lvl === lvl && Math.abs(q.px - px) < 26)) lvl++;
      placed.push({ px, lvl, p });
    });
    placed.forEach(({ px, lvl, p }) => {
      const cy = yLine - 16 - lvl * 24;
      const g = svg.append("g").attr("class", "ig-tl-dot").attr("tabindex", 0).attr("role", "button")
        .attr("aria-label", `${p.orden}. ${p.titulo}, ${p.fecha_texto}`);
      g.append("line").attr("x1", px).attr("x2", px).attr("y1", cy).attr("y2", yLine).attr("stroke", C.caso).attr("stroke-width", 1);
      g.append("circle").attr("cx", px).attr("cy", cy).attr("r", 10).attr("fill", C.caso);
      g.append("text").attr("x", px).attr("y", cy).attr("dy", "0.35em").attr("text-anchor", "middle").attr("fill", "#fff").attr("font-size", 11).attr("font-weight", 700).text(p.orden);
      g.on("mousemove", (e) => IG.showTip(e, `<b>${p.orden}. ${esc(p.titulo)}</b><br>${esc(p.fecha_texto)}`)).on("mouseleave", IG.hideTip)
        .on("click keydown", (e) => { if (e.type === "keydown" && e.key !== "Enter") return; IG.close(); casosLayer && casosLayer.openById(p.id); });
    });
    svg.append("g").attr("class", "mi-axis").attr("transform", `translate(0,${yLine + 6})`)
      .call(d3.axisBottom(x).tickValues(d3.timeMonth.every(3).range(t0, t1)).tickFormat((t) => monthLabel((t.getFullYear() - TL_YEAR0) * 12 + t.getMonth())).tickSizeOuter(0))
      .select(".domain").remove();
  }

  // 4. Ciudadanos detenidos (con nombre)
  const dm = ciudadanos.metadata || {};
  const cdAll = ciudadanos.features.map((f) => f.properties);
  const NV = /^no verificado/i;
  IG.register("ciudadanos", { build() {
    const cd = cdAll.filter((p) => !NV.test(p.verificacion || ""));
    const apart = cdAll.filter((p) => NV.test(p.verificacion || ""));
    const dep = cd.filter((p) => /^sí/i.test(p.deportado || ""));
    const destinos = countBy(dep, (p) => p.destino || "no consta");
    const valores = (dm.valores_verificacion || [...new Set(cd.map((p) => p.verificacion))]).filter((v) => !NV.test(v));
    const byMonth = d3.rollups(cd.filter((p) => iso(p.fecha_inicio)), (v) => v.length, (p) => monthIdx(p.fecha_inicio)).map(([mi, n]) => ({ mi, n }));
    const ppm = propublica.metadata || {};
    const ppCit = d3.sum(propublica.incidentes || [], (d) => d.ciudadanos || 0);
    const ppHasta = String(ppm.periodo || "").split(/\s+[–-]\s+/)[1] || "";
    return {
      kicker: "Ciudadanos detenidos", color: C.cd, title: dm.titulo || "Ciudadanos detenidos", fecha: dm.fecha,
      body: cifras([
        { n: cd.length, label: "casos con nombre (sin contar el no verificado)" },
        { n: dep.length, label: `deportados (de ${cd.length})` },
      ])
        + sec("Casos con nombre por estado de verificación", hbars(valores.map((v) => ({ label: v, n: cd.filter((p) => p.verificacion === v).length, color: C.cd }))))
        + sec("Deportados, por país de destino", hbars(destinos.map(([d, n]) => ({ label: d, n, color: C.cd }))),
          `Campo «destino» de los ${dep.length} casos con «deportado» = Sí.`)
        + sec("Casos con nombre por mes de la detención", '<div class="ig-months"></div>')
        + (ppCit ? `<aside class="ig-ref">Referencia: <b>${fmtN(ppCit)}</b> ciudadanos documentados por ProPublica${ppHasta ? ` hasta el ${esc(ppHasta)}` : ""}
            (${fmtN((propublica.incidentes || []).length)} incidentes). ${link(ppm.url, "Ver el recuento de ProPublica")}</aside>` : "")
        + (apart.length ? `<aside class="ig-apart"><b>Aparte (no se cuenta en los totales):</b> ${apart.map((p) =>
            `${esc(p.id)} ${esc(p.titulo)} · ${esc(p.verificacion)}${p.deportado ? ` · Deportado: ${esc(p.deportado)}` : ""}${p.destino ? ` (${esc(p.destino)})` : ""}`).join("; ")}</aside>` : ""),
      after: [(n) => monthBars(n.querySelector(".ig-months"), byMonth, [{ key: "n", label: "Casos", color: C.cd }], { label: "casos" })],
      verifTitle: `Verificación de los ${cd.length} casos`,
      verif: [...valores.map((v) => ({ label: v, n: cd.filter((p) => p.verificacion === v).length })),
        ...apart.length ? [{ label: `Aparte: ${apart[0].verificacion}`, n: apart.length }] : []],
      footNotes: [dm.nota].filter(Boolean),
      fuentes: cd.flatMap((p) => p.fuentes || []),
      archivo: "Ciudadanos_detenidos_ICE.geojson y Ciudadanos_ProPublica_519.json",
    };
  } });

  // 5. Recuento ProPublica
  IG.register("propublica", { build() {
    const pm = propublica.metadata || {};
    const inc = propublica.incidentes || [];
    const nCit = d3.sum(inc, (d) => d.ciudadanos || 0);
    const FLAGS = [["grabando", "Detenidos mientras grababan a los agentes"], ["menores", "Menores"],
      ["armas_control_multitudes", "Con armas de control de multitudes"], ["retenidos_sin_contacto", "Retenidos sin poder contactar a nadie"]];
    const byMonth = d3.rollups(inc.filter((d) => /^\d{4}-\d{2}/.test(d.mes || "")), (v) => d3.sum(v, (d) => d.ciudadanos), (d) => monthIdx(d.mes)).map(([mi, n]) => ({ mi, n }));
    const est = d3.rollups(inc, (v) => d3.sum(v, (d) => d.ciudadanos), (d) => d.estado).sort((a, b) => b[1] - a[1]);
    return {
      kicker: "Recuento ProPublica", color: C.pp, title: pm.titulo || "Recuento ProPublica",
      periodo: [pm.periodo ? `Periodo: ${pm.periodo}` : "", pm.extraido ? `Extraído: ${pm.extraido}` : ""].filter(Boolean).join(" · "),
      body: cifras([{ n: nCit, label: "ciudadanos detenidos" }, { n: inc.length, label: "detenciones distintas" }, { n: est.length, label: "estados" }])
        + sec("Personas con cada marca de ProPublica", hbars(FLAGS.map(([k, l]) => ({ label: `${l} (${inc.filter((d) => d[k] > 0).length} detenciones)`, n: d3.sum(inc, (d) => d[k] || 0), color: C.pp }))))
        + sec("Ciudadanos por mes", '<div class="ig-months"></div>')
        + sec(`Estados con más ciudadanos detenidos (10 de ${est.length})`, hbars(est.slice(0, 10).map(([e, n]) => ({ label: e, n, color: C.pp })))),
      after: [(n) => monthBars(n.querySelector(".ig-months"), byMonth, [{ key: "n", label: "Ciudadanos", color: C.pp }], { label: "ciudadanos" })],
      footNotes: ["Detención distinta: cada hecho en un mismo lugar y momento en que agentes retuvieron a uno o más ciudadanos (ProPublica lo llama «incident»).", (pm.metodo_propublica || "").replace(/^Cada incidente/, "Cada detención"), `Detenciones con fecha aproximada: ${inc.filter((d) => d.fecha_aproximada).length}.`].filter(Boolean),
      fuentes: [{ nombre: pm.fuente || "ProPublica", url: pm.url }],
      archivo: "Ciudadanos_ProPublica_519.json",
    };
  } });

  // 6. Fuentes (opinión pública)
  IG.register("fuentes", { build() {
    const fs = fuentes.fuentes || [];
    const recientes = [...fs].filter((f) => /^\d{4}-\d{2}/.test(f.fecha || "")).sort(FK.byDate).slice(0, 8);
    const cats = (fuentes.categorias || []).map((c) => [c, fs.filter((f) => f.categoria === c).length]);
    return {
      kicker: "Fuentes", color: C.caso, back: "a la lista", title: fuentes.titulo || "Fuentes", fecha: fuentes.fecha,
      body: cifras([{ n: fs.length, label: "fuentes" }, { n: cats.length, label: "categorías" }])
        + sec("Fuentes por categoría", hbars(cats.map(([c, n]) => ({ label: c, n, color: C.caso }))))
        + sec("Las más recientes", `<ol class="ig-recent">${recientes.map((f) => `<li><span class="ig-meta">${esc(FK.fmtFecha(f.fecha))}</span>
            ${link(f.url, f.titulo)} <span class="ig-meta">${esc(f.medio || "")}</span></li>`).join("")}</ol>`),
      verifTitle: "Verificación (campo verificado)",
      verif: [{ label: "Verificadas", n: fs.filter((f) => f.verificado === true).length }, { label: "Sin verificar", n: fs.filter((f) => f.verificado !== true).length }],
      footNotes: [fuentes.nota].filter(Boolean),
      fuentes: fs.map((f) => ({ nombre: `${f.medio ? f.medio + ": " : ""}${f.titulo}`, url: f.url })),
      archivo: "Fuentes_opinion_publica_ICE.json",
    };
  } });

  // 7. Videos y opinión
  IG.register("videos", { build() {
    const fs = videos.fuentes || [], hs = videos.hallazgos_clave || [];
    const tipos = countBy(fs, (f) => f.tipo_afirmacion || "Sin tipo");
    return {
      kicker: "Videos y opinión", color: C.cd, back: "a la lista", title: videos.titulo || "Videos y opinión", fecha: videos.fecha,
      body: sec("Hallazgos clave", `<div class="ig-cards">${hs.map((h) => `<article class="ig-card ig-hall ${FK.afirmCls(h.tipo_afirmacion)}">
            <div class="ig-card-t"><b>${esc(h.titulo)}</b>${FK.afirmTag(h.tipo_afirmacion)}</div>
            <p class="ig-imp">${esc(h.texto)}</p>
            ${h.advertencia ? `<p class="ig-warn">⚠ ${esc(h.advertencia)}</p>` : ""}
            ${(h.fuentes_ids || []).length ? `<p class="ig-meta">Fuentes: ${h.fuentes_ids.map(esc).join(", ")}</p>` : ""}
          </article>`).join("")}</div>`)
        + sec("Fuentes por tipo de afirmación", hbars(tipos.map(([t, n]) => ({ label: t, n, color: C.af[t] }))))
        + sec("Fuentes por categoría", hbars(countBy(fs, (f) => f.categoria).map(([c, n]) => ({ label: c, n, color: "#8a8a85" })))),
      verifTitle: "Tipo de afirmación de las fuentes", verif: tipos.map(([t, n]) => ({ label: t, n })),
      footNotes: [`Fuentes con «verificado» = sí: ${fs.filter((f) => f.verificado === true).length} de ${fs.length}.`, videos.nota].filter(Boolean),
      fuentes: fs.map((f) => ({ nombre: `${f.id}. ${f.medio ? f.medio + ": " : ""}${f.titulo}`, url: f.url })),
      archivo: "Fuentes_videos_ICE.json",
    };
  } });

  // 8. Opinión pública: inmigración y Trump. Un gráfico por serie; nunca se unen encuestadoras distintas en una línea.
  IG.register("opinion", { build() {
    const O = opinion, fs = O.fuentes || [], byFid = new Map(fs.map((f) => [f.id, f]));
    const dst = O.destacado || {};
    const big = (String(dst.texto || "").match(/\d+(?:[.,]\d+)?\s?%/) || [])[0];
    const series = Object.entries(O.series || {});
    const srcOf = (ids) => [].concat(ids || []).map((id) => byFid.get(id)).filter(Boolean)
      .map((f) => link(f.url, `${f.medio || f.id}${f.fecha ? `, ${FK.fmtFecha(f.fecha)}` : ""}`)).join(" · ");
    const tipos = countBy(fs, (f) => f.tipo_afirmacion || "Sin tipo");
    return {
      kicker: "Opinión pública", color: C.ap, back: "a la lista", title: O.titulo || "Opinión pública", fecha: O.fecha,
      body: `<section class="ig-dest">
          ${big ? `<b class="ig-big">${esc(big)}</b>` : ""}
          <div><h3>${esc(dst.titulo || "")}</h3><p>${esc(dst.texto || "")}</p>
          ${dst.enlace_principal ? `<p>${link(dst.enlace_principal, "Leer en The Washington Post")}${dst.enlace_alternativo ? ` · ${link(dst.enlace_alternativo, "enlace alternativo")}` : ""}</p>` : ""}</div>
        </section>`
        + series.map(([k, s]) => sec(s.titulo || k, `<div class="ig-serie" data-k="${esc(k)}"></div>
            ${s.nota ? `<p class="mi-cap">${esc(s.nota)}</p>` : ""}
            ${srcOf(s.fuente_id) ? `<p class="ig-meta">Fuente: ${srcOf(s.fuente_id)}</p>` : ""}`)).join(""),
      after: [(n) => series.forEach(([k, s]) => drawSerie(n.querySelector(`.ig-serie[data-k="${k}"]`), s, srcOf))],
      verifTitle: "Tipo de afirmación de las fuentes", verif: tipos.map(([t, n]) => ({ label: t, n })),
      footNotes: [O.nota].filter(Boolean),
      fuentes: fs.map((f) => ({ nombre: `${f.id}. ${f.medio ? f.medio + ": " : ""}${f.titulo}`, url: f.url })),
      archivo: "Opinion_inmigracion_Trump.json",
    };
  } });

  // Gráfico de una serie según la forma de sus puntos
  const KEYS = [["aprueba", "Aprueba", C.ap], ["desaprueba", "Desaprueba", C.des], ["algo_bueno", "Algo bueno", C.bueno], ["algo_malo", "Algo malo", C.des], ["valor", "%", C.des]];
  function drawSerie(node, s, srcOf) {
    const pts = s.puntos || [];
    if (!node || !pts.length) return;
    const keys = KEYS.filter(([k]) => pts.some((p) => p[k] != null));
    // a) Puntos de varias encuestadoras: un grupo por encuestadora, barras por levantamiento (sin líneas entre ellas)
    if (pts.some((p) => p.encuestadora)) {
      node.innerHTML = d3.groups(pts, (p) => p.encuestadora).map(([enc, ps]) => `<div class="ig-enc-g"><b>${esc(enc)}</b>
        ${ps.map((p) => `<div class="ig-enc-r"><span class="ig-meta">${esc(p.campo || "")}${p.poblacion ? ` · ${esc(p.poblacion)}` : ""}${p.fuente_id && srcOf(p.fuente_id) ? ` · ${srcOf(p.fuente_id)}` : ""}</span>
          ${hbars(keys.filter(([k]) => p[k] != null).map(([k, l, c]) => ({ label: l, n: p[k], color: c })), { unit: " %", max: 100 })}</div>`).join("")}</div>`).join("");
      return;
    }
    // b) Una sola encuestadora en el tiempo (inicio/fin): líneas en el punto medio del campo
    if (pts.some((p) => p.inicio)) {
      const Wd = 1000, Hd = 230, m = { l: 40, r: 140, t: 14, b: 26 };
      const mid = (p) => new Date((new Date(p.inicio).getTime() + new Date(p.fin || p.inicio).getTime()) / 2);
      const x = d3.scaleTime().domain(d3.extent(pts, mid)).range([m.l, Wd - m.r]);
      const y = d3.scaleLinear().domain([d3.min(pts, (p) => d3.min(keys, ([k]) => p[k])) - 5, d3.max(pts, (p) => d3.max(keys, ([k]) => p[k])) + 5]).nice().range([Hd - m.b, m.t]);
      const svg = d3.select(node).append("svg").attr("viewBox", [0, 0, Wd, Hd]).attr("class", "mi-svg").attr("role", "img").attr("aria-label", s.titulo || "");
      svg.append("g").attr("class", "mi-grid").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(5).tickSize(-(Wd - m.l - m.r)).tickFormat((v) => `${v} %`)).select(".domain").remove();
      keys.forEach(([k, l, c]) => {
        const ps = pts.filter((p) => p[k] != null);
        svg.append("path").datum(ps).attr("fill", "none").attr("stroke", c).attr("stroke-width", 2.2).attr("d", d3.line().x((p) => x(mid(p))).y((p) => y(p[k])));
        svg.append("g").selectAll("circle").data(ps).join("circle").attr("cx", (p) => x(mid(p))).attr("cy", (p) => y(p[k])).attr("r", 3.5).attr("fill", c)
          .on("mousemove", (e, p) => IG.showTip(e, `<b>${esc(l)}: ${p[k]} %</b><br>${esc(fechaLarga(p.inicio))} – ${esc(fechaLarga(p.fin || p.inicio))}`)).on("mouseleave", IG.hideTip);
        const last = ps[ps.length - 1];
        svg.append("text").attr("x", x(mid(last)) + 8).attr("y", y(last[k])).attr("dy", "0.35em").attr("fill", c).attr("font-size", 12).attr("font-weight", 700).text(`${l} ${last[k]} %`);
      });
      svg.append("g").attr("class", "mi-axis").attr("transform", `translate(0,${Hd - m.b + 4})`)
        .call(d3.axisBottom(x).ticks(d3.timeMonth.every(2)).tickFormat((t) => monthLabel((t.getFullYear() - TL_YEAR0) * 12 + t.getMonth())).tickSizeOuter(0)).select(".domain").remove();
      return;
    }
    // c) Una sola encuestadora por periodo o año: barras agrupadas, con línea de referencia si la hay
    const lab = (p) => String(p.anio ?? p.periodo ?? "");
    const Wd = 1000, Hd = 220, m = { l: 40, r: 10, t: 28, b: 26 };
    const x0 = d3.scaleBand().domain(pts.map(lab)).range([m.l, Wd - m.r]).padding(0.3);
    const x1 = d3.scaleBand().domain(keys.map(([k]) => k)).range([0, x0.bandwidth()]).padding(0.08);
    const y = d3.scaleLinear().domain([0, 100]).range([Hd - m.b, m.t]);
    const svg = d3.select(node).append("svg").attr("viewBox", [0, 0, Wd, Hd]).attr("class", "mi-svg").attr("role", "img").attr("aria-label", s.titulo || "");
    svg.append("g").attr("class", "mi-grid").attr("transform", `translate(${m.l},0)`).call(d3.axisLeft(y).ticks(4).tickSize(-(Wd - m.l - m.r)).tickFormat((v) => `${v} %`)).select(".domain").remove();
    pts.forEach((p) => keys.forEach(([k, l, c]) => {
      if (p[k] == null) return;
      const bx = x0(lab(p)) + x1(k);
      svg.append("rect").attr("x", bx).attr("width", x1.bandwidth()).attr("y", y(p[k])).attr("height", y(0) - y(p[k])).attr("fill", c)
        .on("mousemove", (e) => IG.showTip(e, `<b>${esc(lab(p))}</b><br>${esc(l)}: ${p[k]} %${p.nota ? `<br>${esc(p.nota)}` : ""}`)).on("mouseleave", IG.hideTip);
      svg.append("text").attr("x", bx + x1.bandwidth() / 2).attr("y", y(p[k]) - 5).attr("text-anchor", "middle").attr("font-size", 12).attr("font-weight", 700).attr("fill", "#1f2328").text(`${p[k]} %`);
    }));
    if (s.referencia && s.referencia.valor != null) {
      svg.append("line").attr("x1", m.l).attr("x2", Wd - m.r).attr("y1", y(s.referencia.valor)).attr("y2", y(s.referencia.valor)).attr("stroke", "#1f2328").attr("stroke-dasharray", "5 4");
      svg.append("text").attr("x", Wd - m.r).attr("y", y(s.referencia.valor) - 5).attr("text-anchor", "end").attr("font-size", 11).attr("fill", "#1f2328").text(`${s.referencia.etiqueta || "Referencia"}: ${s.referencia.valor} %`);
    }
    svg.append("g").attr("class", "mi-axis").attr("transform", `translate(0,${Hd - m.b + 2})`).call(d3.axisBottom(x0).tickSizeOuter(0)).select(".domain").remove();
    if (keys.length > 1) {
      const lg = svg.append("g").attr("class", "mi-legend").attr("transform", `translate(${m.l},12)`);
      keys.forEach(([, l, c], i) => { const g = lg.append("g").attr("transform", `translate(${i * 120},0)`); g.append("rect").attr("width", 10).attr("height", 10).attr("y", -8).attr("fill", c); g.append("text").attr("x", 14).text(l); });
    }
    const notas = pts.filter((p) => p.nota).map((p) => `${lab(p)}: ${p.nota}`);
    if (notas.length) node.insertAdjacentHTML("beforeend", `<p class="mi-cap">${notas.map(esc).join(" · ")}</p>`);
  }

  // ---------- Selector encima del panel lateral ----------
  // Pane → botones. "Mapa" o "Lista" vuelve a la vista normal; el resto abre su infografía.
  const VIEWS = {
    caso: [["Mapa"], ["Infografía", "casos"]],
    ciudadanos: [["Mapa"], ["Infografía", "ciudadanos"]],
    propublica: [["Mapa"], ["Infografía", "propublica"]],
    crono: [["Mapa"], ["Infografía: eventos", "california"], ["Infografía: grupos", "grupos"]],
    fuentes: [["Lista"], ["Infografía", "fuentes"]],
    videos: [["Lista"], ["Infografía", "videos"]],
    opinion: [["Lista"], ["Infografía", "opinion"]],
  };
  const bar = d3.select("#side-view");
  function renderBar(pane = Side.current) {
    const v = VIEWS[pane];
    bar.property("hidden", !v);
    if (!v) return;
    const cur = IG.current;
    bar.html(v.map(([label, key]) => `<button type="button" ${key ? `data-ig="${key}"` : ""} class="${(key ? cur === key : !cur) ? "on" : ""}">${esc(label)}</button>`).join(""));
    bar.selectAll("button").on("click", function () {
      if (this.dataset.ig) IG.show(this.dataset.ig); else IG.close();
      renderBar();
    });
  }
  Side.onChange((name) => { IG.close(); renderBar(name); });
  IG.onClose(() => renderBar());
  renderBar();
  return { show: IG.show, close: IG.close };
}
