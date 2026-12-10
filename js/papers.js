// Capa y sección "Papers" (data/Papers_ICE.json): investigación académica sobre ICE y el control migratorio.
// Mismo modelo que "Org Human Rights" (js/orgdh.js):
// - Vistas del panel (pane "papers", #pa-panel): Infografía · Mapa · Lista. Desde el menú se abre la Infografía
//   (ventana común de js/infografia.js, clave "papers").
// - Infografía: tres cifras (clic → Lista filtrada), botones por grupo con tarjetas de sus papers, línea de tiempo
//   2014–dic 2026 con franjas de los mandatos de Trump, barras "Por tema" (clic → Lista) y "Lo que no se encontró".
// - Mapa: ícono de libro por paper con lat/lon (color de su grupo), clusters, casillas por grupo y "Alcance nacional"
//   en la leyenda (#legend-pa). Ficha del paper en el panel, con "Copiar cita" y chips CE-xx.
// - PapersICE.sectionHtml(id): sección "Investigación académica" del panel de cada caso emblemático.
// Usa esc(), monthIdx(), fechaLarga(), MESES, tlLeft(), tlData(), TL_MONTHS (js/ice.js), FK (js/fuentes-comun.js),
// Infografia (js/infografia.js), Side (js/layout.js) y showTip()/hideTip() (js/map.js).

// Gancho global para casos.js (vacío hasta que se inicia la capa)
const PapersICE = { sectionHtml: () => "" };

// Un color por grupo (contraste ≥ 4,5:1 sobre blanco), distintos de los de las otras capas
const PA_COLORS = ["#86198f", "#15803d", "#475569", "#3730a3"];
const PA_STANFORD = "#8C1515";
// Ícono de libro centrado en (0, 0)
const PA_BOOK = `<path class="pa-cover" d="M-6,-8H6V9H-4A2,2 0 0 1 -6,7Z"/><path class="pa-page" d="M-6,7A2,2 0 0 1 -4,5H6"/>
  <path class="pa-lines" d="M-2.5,-4H3.5M-2.5,-1H3.5"/>`;
// Filtro de mandato: los valores combinados del archivo ("Biden y Trump 2", "AF 2004 a Trump 2"…) cuentan como "Varios"
const PA_MANDATOS = ["Trump 2", "Trump 1", "Antes de Trump", "Varios"];
const paMandato = (m) => (["Trump 2", "Trump 1", "Antes de Trump"].includes(m) ? m : m === "Obama" ? "Antes de Trump" : "Varios");

function initPapers({ data, projection, gPa, zoomTo, getK, getMonth, nationalBounds, casosLayer }) {
  const panel = d3.select("#pa-panel"), legend = d3.select("#legend-pa"), tlRow = d3.select("#tl-pa");
  const IG = Infografia;
  const RC = data.resumen_cifras || {};

  // ---------- Datos ----------
  const grupos = [...new Set([...(data.grupos || []), ...(data.papers || []).map((p) => p.grupo)])];
  const colorOf = (g) => PA_COLORS[grupos.indexOf(g)] || "#52525b";
  const papers = (data.papers || []).map((p) => {
    const geo = p.lat != null && p.lon != null;
    const xy = geo ? projection([+p.lon, +p.lat]) : null;
    return { p, id: p.id, grupo: p.grupo, color: colorOf(p.grupo), month: monthIdx(p.fecha), geo: geo && !!xy, x: xy ? xy[0] : 0, y: xy ? xy[1] : 0 };
  }).sort((a, b) => String(a.p.fecha).localeCompare(String(b.p.fecha)) || a.id.localeCompare(b.id));
  const byId = new Map(papers.map((d) => [d.id, d]));
  const located = papers.filter((d) => d.geo), national = papers.filter((d) => !d.geo);
  const temas = [...new Set(papers.map((d) => d.p.tema).filter(Boolean))];
  const revistas = [...new Set(papers.map((d) => d.p.revista).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));
  const newestFirst = (a, b) => String(b.p.fecha).localeCompare(String(a.p.fecha));

  // ---------- Piezas comunes ----------
  // La fecha se muestra con la precisión que da el archivo: día, mes o solo año
  const fechaP = (p) => {
    if (p.fecha_precision === "año") return String(p.anio || String(p.fecha).slice(0, 4));
    if (p.fecha_precision === "mes") return `${MESES[+String(p.fecha).slice(5, 7) - 1]} ${String(p.fecha).slice(0, 4)}`;
    return fechaLarga(p.fecha);
  };
  const fixUrl = (u) => String(u || "").trim().replace(/ /g, "%20"); // p. ej. el PDF de PA-21 tiene un espacio
  const ext = (url, text, cls) => (FK.safeUrl(fixUrl(url)) ? `<a class="${cls}" href="${esc(fixUrl(url))}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>` : "");
  const linkBtns = (p) => `<div class="dh-btns">
      ${ext(p.url, "Fuente original", "dh-btn dh-btn-main")}<span class="dh-en">en inglés</span>${p.acceso_abierto === true ? '<span class="pa-oa">acceso abierto</span>' : ""}
      ${ext(p.doi_url, "DOI", "dh-btn")}
      ${ext(p.url_pdf, "PDF", "dh-btn")}
      ${ext(p.url_alternativa, "Versión abierta", "dh-btn")}
    </div>`;
  const tags = (p) => `${p.revisado_por_pares ? '<span class="pa-tag pa-peer">Revisado por pares</span>' : '<span class="pa-tag pa-nopeer">Sin revisión por pares</span>'}${p.stanford ? '<span class="pa-tag pa-stan">Stanford</span>' : ""}`;
  // "Según: …" si el hallazgo no viene del resumen del paper
  const segun = (p) => (p.hallazgo && p.fuente_hallazgo && p.fuente_hallazgo !== "Resumen"
    ? `<p class="pa-segun">Según: ${FK.safeUrl(p.fuente_hallazgo_url) ? ext(p.fuente_hallazgo_url, p.fuente_hallazgo, "pa-segun-a") : esc(p.fuente_hallazgo)}</p>` : "");
  const hallazgo = (p) => (p.hallazgo ? `<p class="pa-hall">${esc(p.hallazgo)}</p>${segun(p)}` : '<p class="pa-nohall">Solo se verificaron los datos de publicación</p>');
  const autor = (a) => `${esc(a.nombre)}${a.afiliacion ? ` <span class="pa-afil">(${esc(a.afiliacion)})</span>` : ""}`;
  const dot = (g) => `<i class="dh-dot" style="--oc:${colorOf(g)}" aria-hidden="true"></i>`;
  const bookSvg = (g, size = 16) => `<svg width="${size}" height="${size}" viewBox="-9 -10 18 20" aria-hidden="true" style="--oc:${colorOf(g)}" class="pa-ico">${PA_BOOK}</svg>`;
  const nG = (g, list = papers) => list.filter((d) => d.grupo === g).length;
  const n = { total: RC.total ?? papers.length, pares: RC.revisados_por_pares ?? papers.filter((d) => d.p.revisado_por_pares).length,
    stan: RC.con_autores_de_stanford ?? papers.filter((d) => d.p.stanford).length };

  // ---------- Estado ----------
  const F = { on: false, grupos: new Set(grupos) };
  const L = { group: "grupo", q: "", qRaw: "", grupos: new Set(grupos), pares: false, stan: false, mandato: "", tema: "", open: new Set() };
  let month = getMonth ? getMonth() : TL_MONTHS - 1;
  let view = "lista", back = "lista", active = null, groupList = null, selGrupo = grupos[0];
  const visible = () => (F.on ? located.filter((d) => F.grupos.has(d.grupo) && d.month <= month) : []);

  // ---------- Leyenda y filtros de la capa ----------
  legend.html(`
    <label class="layer-h"><input type="checkbox" id="pa-on" class="switch"><b class="ic ic-pa">${papers.length}</b>
      <span>Papers<small>Investigación académica sobre ICE · ${grupos.length} grupos</small></span></label>
    <div class="layer-b">
      <div class="dh-syms pa-syms">${grupos.map((g) => `<div class="lg-row">${bookSvg(g)}${esc(g)}</div>`).join("")}</div>
      <fieldset class="dh-orgchk"><legend>Mostrar en el mapa</legend>
        ${grupos.map((g) => `<label class="chk"><input type="checkbox" class="pa-g-on" value="${esc(g)}" checked>${dot(g)} ${esc(g)} <small>(${nG(g, located)} con lugar)</small></label>`).join("")}
      </fieldset>
      <p class="cd-counter"><b id="pa-count"></b><small>Papers con un lugar concreto. Los de alcance nacional están abajo.</small></p>
      <details class="dh-nat" open><summary>Alcance nacional <span class="fu-n">${national.length}</span></summary>
        ${grupos.map((g) => { const l = national.filter((d) => d.grupo === g).sort(newestFirst); return l.length ? `<div class="dh-nat-g" style="--oc:${colorOf(g)}">
          <h5>${dot(g)}${esc(g)} <span>${l.length}</span></h5>
          <ul>${l.map((d) => `<li><button type="button" class="pa-open" data-id="${esc(d.id)}">${esc(d.p.titulo_es || d.p.titulo)}</button><small>${esc(d.p.revista)} · ${esc(String(d.p.anio))}</small></li>`).join("")}</ul>
        </div>` : ""; }).join("")}
      </details>
    </div>`);
  legend.select("#pa-on").on("change", function () { setOn(this.checked, { notify: false }); });
  legend.selectAll(".pa-g-on").on("change", function () { this.checked ? F.grupos.add(this.value) : F.grupos.delete(this.value); render(); });
  legend.on("click.open", (e) => { const b = e.target.closest(".pa-open"); if (b) openPaper(b.dataset.id); });

  // notify: avisa al menú (interruptor, leyenda del pie y URL) cuando la capa se enciende desde el código
  function setOn(v, { notify = true } = {}) {
    F.on = v;
    const box = legend.select("#pa-on").property("checked", v).node();
    if (!v) active = null;
    render();
    if (notify && box) box.dispatchEvent(new Event("change", { bubbles: true }));
  }

  // ---------- Marcadores y clusters (tamaño constante en pantalla) ----------
  const svgScale = () => { const r = gPa.node().ownerSVGElement.getBoundingClientRect(); return Math.min(r.width / W, r.height / H) || 1; };
  const CLUSTER_PX = 15;
  let kPx = 1;
  const inseparable = (ms) => d3.max(ms, (a) => d3.max(ms, (b) => Math.hypot(a.x - b.x, a.y - b.y))) * 60 * svgScale() < CLUSTER_PX;
  function clusterize(vis) {
    const cs = [];
    for (const d of vis) {
      const c = cs.find((c) => Math.hypot(c.seed.x - d.x, c.seed.y - d.y) * kPx < CLUSTER_PX);
      if (c) c.members.push(d); else cs.push({ seed: d, members: [d] });
    }
    return cs.map((c) => (c.members.length === 1
      ? { key: c.seed.id, single: c.seed, x: c.seed.x, y: c.seed.y }
      : { key: c.members.map((m) => m.id).join("|"), members: c.members, x: d3.mean(c.members, (m) => m.x), y: d3.mean(c.members, (m) => m.y) }));
  }
  function renderMarks() {
    kPx = getK() * svgScale();
    const vis = visible();
    gPa.attr("display", F.on ? null : "none");
    gPa.selectAll("g.pa-node").data(clusterize(vis), (d) => d.key).join((enter) => {
      const g = enter.append("g").attr("class", "pa-node");
      g.filter((d) => d.members).call((c) => {
        c.classed("is-cluster", true);
        c.append("circle").attr("class", "pa-cluster").attr("r", 10.5);
        c.append("text").attr("class", "cd-count").attr("dy", "0.35em").text((d) => d.members.length);
      });
      g.filter((d) => d.single).attr("style", (d) => `--oc:${d.single.color}`).html(PA_BOOK);
      return g;
    })
      .classed("active", (d) => d.single && d.single === active)
      .attr("transform", (d) => `translate(${d.x},${d.y}) scale(${(d.single && d.single === active ? 1.45 : 1.15) / kPx})`)
      .on("click", (e, d) => { e.stopPropagation(); d.single ? openPaper(d.single.id, { fly: true }) : openCluster(d); })
      .on("mousemove", (e, d) => showTip(e, d.single ? tipOf(d.single)
        : `<b>${d.members.length} papers</b> · ${esc(d.members[0].p.lugar || "")}<br>${d.members.map((m) => `${esc(m.id)}: ${esc(m.p.titulo_es)}`).join("<br>")}<br><i>Clic para ${inseparable(d.members) ? "ver la lista" : "acercar"}</i>`))
      .on("mouseleave", hideTip);
    gPa.selectAll("g.pa-node.active").raise();
    return vis;
  }
  const tipOf = (d) => `<b>${esc(d.p.titulo_es)}</b><br>${esc(d.p.revista)} · ${esc(fechaP(d.p))}${d.p.lugar ? `<br>${esc(d.p.lugar)}` : ""}`;
  function openCluster(c) {
    if (inseparable(c.members)) return showGroup(c.members, c.members[0].p.lugar);
    const [x0, x1] = d3.extent(c.members, (m) => m.x), [y0, y1] = d3.extent(c.members, (m) => m.y);
    const pad = Math.max(2, (x1 - x0) * 0.3, (y1 - y0) * 0.3);
    zoomTo([[x0 - pad, y0 - pad], [x1 + pad, y1 + pad]], 0.8);
  }
  const flyTo = (d) => zoomTo([[d.x - 25, d.y - 16], [d.x + 25, d.y + 16]]);

  // ---------- Pista en la línea del tiempo (solo 2025–2026: la línea de abajo empieza en enero de 2025) ----------
  function renderTimeline() {
    d3.select(tlRow.node().closest(".tl-lane")).style("display", F.on ? null : "none");
    tlRow.selectAll("button").data(F.on ? papers.filter((d) => F.grupos.has(d.grupo) && d.month >= 0) : [], (d) => d.id).join("button")
      .attr("type", "button").attr("class", "tl-dh tl-pa")
      .style("--oc", (d) => d.color)
      .classed("future", (d) => d.month > month)
      .classed("active", (d) => d === active)
      .attr("aria-label", (d) => `${d.p.titulo_es}, ${d.p.revista}, ${fechaP(d.p)}`)
      .style("left", (d) => tlLeft(d.p.fecha))
      .call(tlData, (d) => ({ m: d.month, fecha: fechaP(d.p), titulo: d.p.titulo_es, sub: d.p.revista }))
      .on("click", (e, d) => { e.stopPropagation(); openPaper(d.id, { fly: d.geo }); });
  }
  function render() {
    d3.select("#layer-pa").classed("off", !F.on);
    const vis = renderMarks();
    legend.select("#pa-count").text(F.on ? `Papers en el mapa: ${vis.length} de ${located.length}` : `${located.length} papers con lugar (capa apagada)`);
    renderTimeline();
    if (Side.current === "papers" && view === "mapa") renderPanel();
  }

  // ---------- Panel: selector Infografía · Mapa · Lista ----------
  const switchHtml = () => `<div class="cd-switch pa-switch" role="group" aria-label="Vista">
      <button type="button" data-v="info" class="${IG.current === "papers" ? "on" : ""}">Infografía</button>
      <button type="button" data-v="mapa" class="${IG.current !== "papers" && view === "mapa" ? "on" : ""}">Mapa</button>
      <button type="button" data-v="lista" class="${IG.current !== "papers" && view === "lista" ? "on" : ""}">Lista</button></div>`;
  // Periodo que cubren los papers (del más antiguo al más reciente), con la precisión de cada fecha
  const rango = () => papers.length ? `Del ${fechaP(papers[0].p)} al ${fechaP(papers[papers.length - 1].p)}` : "";
  const headHtml = () => `<div class="pp-tag pa-tagh">Papers</div>
      <div class="fu-fecha">${esc(rango())}</div>`;
  function renderPanel() {
    let body;
    if (view === "mapa") body = mapaHtml();
    else if (view === "pub" && active) body = paperHtml(active);
    else if (view === "grupo" && groupList) body = groupHtml();
    else { view = "lista"; body = listaHtml(); }
    panel.html(`${switchHtml()}${body}`);
    panel.selectAll(".pa-switch button").on("click", function () { setView(this.dataset.v); });
    if (view === "lista") bindLista();
  }
  function setView(v, { fly = true } = {}) {
    if (v === "info") return showInfo();
    IG.close();
    view = v;
    if (v === "mapa") {
      active = null;
      if (!F.on) setOn(true);
      d3.select("#mv-layer").property("open", true);
      if (fly && nationalBounds) zoomTo(nationalBounds(), 1);
    }
    if (Side.current !== "papers") Side.show("papers");
    renderPanel();
    render();
  }
  panel.on("click", (e) => {
    const t = e.target;
    if (t.closest("a")) return;
    const open = t.closest(".pa-open");
    if (open) { openPaper(open.dataset.id, { fly: view === "mapa" || view === "grupo" }); return; }
    const chip = t.closest(".fu-chip");
    if (chip && chip.dataset.caso) { if (casosLayer) casosLayer.openById(chip.dataset.caso); return; }
    if (t.closest(".pa-copy") && active) { copyCita(active.p, t.closest(".pa-copy")); return; }
    if (t.closest(".pa-more")) { moreAuthors(t.closest(".pa-more")); return; }
    if (t.closest(".pa-tema-x")) { L.tema = ""; renderPanel(); return; }
    if (t.closest(".dh-back")) { active = null; view = back; renderPanel(); render(); return; }
    if (t.closest(".dh-onmap") && active) { if (!F.on) setOn(true); flyTo(active); render(); }
  });

  function mapaHtml() {
    const vis = visible();
    return `${headHtml()}
      <p class="caso-intro">Un ícono de libro por paper con un lugar concreto, del color de su grupo. Las casillas por grupo y los papers de alcance nacional están en «Leyenda y filtros».</p>
      <p class="cd-index-count">En el mapa ahora (con los filtros y la fecha elegidos): <b>${vis.length}</b> de ${located.length}.</p>
      <ol class="cd-index dh-index">${vis.map((d) => `<li><button type="button" class="pa-open" data-id="${esc(d.id)}">${bookSvg(d.grupo, 18)}
        <span class="t">${esc(d.p.titulo_es)}<small>${esc(d.p.revista)} · ${esc(fechaP(d.p))} · ${esc(d.p.lugar || "")}</small></span></button></li>`).join("")}</ol>`;
  }
  function showGroup(list, lugar) {
    groupList = { list, lugar };
    if (view !== "grupo") back = view === "pub" ? back : view;
    view = "grupo";
    active = null;
    if (Side.current !== "papers") Side.show("papers");
    renderPanel();
    render();
  }
  function groupHtml() {
    const { list, lugar } = groupList;
    return `<button type="button" class="dh-back">← ${back === "mapa" ? "Mapa" : "Volver"}</button>
      <div class="pp-tag pa-tagh">Papers</div>
      <h3>${list.length} papers${lugar ? ` en ${esc(lugar)}` : ""}</h3>
      <ol class="cd-index dh-index">${list.map((d) => `<li><button type="button" class="pa-open" data-id="${esc(d.id)}">${bookSvg(d.grupo, 18)}
        <span class="t">${esc(d.p.titulo_es)}<small>${esc(d.p.revista)} · ${esc(fechaP(d.p))}</small></span></button></li>`).join("")}</ol>`;
  }

  // ---------- Vista Lista ----------
  const listMatch = (d) => L.grupos.has(d.grupo) && (!L.pares || d.p.revisado_por_pares) && (!L.stan || d.p.stanford)
    && (!L.mandato || paMandato(d.p.mandato) === L.mandato) && (!L.tema || d.p.tema === L.tema)
    && (!L.q || [d.p.titulo, d.p.titulo_es, d.p.revista, d.p.hallazgo, ...(d.p.autores || []).map((a) => `${a.nombre} ${a.afiliacion}`)].some((v) => FK.norm(v).includes(L.q)));
  function listaHtml() {
    return `${headHtml()}
      ${data.nota ? `<p class="fu-nota">${esc(data.nota)}</p>` : ""}
      <div class="dh-groupby" role="group" aria-label="Agrupar por">Agrupar por
        ${[["grupo", "Grupo"], ["tema", "Tema"], ["revista", "Revista"]].map(([k, l]) => `<button type="button" data-g="${k}" class="${L.group === k ? "on" : ""}" aria-pressed="${L.group === k}">${l}</button>`).join("")}</div>
      <input type="search" class="fu-search pa-search" placeholder="Buscar en títulos, autores, afiliaciones, revista y hallazgo" aria-label="Buscar papers" value="${esc(L.qRaw)}">
      <details class="dh-filt"${L.pares || L.stan || L.mandato || L.grupos.size < grupos.length ? " open" : ""}><summary>Filtros</summary>
        <fieldset><legend>Grupo</legend>${grupos.map((g) => `<label class="chk"><input type="checkbox" class="pa-f-g" value="${esc(g)}"${L.grupos.has(g) ? " checked" : ""}>${dot(g)} ${esc(g)} (${nG(g)})</label>`).join("")}</fieldset>
        <fieldset><legend>Publicación</legend>
          <label class="chk"><input type="checkbox" class="pa-f-pares"${L.pares ? " checked" : ""}> Solo revisados por pares (${n.pares})</label>
          <label class="chk"><input type="checkbox" class="pa-f-stan"${L.stan ? " checked" : ""}> Solo Stanford (${n.stan})</label></fieldset>
        <label class="pa-mand">Mandato <select class="pa-f-mand">
          <option value="">Todos</option>${PA_MANDATOS.map((m) => `<option value="${esc(m)}"${L.mandato === m ? " selected" : ""}>${esc(m)} (${papers.filter((d) => paMandato(d.p.mandato) === m).length})</option>`).join("")}
        </select></label>
      </details>
      ${L.tema ? `<p class="pa-temaf">Tema: <b>${esc(L.tema)}</b> <button type="button" class="pa-tema-x" aria-label="Quitar el filtro de tema">✕</button></p>` : ""}
      <div class="fu-count" aria-live="polite"></div>
      <div class="dh-groups"></div>`;
  }
  function renderGroups() {
    const shown = papers.filter(listMatch);
    panel.select(".fu-count").text(shown.length === papers.length ? `${shown.length} papers` : `${shown.length} de ${papers.length} papers`);
    const keys = L.group === "grupo" ? grupos : L.group === "tema" ? temas : revistas;
    const groups = keys.map((k) => ({ key: `${L.group}:${k}`, label: k, color: L.group === "grupo" ? colorOf(k) : "",
      list: shown.filter((d) => (L.group === "grupo" ? d.grupo : L.group === "tema" ? d.p.tema : d.p.revista) === k) }));
    const html = groups.filter((g) => g.list.length).map((g) => `<details class="fu-group dh-group" data-key="${esc(g.key)}"${L.open.has(g.key) ? " open" : ""}${g.color ? ` style="--oc:${g.color}"` : ""}>
        <summary>${g.color ? '<i class="dh-dot" aria-hidden="true"></i>' : ""}${esc(g.label)} <span class="fu-n">${g.list.length}</span></summary>
        <ul class="dh-list">${[...g.list].sort(newestFirst).map((d) => `<li class="pa-li" style="--oc:${d.color}">
          <button type="button" class="pa-open pa-li-b" data-id="${esc(d.id)}">
            <span class="dh-li-t">${esc(d.p.titulo_es)}</span>
            <span class="dh-li-m">${dot(d.grupo)}<b>${esc(d.p.revista)}</b>&nbsp;· ${esc(String(d.p.anio))}</span>
          </button>
          <div class="pa-li-f">${tags(d.p)} ${ext(d.p.url, "Fuente original", "pa-li-a")}</div></li>`).join("")}</ul>
      </details>`).join("");
    panel.select(".dh-groups").html(html || '<p class="fu-empty">Ningún paper coincide con la búsqueda y los filtros.</p>');
    panel.selectAll(".dh-group").on("toggle", function () { this.open ? L.open.add(this.dataset.key) : L.open.delete(this.dataset.key); });
  }
  function bindLista() {
    panel.selectAll(".dh-groupby button").on("click", function () { L.group = this.dataset.g; L.open.clear(); renderPanel(); });
    panel.select(".pa-search").on("input", function () { L.qRaw = this.value; L.q = FK.norm(this.value.trim()); renderGroups(); });
    panel.selectAll(".pa-f-g").on("change", function () { this.checked ? L.grupos.add(this.value) : L.grupos.delete(this.value); renderGroups(); });
    panel.select(".pa-f-pares").on("change", function () { L.pares = this.checked; renderGroups(); });
    panel.select(".pa-f-stan").on("change", function () { L.stan = this.checked; renderGroups(); });
    panel.select(".pa-f-mand").on("change", function () { L.mandato = this.value; renderGroups(); });
    renderGroups();
  }
  // Abre la Lista con un filtro (desde las cifras, los temas o "ver todos")
  function listWith(opts) {
    IG.close();
    Object.assign(L, { grupos: new Set(grupos), pares: false, stan: false, mandato: "", tema: "", q: "", qRaw: "", group: "grupo" }, opts);
    L.open = new Set(opts.open || (L.group === "grupo" ? grupos.map((g) => `grupo:${g}`) : []));
    view = "lista";
    if (Side.current !== "papers") Side.show("papers");
    renderPanel();
    panel.node().scrollTop = 0;
  }

  // ---------- Ficha del paper ----------
  function openPaper(id, { fly = false } = {}) {
    const d = byId.get(id);
    if (!d) return false;
    IG.close();
    if (view !== "pub") back = view;
    active = d;
    view = "pub";
    if (Side.current !== "papers") Side.show("papers");
    renderPanel();
    panel.node().scrollTop = 0;
    if (fly && d.geo) { if (!F.on) setOn(true); flyTo(d); }
    render();
    return true;
  }
  function paperHtml(d) {
    const p = d.p;
    const meta = [`${dot(d.grupo)}<b style="color:${d.color}">${esc(p.grupo)}</b>`, esc(p.disciplina), esc(p.tipo), esc(fechaP(p))].filter(Boolean);
    const extra = [p.periodo_datos ? `<span><b>Periodo de los datos:</b> ${esc(p.periodo_datos)}</span>` : "",
      p.mandato ? `<span><b>Mandato:</b> ${esc(p.mandato)}</span>` : "", p.tema ? `<span><b>Tema:</b> ${esc(p.tema)}</span>` : ""].filter(Boolean);
    const chips = (p.casos_relacionados || []).map((id) => `<button type="button" class="fu-chip" data-caso="${esc(id)}" title="${esc(casosLayer ? casosLayer.titleOf(id) : "")}">${esc(id)}${casosLayer && casosLayer.titleOf(id) ? ` · ${esc(casosLayer.titleOf(id))}` : ""}</button>`);
    return `<button type="button" class="dh-back">← ${back === "mapa" ? "Mapa" : back === "grupo" ? "Volver a la lista del lugar" : "Lista"}</button>
      <div class="pp-tag pa-tagh" style="--c:${d.color}">${esc(p.grupo)} · ${esc(d.id)}</div>
      <h3 class="dh-ti">${esc(p.titulo_es || p.titulo)}</h3>
      ${p.titulo && p.titulo !== p.titulo_es ? `<p class="dh-ti-o"><i>${esc(p.titulo)}</i></p>` : ""}
      ${linkBtns(p)}
      <button type="button" class="pa-copy">Copiar cita</button>
      <div class="dh-meta">${meta.join('<span class="dh-sep">·</span>')}</div>
      <div class="fu-tags">${tags(p)}
        ${p.nota_verificacion ? `<span class="fu-info" tabindex="0" role="img" aria-label="Verificación: ${esc(p.nota_verificacion)}" title="${esc(p.nota_verificacion)}">i</span>` : ""}</div>
      <p class="pa-rev"><b>${esc(p.revista)}</b>${p.cita ? ` · ${esc(p.cita)}` : ""}</p>
      <h4 class="dh-h4">Autores</h4>
      <ul class="pa-autores">${(p.autores || []).map((a) => `<li>${autor(a)}</li>`).join("")}</ul>
      <h4 class="dh-h4">Hallazgo</h4>
      ${hallazgo(p)}
      ${extra.length ? `<p class="pa-extra">${extra.join('<span class="dh-sep">·</span>')}</p>` : ""}
      ${p.lugar ? `<p class="caso-precision">Ubicación: ${esc(p.lugar)}${d.geo ? ' <button type="button" class="dh-onmap">Ver en el mapa</button>' : ""}</p>` : '<p class="caso-precision">Alcance nacional: sin un lugar concreto en el mapa.</p>'}
      ${chips.length ? `<h4 class="dh-h4">Casos relacionados</h4><div class="fu-chips">${chips.join("")}</div>` : ""}`;
  }
  // Cita: apellidos de los autores, año, título original, revista, cita y DOI (o URL)
  const apellido = (nombre) => { const w = String(nombre).replace(/,?\s+(Jr\.?|Sr\.?|II|III|IV)$/i, "").trim().split(/\s+/); return w[w.length - 1]; };
  const citaTexto = (p) => `${(p.autores || []).map((a) => apellido(a.nombre)).join(", ")} (${p.anio}). ${p.titulo}. ${p.revista}${p.cita ? `, ${p.cita}` : ""}. ${p.doi_url || p.url}`;
  function copyCita(p, btn) {
    const txt = citaTexto(p);
    const done = (ok) => { btn.textContent = ok ? "Cita copiada ✓" : "No se pudo copiar"; btn.dataset.cita = txt; setTimeout(() => { btn.textContent = "Copiar cita"; }, 2500); };
    const fallback = () => {
      const ta = document.createElement("textarea"); ta.value = txt; ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      let ok = false; try { ok = document.execCommand("copy"); } catch { ok = false; }
      ta.remove(); done(ok);
    };
    if (navigator.clipboard && window.isSecureContext) navigator.clipboard.writeText(txt).then(() => done(true), fallback);
    else fallback();
  }
  function moreAuthors(btn) {
    const box = btn.closest(".pa-auts");
    const open = btn.getAttribute("aria-expanded") !== "true";
    btn.setAttribute("aria-expanded", String(open));
    box.querySelectorAll(".pa-aut-x").forEach((x) => { x.hidden = !open; });
    btn.textContent = open ? "ver menos" : btn.dataset.more;
  }

  // ---------- Infografía ----------
  const autoresCard = (p) => {
    const a = p.autores || [];
    if (a.length <= 4) return `<p class="pa-auts">${a.map(autor).join("; ")}</p>`;
    const more = `y ${a.length - 3} más`;
    return `<p class="pa-auts">${a.slice(0, 3).map(autor).join("; ")}${a.slice(3).map((x) => `<span class="pa-aut-x" hidden>; ${autor(x)}</span>`).join("")}
      <button type="button" class="pa-more" aria-expanded="false" data-more="${esc(more)}">${esc(more)}</button></p>`;
  };
  const cardHtml = (d) => `<article class="pa-card" style="--oc:${d.color}">
      <button type="button" class="pa-ig-open pa-ct" data-id="${esc(d.id)}">${esc(d.p.titulo_es)}</button>
      ${d.p.titulo !== d.p.titulo_es ? `<p class="pa-co"><i>${esc(d.p.titulo)}</i></p>` : ""}
      <div class="pa-cm"><b>${esc(d.p.revista)}</b> · ${esc(String(d.p.anio))} · ${esc(d.p.tipo)} ${tags(d.p)}</div>
      ${autoresCard(d.p)}
      ${hallazgo(d.p)}
      ${linkBtns(d.p)}
    </article>`;
  function grupoHtml(g) {
    const list = papers.filter((d) => d.grupo === g).sort(newestFirst);
    return `<section class="pa-gsec" style="--oc:${colorOf(g)}">
      <h3 class="pa-gh">${esc(g)} <span>${list.length} papers, del más reciente al más antiguo</span></h3>
      <div class="pa-cards">${list.map(cardHtml).join("")}</div></section>`;
  }
  function drawTimeline(node) {
    const Wd = 1000, rowH = 26, m = { l: 34, r: 14, t: 22, b: 26 }, Hd = m.t + rowH * grupos.length + m.b;
    const end = new Date(2026, 11, 31);
    const x = d3.scaleTime().domain([new Date(2014, 0, 1), end]).range([m.l, Wd - m.r]);
    const y = (g) => m.t + rowH * grupos.indexOf(g) + rowH / 2;
    const svg = d3.select(node).html("").append("svg").attr("viewBox", [0, 0, Wd, Hd]).attr("class", "mi-svg dh-tl pa-tl").attr("role", "img")
      .attr("aria-label", "Papers por fecha de publicación, de 2014 a diciembre de 2026, con los mandatos de Trump sombreados");
    [["Trump 1", new Date(2017, 0, 20), new Date(2021, 0, 20)], ["Trump 2", new Date(2025, 0, 20), end]].forEach(([label, a, b]) => {
      svg.append("rect").attr("class", "pa-band").attr("x", x(a)).attr("width", x(b) - x(a)).attr("y", m.t - 16).attr("height", Hd - m.b - m.t + 16);
      svg.append("text").attr("class", "pa-band-t").attr("x", x(a) + 5).attr("y", m.t - 5).text(label);
    });
    svg.append("g").attr("class", "mi-grid").attr("transform", `translate(0,${Hd - m.b})`)
      .call(d3.axisBottom(x).ticks(d3.timeYear.every(1)).tickSize(-(Hd - m.b - m.t)).tickFormat(d3.timeFormat("%Y")))
      .call((g) => g.select(".domain").remove());
    const rows = svg.append("g").selectAll("g").data(grupos).join("g").attr("class", "dh-tl-row").attr("data-g", (g) => g);
    rows.append("line").attr("x1", m.l).attr("x2", Wd - m.r).attr("y1", y).attr("y2", y).attr("stroke", colorOf).attr("stroke-opacity", 0.3);
    svg.append("g").selectAll("circle").data(papers).join("circle")
      .attr("class", "dh-tl-pt").attr("data-g", (d) => d.grupo)
      .attr("cx", (d) => x(new Date(`${d.p.fecha}T12:00:00`))).attr("cy", (d) => y(d.grupo)).attr("r", 6.5)
      .attr("fill", (d) => d.color).attr("tabindex", 0).attr("role", "button")
      .attr("aria-label", (d) => `${d.p.titulo_es}, ${d.p.revista}, ${fechaP(d.p)}`)
      .on("mousemove focus", (e, d) => IG.showTip(e.type === "focus" ? { clientX: e.target.getBoundingClientRect().x, clientY: e.target.getBoundingClientRect().y } : e,
        `<b>${esc(d.p.titulo_es)}</b><br>${esc(d.p.revista)} · ${esc(fechaP(d.p))}`))
      .on("mouseleave blur", IG.hideTip)
      .on("click keydown", (e, d) => { if (e.type === "keydown" && e.key !== "Enter" && e.key !== " ") return; e.preventDefault(); IG.hideTip(); openPaper(d.id); });
    // Leyenda de grupos debajo (el eje y no lleva nombres: son largos)
    d3.select(node).append("div").attr("class", "pa-tl-leg").html(grupos.map((g) => `<span>${dot(g)}${esc(g)}</span>`).join(""));
  }
  function temasHtml() {
    const rows = Object.entries(RC.por_tema || {}).length ? Object.entries(RC.por_tema) : d3.rollups(papers, (v) => v.length, (d) => d.p.tema);
    const max = d3.max(rows, (r) => r[1]) || 1;
    return `<div class="ig-hbars pa-temas">${[...rows].sort((a, b) => b[1] - a[1]).map(([t, v]) => `<button type="button" class="ig-hrow pa-tema" data-tema="${esc(t)}" title="Ver los papers de este tema">
        <span class="ig-hl">${esc(t)}</span><span class="ig-ht"><i style="width:${(v / max) * 100}%"></i></span><b class="ig-hv">${v}</b></button>`).join("")}</div>`;
  }
  function selectGrupo(sheet, g) {
    selGrupo = g;
    const s = d3.select(sheet);
    s.selectAll(".pa-gbtn").classed("on", function () { return this.dataset.g === g; }).attr("aria-pressed", function () { return String(this.dataset.g === g); });
    s.select("#pa-g-slot").html(grupoHtml(g));
    s.selectAll(".dh-tl-pt, .dh-tl-row").classed("dim", function () { return this.dataset.g !== g; });
    s.selectAll(".dh-tl-pt").filter(function () { return this.dataset.g === g; }).raise();
  }
  IG.register("papers", {
    build: () => ({
      kicker: "Investigación académica sobre ICE", barLabel: "Papers", title: data.titulo, sub: rango(),
      nota: data.nota, color: colorOf(selGrupo),
      body: `<div class="pa-big">
          <button type="button" class="pa-bigc" data-f="total"><b>${n.total}</b><span>papers</span></button>
          <button type="button" class="pa-bigc" data-f="pares"><b>${n.pares}</b><span>revisados por pares</span></button>
          <button type="button" class="pa-bigc pa-bigs" data-f="stan"><b>${n.stan}</b><span>con autores de Stanford</span></button>
        </div>
        <div class="dh-obtns pa-gbtns" role="group" aria-label="Grupos">${grupos.map((g) => `<button type="button" class="dh-obtn pa-gbtn" data-g="${esc(g)}" style="--oc:${colorOf(g)}" aria-pressed="false">
            <b>${esc(g)}</b><span>${(RC.por_grupo || {})[g] ?? nG(g)} papers</span></button>`).join("")}</div>
        <div id="pa-g-slot"></div>
        <section class="mi-sec"><h3>Papers en el tiempo</h3>
          <p class="mi-cap">Fecha de publicación de los ${papers.length} papers, de 2014 a diciembre de 2026. Sombreados, los dos mandatos de Trump. Clic en un punto para abrir su ficha.</p>
          <div id="pa-tl-slot"></div></section>
        <section class="mi-sec"><h3>Por tema</h3><p class="mi-cap">Clic en un tema para ver sus papers en la Lista.</p>${temasHtml()}</section>
        ${(data.no_encontrado || []).length ? `<details class="dh-disc"><summary>Lo que no se encontró <span class="fu-n">${data.no_encontrado.length}</span></summary>
          <ul>${data.no_encontrado.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></details>` : ""}`,
      fuentes: papers.map((d) => ({ url: fixUrl(d.p.url), nombre: `${d.p.revista} (${d.p.anio}): ${d.p.titulo}` })),
      footNotes: [`${n.total} papers: ${n.pares} revisados por pares y ${n.stan} con autores de Stanford. Los hallazgos se parafrasean del resumen o de la fuente indicada en «Según».`],
      archivo: "Papers_ICE.json",
      after: [(sheet) => {
        drawTimeline(sheet.querySelector("#pa-tl-slot"));
        selectGrupo(sheet, selGrupo);
        d3.select(sheet).on("click.pa", (e) => {
          if (e.target.closest("a")) return;
          const b = e.target.closest(".pa-gbtn");
          if (b) { selectGrupo(sheet, b.dataset.g); return; }
          const more = e.target.closest(".pa-more");
          if (more) { moreAuthors(more); return; }
          const o = e.target.closest(".pa-ig-open");
          if (o) { openPaper(o.dataset.id); return; }
          const c = e.target.closest(".pa-bigc");
          if (c) { listWith(c.dataset.f === "pares" ? { pares: true } : c.dataset.f === "stan" ? { stan: true } : {}); return; }
          const t = e.target.closest(".pa-tema");
          if (t) listWith({ tema: t.dataset.tema, group: "tema", open: [`tema:${t.dataset.tema}`] });
        });
      }],
    }),
  });
  IG.onClose(() => { if (Side.current === "papers") panel.selectAll(".pa-switch button").classed("on", function () { return this.dataset.v === view || (view === "pub" && this.dataset.v === back); }); });
  function showInfo() {
    if (Side.current !== "papers") Side.show("papers");
    if (view === "pub" || view === "grupo") view = back === "mapa" ? "mapa" : "lista";
    IG.show("papers"); // after[] enlaza los clics de la hoja
    renderPanel(); // el selector del panel marca "Infografía"
  }

  // Desde el menú, la sección se abre en la vista Infografía (después de que el menú muestre su panel)
  d3.selectAll('.mx-open[data-key="pa"]').on("click.pa", () => setTimeout(showInfo, 0));
  Side.onChange((name) => { if (name === "papers" && !panel.html()) renderPanel(); });

  // ---------- Sección "Investigación académica" en el panel de cada caso emblemático ----------
  PapersICE.sectionHtml = (casoId) => {
    const list = papers.filter((d) => (d.p.casos_relacionados || []).includes(casoId)).sort(newestFirst);
    if (!list.length) return "";
    return `<div class="caso-fuentes-sec pa-sec">
        <h4>Investigación académica</h4>
        <ul class="dh-rel">${list.map((d) => `<li>${dot(d.grupo)}<span><b>${esc(d.p.revista)}</b> · ${esc(String(d.p.anio))} · ${ext(d.p.url, d.p.titulo_es, "dh-rel-a")}
          <button type="button" class="pa-ficha" data-id="${esc(d.id)}">Ver ficha</button></span></li>`).join("")}</ul>
      </div>`;
  };
  d3.select("#caso-panel").on("click.pa", (e) => { const b = e.target.closest(".pa-ficha"); if (b) openPaper(b.dataset.id); });

  render();
  window.addEventListener("resize", renderMarks);

  return {
    onZoom: renderMarks,
    setMonth(m) { month = m; render(); },
    close() { if (active && view !== "pub") { active = null; render(); } },
    openById: (id) => openPaper(id, { fly: true }),
    showInfo,
    list: () => papers.map((d) => ({ id: d.id, titulo: d.p.titulo_es, sub: `${d.p.revista} · ${d.p.anio}`,
      key: `${d.p.titulo_es} ${d.p.titulo} ${d.id} ${d.p.revista} ${(d.p.autores || []).map((a) => a.nombre).join(" ")}` })),
    get on() { return F.on; },
    nPapers: papers.length,
  };
}
