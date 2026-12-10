// Capa y sección "Org Human Rights" (data/Org_Human_Rights_ICE.json): publicaciones de cinco organizaciones de
// derechos humanos sobre ICE (HRW, Amnistía, ONU, CIDH, PHR).
// - Vistas del panel (pane "orgdh", #dh-panel): Infografía · Mapa · Lista. Al abrir la sección desde el menú se
//   muestra primero la Infografía (ventana común de js/infografia.js, clave "orgdh").
// - Infografía: botones por organización (ficha con postura, cifras destacadas y "Lo más relevante"), línea de
//   tiempo de todas las publicaciones y recuadro "Cifras que no coinciden". Las cifras no se suman ni se combinan.
// - Mapa: un ícono de documento por publicación con lat/lon (color de su organización), clusters, recuadro
//   "El Salvador" (fuera de Albers USA), casillas por organización y "Alcance nacional" en la leyenda (#legend-dh).
// - Ficha de publicación en el panel; chips CE-xx (casos) y CU-/DA-xx (muertes).
// - OrgDH.sectionHtml(kind, id): sección "Organizaciones de derechos humanos" de los paneles de casos y muertes.
// Usa esc(), monthIdx(), fechaLarga(), tlLeft(), tlData(), TL_MONTHS (js/ice.js), FK (js/fuentes-comun.js),
// Infografia (js/infografia.js), Side (js/layout.js) y showTip()/hideTip() (js/map.js).

// Gancho global para casos.js y muertes.js (vacío hasta que se inicia la capa)
const OrgDH = { sectionHtml: () => "" };

// Un color por organización: oscuros (contraste ≥ 4,5:1 sobre blanco) y distintos de los de las otras capas
const DH_COLORS = { HRW: "#1e3a8a", AI: "#a16207", ONU: "#0369a1", CIDH: "#4d7c0f", PHR: "#7f1d1d" };
// Ícono de documento centrado en (0, 0): hoja con esquina doblada y tres líneas de texto
const DH_DOC = `<path class="dh-page" d="M-6,-8H3L7,-4V8H-6Z"/><path class="dh-fold" d="M3,-8V-4H7"/>
  <path class="dh-lines" d="M-3.4,-1H4.2M-3.4,2H4.2M-3.4,5H1.8"/>`;

function initOrgDH({ data, projection, gDh, zoomTo, getK, getMonth, nationalBounds, casosLayer, muLayer }) {
  const panel = d3.select("#dh-panel"), legend = d3.select("#legend-dh"), tlRow = d3.select("#tl-dh");
  const IG = Infografia;

  // ---------- Datos ----------
  const orden = data.orden_organizaciones || [];
  const orgs = [...(data.organizaciones || [])].sort((a, b) => (orden.indexOf(a.id) + 1 || 99) - (orden.indexOf(b.id) + 1 || 99));
  const orgById = new Map(orgs.map((o) => [o.id, o]));
  const colorOf = (id) => DH_COLORS[id] || "#52525b";
  const orgName = (id) => (orgById.get(id) || { nombre: id }).nombre;

  // Fuera de Albers USA (El Salvador): recuadro "fuera de escala" debajo del de "Casos emblemáticos"
  const pGA = projection([-79.6, 31.2]) || [870, 410];
  const box = { w: 104, h: 40 };
  box.x = Math.min(pGA[0] + 6, W - box.w - 4);
  box.y = pGA[1] + 31 + 6;
  box.center = [box.x + box.w / 2, box.y + box.h / 2 + 5];

  const pubs = (data.publicaciones || []).map((p) => {
    const geo = p.lat != null && p.lon != null;
    const xy = geo ? projection([+p.lon, +p.lat]) : null;
    return {
      p, id: p.id, org: p.organizacion, color: colorOf(p.organizacion), month: monthIdx(p.fecha),
      geo, inInset: geo && !xy, x: xy ? xy[0] : box.center[0], y: xy ? xy[1] : box.center[1],
    };
  }).sort((a, b) => String(a.p.fecha).localeCompare(String(b.p.fecha)) || a.id.localeCompare(b.id));
  const byId = new Map(pubs.map((d) => [d.id, d]));
  const located = pubs.filter((d) => d.geo), national = pubs.filter((d) => !d.geo), insetPubs = located.filter((d) => d.inInset);
  const categorias = [...new Set([...(data.categorias || []), ...pubs.map((d) => d.p.categoria || "Otras")])];
  const tipos = [...new Set(pubs.map((d) => d.p.tipo).filter(Boolean))].sort((a, b) => a.localeCompare(b, "es"));

  // ---------- Piezas comunes ----------
  const fecha = (iso) => (/^\d{4}-\d{2}-\d{2}$/.test(iso || "") ? fechaLarga(iso) : FK.fmtFecha(iso));
  const ext = (url, text, cls) => (FK.safeUrl(url) ? `<a class="${cls}" href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>` : "");
  // La página original está en español si su ruta lo dice (/es/); si no, y no hay url_es, se marca "en inglés"
  const enIngles = (p) => !p.url_es && !/\/es\//i.test(p.url || "");
  const linkBtns = (p, { alt = false } = {}) => `<div class="dh-btns">
      ${ext(p.url, "Leer original", "dh-btn dh-btn-main")}${enIngles(p) && FK.safeUrl(p.url) ? '<span class="dh-en">en inglés</span>' : ""}
      ${ext(p.url_informe, "Informe completo", "dh-btn")}
      ${ext(p.url_es, "En español", "dh-btn")}
      ${alt ? ext(p.url_alternativa, "Copia alternativa", "dh-btn") : ""}
    </div>`;
  const firstLine = (t) => { const s = String(t || "").trim(); const m = s.match(/^.+?[.!?](?=\s|$)/); return m ? m[0] : s; };
  const orgDot = (id) => `<i class="dh-dot" style="--oc:${colorOf(id)}" aria-hidden="true"></i>`;
  const docSvg = (id, size = 16) => `<svg width="${size}" height="${size}" viewBox="-9 -10 18 20" aria-hidden="true" style="--oc:${colorOf(id)}" class="dh-ico">${DH_DOC}</svg>`;

  // ---------- Estado ----------
  const F = { on: false, orgs: new Set(orgs.map((o) => o.id)) };
  const L = { group: "org", q: "", orgs: new Set(orgs.map((o) => o.id)), tipos: new Set(tipos), open: new Set() };
  let month = getMonth ? getMonth() : TL_MONTHS - 1;
  let view = "lista"; // vista del panel: "mapa" | "lista" | "pub" | "grupo"; la Infografía es una ventana aparte
  let back = "lista"; // vista a la que vuelve la ficha
  let active = null, groupList = null, selOrg = orgs[0] && orgs[0].id;
  const visible = () => (F.on ? located.filter((d) => F.orgs.has(d.org) && d.month <= month) : []);

  // ---------- Leyenda y filtros de la capa (el menú la muestra en "Leyenda y filtros") ----------
  const nOrg = (id, list = pubs) => list.filter((d) => d.org === id).length;
  legend.html(`
    <label class="layer-h"><input type="checkbox" id="dh-on" class="switch"><b class="ic ic-dh">${pubs.length}</b>
      <span>Org Human Rights<small>${pubs.length} publicaciones de ${orgs.length} organizaciones</small></span></label>
    <div class="layer-b dh-legend-body">
      <div class="dh-syms">${orgs.map((o) => `<div class="lg-row">${docSvg(o.id)}${esc(o.nombre)}</div>`).join("")}</div>
      <fieldset class="dh-orgchk"><legend>Mostrar en el mapa</legend>
        ${orgs.map((o) => `<label class="chk"><input type="checkbox" class="dh-org-on" value="${esc(o.id)}" checked>${orgDot(o.id)} ${esc(o.nombre)} <small>(${nOrg(o.id, located)} con lugar)</small></label>`).join("")}
      </fieldset>
      <p class="cd-counter"><b id="dh-count"></b><small>Publicaciones con un lugar concreto. Las de alcance nacional están abajo.</small></p>
      ${insetPubs.length ? `<button type="button" class="mu-inset-btn dh-sv-btn">${insetPubs.length} ${insetPubs.length === 1 ? "publicación" : "publicaciones"} en El Salvador →</button>` : ""}
      <details class="dh-nat" open><summary>Alcance nacional <span class="fu-n">${national.length}</span></summary>
        ${orgs.map((o) => { const l = national.filter((d) => d.org === o.id); return l.length ? `<div class="dh-nat-g" style="--oc:${colorOf(o.id)}">
          <h5>${orgDot(o.id)}${esc(o.nombre)} <span>${l.length}</span></h5>
          <ul>${l.map((d) => `<li><button type="button" class="dh-open" data-id="${esc(d.id)}">${esc(d.p.titulo_es || d.p.titulo)}</button><small>${esc(fecha(d.p.fecha))}</small></li>`).join("")}</ul>
        </div>` : ""; }).join("")}
      </details>
    </div>`);
  legend.select("#dh-on").on("change", function () { setOn(this.checked, { notify: false }); });
  legend.selectAll(".dh-org-on").on("change", function () { this.checked ? F.orgs.add(this.value) : F.orgs.delete(this.value); render(); });
  legend.select(".dh-sv-btn").on("click", () => { setOn(true); showGroup(insetPubs, "El Salvador"); flyToBox(); });
  legend.on("click.open", (e) => { const b = e.target.closest(".dh-open"); if (b) openPub(b.dataset.id); });

  // notify: avisa al menú (interruptor, leyenda del pie y URL) cuando la capa se enciende desde el código
  function setOn(v, { notify = true } = {}) {
    F.on = v;
    const box = legend.select("#dh-on").property("checked", v).node();
    if (!v) active = null;
    render();
    if (notify && box) box.dispatchEvent(new Event("change", { bubbles: true }));
  }

  // ---------- Marcadores y clusters (tamaño constante en pantalla) ----------
  const gBox = gDh.append("g").attr("class", "caso-inset dh-inset").attr("display", "none");
  gBox.append("rect").attr("x", box.x).attr("y", box.y).attr("width", box.w).attr("height", box.h).attr("rx", 3);
  gBox.append("text").attr("class", "inset-title").datum({ size: 8.5, top: true }).text("El Salvador");
  gBox.append("text").attr("class", "inset-note").datum({ size: 6.5, top: false }).text("fuera de escala");
  const svgScale = () => { const r = gDh.node().ownerSVGElement.getBoundingClientRect(); return Math.min(r.width / W, r.height / H) || 1; };
  const CLUSTER_PX = 15;
  let kPx = 1;
  // Mismo punto (o casi): no se separan ni con el zoom máximo, así que el clic abre la lista
  const inseparable = (ms) => d3.max(ms, (a) => d3.max(ms, (b) => Math.hypot(a.x - b.x, a.y - b.y))) * 60 * svgScale() < CLUSTER_PX;

  function clusterize(vis) {
    const cs = [];
    for (const d of vis) {
      const c = cs.find((c) => c.seed.inInset === d.inInset && Math.hypot(c.seed.x - d.x, c.seed.y - d.y) * kPx < CLUSTER_PX);
      if (c) c.members.push(d); else cs.push({ seed: d, members: [d] });
    }
    return cs.map((c) => (c.members.length === 1
      ? { key: c.seed.id, single: c.seed, x: c.seed.x, y: c.seed.y }
      : { key: c.members.map((m) => m.id).join("|"), members: c.members, x: d3.mean(c.members, (m) => m.x), y: d3.mean(c.members, (m) => m.y) }));
  }

  function renderMarks() {
    const k = getK();
    kPx = k * svgScale();
    const vis = visible();
    gDh.attr("display", F.on ? null : "none");
    gBox.attr("display", vis.some((d) => d.inInset) ? null : "none");
    gBox.selectAll("text").attr("x", box.x + 5 / k).attr("y", (t) => (t.top ? box.y + 10 / k : box.y + box.h - 4 / k)).attr("font-size", (t) => t.size / k);
    gDh.selectAll("g.dh-node").data(clusterize(vis), (d) => d.key).join((enter) => {
      const g = enter.append("g").attr("class", "dh-node");
      g.filter((d) => d.members).call((c) => {
        c.classed("is-cluster", true);
        c.append("circle").attr("class", "dh-cluster").attr("r", 10.5);
        c.append("text").attr("class", "cd-count").attr("dy", "0.35em").text((d) => d.members.length);
      });
      g.filter((d) => d.single).attr("style", (d) => `--oc:${d.single.color}`).html(DH_DOC);
      return g;
    })
      .classed("active", (d) => d.single && d.single === active)
      .attr("transform", (d) => `translate(${d.x},${d.y}) scale(${(d.single && d.single === active ? 1.45 : 1.15) / kPx})`)
      .on("click", (e, d) => { e.stopPropagation(); d.single ? openPub(d.single.id, { fly: true }) : openCluster(d); })
      .on("mousemove", (e, d) => showTip(e, d.single ? tipOf(d.single)
        : `<b>${d.members.length} publicaciones</b> · ${esc(d.members[0].p.lugar || "")}<br>${d.members.map((m) => `${esc(m.id)}: ${esc(m.p.titulo_es)}`).join("<br>")}<br><i>Clic para ${inseparable(d.members) ? "ver la lista" : "acercar"}</i>`))
      .on("mouseleave", hideTip);
    gDh.selectAll("g.dh-node.active").raise();
    return vis;
  }
  const tipOf = (d) => `<b>${esc(d.p.titulo_es)}</b><br>${esc(orgName(d.org))} · ${esc(fecha(d.p.fecha))}${d.p.lugar ? `<br>${esc(d.p.lugar)}` : ""}`;
  function openCluster(c) {
    if (inseparable(c.members)) return showGroup(c.members, c.members[0].inInset ? "El Salvador" : c.members[0].p.lugar);
    const [x0, x1] = d3.extent(c.members, (m) => m.x), [y0, y1] = d3.extent(c.members, (m) => m.y);
    const pad = Math.max(4, (x1 - x0) * 0.25, (y1 - y0) * 0.25);
    zoomTo([[x0 - pad, y0 - pad], [x1 + pad, y1 + pad]], 0.8);
  }
  const flyToBox = () => zoomTo([[box.x - 14, box.y - 14], [box.x + box.w + 14, box.y + box.h + 14]], 0.7);
  function flyTo(d) {
    if (d.inInset) flyToBox();
    else zoomTo([[d.x - 25, d.y - 16], [d.x + 25, d.y + 16]]);
  }

  // ---------- Pista en la línea del tiempo (debajo del mapa) ----------
  function renderTimeline() {
    d3.select(tlRow.node().closest(".tl-lane")).style("display", F.on ? null : "none");
    tlRow.selectAll("button").data(F.on ? pubs.filter((d) => F.orgs.has(d.org)) : [], (d) => d.id).join("button")
      .attr("type", "button").attr("class", "tl-dh")
      .style("--oc", (d) => d.color)
      .classed("future", (d) => d.month > month)
      .classed("active", (d) => d === active)
      .attr("aria-label", (d) => `${d.p.titulo_es}, ${orgName(d.org)}, ${fecha(d.p.fecha)}`)
      .style("left", (d) => tlLeft(d.p.fecha))
      .call(tlData, (d) => ({ m: d.month, fecha: fecha(d.p.fecha), titulo: d.p.titulo_es, sub: orgName(d.org) }))
      .on("click", (e, d) => { e.stopPropagation(); openPub(d.id, { fly: d.geo }); });
  }

  function render() {
    d3.select("#layer-dh").classed("off", !F.on);
    const vis = renderMarks();
    legend.select("#dh-count").text(F.on ? `Publicaciones en el mapa: ${vis.length} de ${located.length}` : `${located.length} publicaciones con lugar (capa apagada)`);
    renderTimeline();
    if (Side.current === "orgdh" && view === "mapa") renderPanel();
  }

  // ---------- Panel: selector Infografía · Mapa · Lista ----------
  const switchHtml = () => `<div class="cd-switch dh-switch" role="group" aria-label="Vista">
      <button type="button" data-v="info" class="${IG.current === "orgdh" ? "on" : ""}">Infografía</button>
      <button type="button" data-v="mapa" class="${IG.current !== "orgdh" && view === "mapa" ? "on" : ""}">Mapa</button>
      <button type="button" data-v="lista" class="${IG.current !== "orgdh" && view === "lista" ? "on" : ""}">Lista</button></div>`;
  const headHtml = () => `<div class="pp-tag dh-tag">Org Human Rights</div>
      <h3>${esc(data.subtitulo || data.titulo)}</h3>
      <div class="fu-fecha">Datos al ${esc(fecha(data.fecha))}</div>`;

  function renderPanel() {
    let body = "";
    if (view === "mapa") body = mapaHtml();
    else if (view === "pub" && active) body = pubHtml(active);
    else if (view === "grupo" && groupList) body = groupHtml();
    else { view = "lista"; body = listaHtml(); }
    panel.html(`${switchHtml()}${body}`);
    panel.selectAll(".dh-switch button").on("click", function () { setView(this.dataset.v); });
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
    if (Side.current !== "orgdh") Side.show("orgdh");
    renderPanel();
    render();
  }
  // Clics del panel: abrir ficha, chips, frase original, volver, ver en el mapa
  panel.on("click", (e) => {
    const t = e.target;
    const open = t.closest(".dh-open");
    if (open) { openPub(open.dataset.id, { fly: view === "mapa" || view === "grupo" }); return; }
    const chip = t.closest(".fu-chip");
    if (chip && chip.dataset.caso) { if (casosLayer) casosLayer.openById(chip.dataset.caso); return; }
    if (chip && chip.dataset.muerte) { if (muLayer) muLayer.openById(chip.dataset.muerte); return; }
    const q = t.closest(".dh-quote-btn");
    if (q) {
      const bq = document.getElementById(q.getAttribute("aria-controls"));
      const open2 = q.getAttribute("aria-expanded") !== "true";
      q.setAttribute("aria-expanded", String(open2)); q.textContent = open2 ? "Ocultar frase original" : "Ver frase original";
      bq.hidden = !open2;
      return;
    }
    if (t.closest(".dh-back")) { active = null; view = back; renderPanel(); render(); return; }
    if (t.closest(".dh-onmap") && active) { if (!F.on) setOn(true); flyTo(active); render(); }
  });

  function mapaHtml() {
    const vis = visible();
    return `${headHtml()}
      <p class="caso-intro">Un ícono de documento por publicación con un lugar concreto, del color de su organización. Las casillas por organización, El Salvador y las publicaciones de alcance nacional están en «Leyenda y filtros».</p>
      <p class="cd-index-count">En el mapa ahora (con los filtros y la fecha elegidos): <b>${vis.length}</b> de ${located.length}.</p>
      <ol class="cd-index dh-index">${vis.map((d) => `<li><button type="button" class="dh-open" data-id="${esc(d.id)}">${docSvg(d.org, 18)}
        <span class="t">${esc(d.p.titulo_es)}<small>${esc(orgName(d.org))} · ${esc(fecha(d.p.fecha))} · ${esc(d.p.lugar || "")}</small></span></button></li>`).join("")}</ol>`;
  }
  function showGroup(list, lugar) {
    groupList = { list, lugar };
    view = "grupo";
    active = null;
    if (Side.current !== "orgdh") Side.show("orgdh");
    renderPanel();
    render();
  }
  function groupHtml() {
    const { list, lugar } = groupList;
    return `<button type="button" class="dh-back">← ${back === "mapa" ? "Mapa" : "Volver"}</button>
      <div class="pp-tag dh-tag">Org Human Rights</div>
      <h3>${list.length} publicaciones${lugar ? ` en ${esc(lugar)}` : ""}</h3>
      <ol class="cd-index dh-index">${list.map((d) => `<li><button type="button" class="dh-open" data-id="${esc(d.id)}">${docSvg(d.org, 18)}
        <span class="t">${esc(d.p.titulo_es)}<small>${esc(orgName(d.org))} · ${esc(fecha(d.p.fecha))}</small></span></button></li>`).join("")}</ol>`;
  }

  // ---------- Vista Lista ----------
  const listMatch = (d) => L.orgs.has(d.org) && L.tipos.has(d.p.tipo)
    && (!L.q || [d.p.titulo_es, d.p.titulo, d.p.resumen, ...(d.p.cifras || []).map((c) => `${c.dato} ${c.cita_original}`)].some((v) => FK.norm(v).includes(L.q)));
  function listaHtml() {
    return `${headHtml()}
      ${data.nota ? `<p class="fu-nota">${esc(data.nota)}</p>` : ""}
      <div class="dh-groupby" role="group" aria-label="Agrupar por">Agrupar por
        <button type="button" data-g="org" class="${L.group === "org" ? "on" : ""}" aria-pressed="${L.group === "org"}">Organización</button>
        <button type="button" data-g="cat" class="${L.group === "cat" ? "on" : ""}" aria-pressed="${L.group === "cat"}">Categoría</button></div>
      <input type="search" class="fu-search dh-search" placeholder="Buscar en títulos, resúmenes y cifras" aria-label="Buscar publicaciones" value="${esc(L.qRaw || "")}">
      <details class="dh-filt"><summary>Filtros</summary>
        <fieldset><legend>Organización</legend>${orgs.map((o) => `<label class="chk"><input type="checkbox" class="dh-f-org" value="${esc(o.id)}"${L.orgs.has(o.id) ? " checked" : ""}>${orgDot(o.id)} ${esc(o.nombre)} (${nOrg(o.id)})</label>`).join("")}</fieldset>
        <fieldset><legend>Tipo</legend>${tipos.map((t) => `<label class="chk"><input type="checkbox" class="dh-f-tipo" value="${esc(t)}"${L.tipos.has(t) ? " checked" : ""}> ${esc(t)} (${pubs.filter((d) => d.p.tipo === t).length})</label>`).join("")}</fieldset>
      </details>
      <div class="fu-count" aria-live="polite"></div>
      <div class="dh-groups"></div>`;
  }
  function renderGroups() {
    const shown = pubs.filter(listMatch);
    panel.select(".fu-count").text(shown.length === pubs.length ? `${shown.length} publicaciones` : `${shown.length} de ${pubs.length} publicaciones`);
    const groups = L.group === "org"
      ? orgs.map((o) => ({ key: `o:${o.id}`, label: o.nombre, color: colorOf(o.id), list: shown.filter((d) => d.org === o.id) }))
      : categorias.map((c) => ({ key: `c:${c}`, label: c, list: shown.filter((d) => (d.p.categoria || "Otras") === c) }));
    const html = groups.filter((g) => g.list.length).map((g) => `<details class="fu-group dh-group" data-key="${esc(g.key)}"${L.open.has(g.key) ? " open" : ""}${g.color ? ` style="--oc:${g.color}"` : ""}>
        <summary>${g.color ? `<i class="dh-dot" aria-hidden="true"></i>` : ""}${esc(g.label)} <span class="fu-n">${g.list.length}</span></summary>
        <ul class="dh-list">${[...g.list].sort((a, b) => String(b.p.fecha).localeCompare(String(a.p.fecha))).map((d) => `<li>
          <button type="button" class="dh-open dh-li" data-id="${esc(d.id)}" style="--oc:${d.color}">
            <span class="dh-li-t">${esc(d.p.titulo_es)}</span>
            <span class="dh-li-m">${orgDot(d.org)}${esc(orgName(d.org))} · ${esc(fecha(d.p.fecha))} · ${esc(d.p.tipo)}</span>
            ${(d.p.cifras || [])[0] ? `<span class="dh-li-c">${esc(d.p.cifras[0].dato)}</span>` : ""}
          </button></li>`).join("")}</ul>
      </details>`).join("");
    panel.select(".dh-groups").html(html || '<p class="fu-empty">Ninguna publicación coincide con la búsqueda y los filtros.</p>');
    panel.selectAll(".dh-group").on("toggle", function () { this.open ? L.open.add(this.dataset.key) : L.open.delete(this.dataset.key); });
  }
  function bindLista() {
    panel.selectAll(".dh-groupby button").on("click", function () { L.group = this.dataset.g; L.open.clear(); renderPanel(); });
    panel.select(".dh-search").on("input", function () { L.qRaw = this.value; L.q = FK.norm(this.value.trim()); renderGroups(); });
    panel.selectAll(".dh-f-org").on("change", function () { this.checked ? L.orgs.add(this.value) : L.orgs.delete(this.value); renderGroups(); });
    panel.selectAll(".dh-f-tipo").on("change", function () { this.checked ? L.tipos.add(this.value) : L.tipos.delete(this.value); renderGroups(); });
    renderGroups();
  }
  // "Ver todas las publicaciones de …": la Lista agrupada por organización, solo con esa organización
  function listOrg(id) {
    IG.close();
    L.group = "org"; L.orgs = new Set([id]); L.tipos = new Set(tipos); L.q = ""; L.qRaw = ""; L.open = new Set([`o:${id}`]);
    view = "lista";
    if (Side.current !== "orgdh") Side.show("orgdh");
    renderPanel();
  }

  // ---------- Ficha de publicación ----------
  function openPub(id, { fly = false } = {}) {
    const d = byId.get(id);
    if (!d) return false;
    IG.close();
    if (view !== "pub") back = view === "grupo" ? "grupo" : view;
    active = d;
    view = "pub";
    if (Side.current !== "orgdh") Side.show("orgdh");
    renderPanel();
    panel.node().scrollTop = 0;
    if (fly && d.geo) { if (!F.on) setOn(true); flyTo(d); }
    render();
    return true;
  }
  function pubHtml(d) {
    const p = d.p, o = orgById.get(d.org) || {};
    const meta = [`${orgDot(d.org)}<b style="color:${d.color}">${esc(o.nombre || d.org)}</b>`, esc(p.tipo), esc(fecha(p.fecha)),
      (p.socios || []).length ? `con ${esc(p.socios.join(", "))}` : "", p.autor ? esc(p.autor) : ""].filter(Boolean);
    const cifras = (p.cifras || []).map((c, i) => {
      const sinFrase = /^\[Sin frase textual/i.test(c.cita_original || "");
      const qid = `dh-q-${d.id}-${i}`;
      return `<li>${esc(c.dato)}${sinFrase ? ` <span class="fu-tag dh-tbc" title="${esc(c.cita_original)}">Por confirmar</span>`
        : c.cita_original ? ` <button type="button" class="dh-quote-btn" aria-expanded="false" aria-controls="${qid}">Ver frase original</button>
          <blockquote class="dh-quote" id="${qid}" hidden><i>${esc(c.cita_original)}</i></blockquote>` : ""}</li>`;
    }).join("");
    const chips = [...(p.casos_relacionados || []).map((id) => `<button type="button" class="fu-chip" data-caso="${esc(id)}" title="${esc(casosLayer ? casosLayer.titleOf(id) : "")}">${esc(id)}</button>`),
      ...(p.muertes_relacionadas || []).map((id) => `<button type="button" class="fu-chip dh-chip-mu" data-muerte="${esc(id)}" title="${esc(muTitle(id))}">${esc(id)}${muTitle(id) ? ` · ${esc(muTitle(id))}` : ""}</button>`)];
    return `<button type="button" class="dh-back">← ${back === "mapa" ? "Mapa" : back === "grupo" ? "Volver a la lista del lugar" : "Lista"}</button>
      <div class="pp-tag dh-tag" style="--c:${d.color}">${esc(o.nombre || d.org)} · ${esc(d.id)}</div>
      <h3 class="dh-ti">${esc(p.titulo_es || p.titulo)}</h3>
      ${p.titulo && p.titulo !== p.titulo_es ? `<p class="dh-ti-o"><i>${esc(p.titulo)}</i></p>` : ""}
      ${linkBtns(p, { alt: true })}
      <div class="dh-meta">${meta.join('<span class="dh-sep">·</span>')}</div>
      <div class="fu-tags">${FK.afirmTag(p.tipo_afirmacion)}
        ${p.muro_de_pago === true ? '<span class="fu-tag fu-pay">Requiere suscripción</span>' : ""}
        ${p.verificado === false ? '<span class="fu-tag fu-unver">Por verificar</span>' : ""}
        ${p.nota_verificacion ? `<span class="fu-info" tabindex="0" role="img" aria-label="Verificación: ${esc(p.nota_verificacion)}" title="${esc(p.nota_verificacion)}">i</span>` : ""}</div>
      ${p.resumen ? `<p class="caso-resumen">${esc(p.resumen)}</p>` : ""}
      ${cifras ? `<h4 class="dh-h4">Cifras</h4><ul class="dh-cifras">${cifras}</ul>` : ""}
      ${p.lugar ? `<p class="caso-precision">Ubicación aproximada: ${esc(p.lugar)}${d.inInset ? " · fuera de la proyección del mapa (recuadro de El Salvador)" : ""}
        <button type="button" class="dh-onmap">Ver en el mapa</button></p>` : '<p class="caso-precision">Alcance nacional: sin un lugar concreto en el mapa.</p>'}
      ${chips.length ? `<h4 class="dh-h4">Casos y muertes relacionados</h4><div class="fu-chips">${chips.join("")}</div>` : ""}`;
  }
  const muTitle = (id) => { const r = muLayer && muLayer.list().find((x) => x.id === id); return r ? r.titulo : ""; };

  // ---------- Infografía (ventana común de js/infografia.js) ----------
  function orgHtml(id) {
    const o = orgById.get(id);
    if (!o) return "";
    const pubOf = (pid) => byId.get(pid);
    return `<section class="dh-ofi" style="--oc:${colorOf(o.id)}" aria-live="polite">
      <div class="dh-ofi-h"><h3>${esc(o.nombre)}</h3><span>${esc([o.tipo, o.sede].filter(Boolean).join(" · "))}</span></div>
      <p class="dh-desc">${esc(o.descripcion || "")} ${ext(o.url, "Sitio web ↗", "dh-site")}</p>
      ${o.postura ? `<div class="dh-postura"><b>Postura</b><p>${esc(o.postura)}</p></div>` : ""}
      ${(o.cifras_destacadas || []).length ? `<div class="dh-cards">${o.cifras_destacadas.map((c) => `<div class="dh-card">
          <b>${esc(c.valor)}</b><span>${esc(c.etiqueta)}</span>
          ${pubOf(c.fuente_id) ? `<button type="button" class="dh-ig-open dh-src" data-id="${esc(c.fuente_id)}" title="${esc(pubOf(c.fuente_id).p.titulo_es)}">${esc(c.fuente_id)}</button>` : `<small>${esc(c.fuente_id)}</small>`}
        </div>`).join("")}</div>` : ""}
      ${(o.destacados || []).length ? `<h4 class="dh-h4">Lo más relevante</h4><div class="dh-dest">${o.destacados.map(pubOf).filter(Boolean).map((d) => `<article class="dh-dcard">
          <button type="button" class="dh-ig-open dh-dt" data-id="${esc(d.id)}">${esc(d.p.titulo_es)}</button>
          <div class="dh-dm">${esc(fecha(d.p.fecha))} · ${esc(d.p.tipo)} · ${esc(d.id)}</div>
          <p>${esc(firstLine(d.p.resumen))}</p>
          ${linkBtns(d.p)}
        </article>`).join("")}</div>` : ""}
      <button type="button" class="dh-all" data-org="${esc(o.id)}">Ver todas las publicaciones de ${esc(o.nombre)} (${nOrg(o.id)}) →</button>
    </section>`;
  }
  function drawTimeline(node) {
    const Wd = 1000, rowH = 26, m = { l: 60, r: 14, t: 8, b: 26 }, Hd = m.t + rowH * orgs.length + m.b;
    const x = d3.scaleTime().domain([new Date(2025, 1, 1), new Date(2026, 11, 31)]).range([m.l, Wd - m.r]);
    const y = (id) => m.t + rowH * orgs.findIndex((o) => o.id === id) + rowH / 2;
    const svg = d3.select(node).html("").append("svg").attr("viewBox", [0, 0, Wd, Hd]).attr("class", "mi-svg dh-tl").attr("role", "img")
      .attr("aria-label", "Publicaciones de las cinco organizaciones, de febrero de 2025 a diciembre de 2026");
    svg.append("g").attr("class", "mi-grid").attr("transform", `translate(0,${Hd - m.b})`)
      .call(d3.axisBottom(x).ticks(d3.timeMonth.every(2)).tickSize(-(Hd - m.b - m.t)).tickFormat((t) => `${MESES[t.getMonth()]}${t.getMonth() === 0 || +t === +x.domain()[0] ? ` ${t.getFullYear()}` : ""}`))
      .call((g) => g.select(".domain").remove());
    const rows = svg.append("g").selectAll("g").data(orgs).join("g").attr("class", "dh-tl-row").attr("data-org", (o) => o.id);
    rows.append("line").attr("x1", m.l).attr("x2", Wd - m.r).attr("y1", (o) => y(o.id)).attr("y2", (o) => y(o.id)).attr("stroke", (o) => colorOf(o.id)).attr("stroke-opacity", 0.25);
    rows.append("text").attr("x", m.l - 8).attr("y", (o) => y(o.id)).attr("dy", "0.35em").attr("text-anchor", "end").attr("class", "dh-tl-lab").attr("fill", (o) => colorOf(o.id)).text((o) => o.id);
    svg.append("g").selectAll("circle").data(pubs).join("circle")
      .attr("class", "dh-tl-pt").attr("data-org", (d) => d.org)
      .attr("cx", (d) => x(new Date(`${d.p.fecha}T12:00:00`))).attr("cy", (d) => y(d.org)).attr("r", 6.5)
      .attr("fill", (d) => d.color).attr("tabindex", 0).attr("role", "button")
      .attr("aria-label", (d) => `${d.p.titulo_es}, ${orgName(d.org)}, ${fecha(d.p.fecha)}`)
      .on("mousemove focus", (e, d) => IG.showTip(e.type === "focus" ? { clientX: e.target.getBoundingClientRect().x, clientY: e.target.getBoundingClientRect().y } : e,
        `<b>${esc(d.p.titulo_es)}</b><br>${esc(orgName(d.org))} · ${esc(fecha(d.p.fecha))}`))
      .on("mouseleave blur", IG.hideTip)
      .on("click keydown", (e, d) => { if (e.type === "keydown" && e.key !== "Enter" && e.key !== " ") return; e.preventDefault(); IG.hideTip(); openPub(d.id); });
  }
  function selectOrg(sheet, id) {
    selOrg = id;
    const s = d3.select(sheet);
    s.selectAll(".dh-obtn").classed("on", function () { return this.dataset.org === id; }).attr("aria-pressed", function () { return String(this.dataset.org === id); });
    s.select("#dh-ofi-slot").html(orgHtml(id));
    s.selectAll(".dh-tl-pt, .dh-tl-row").classed("dim", function () { return this.dataset.org !== id; });
    s.selectAll(".dh-tl-pt").filter(function () { return this.dataset.org === id; }).raise();
  }
  IG.register("orgdh", {
    build: () => ({
      kicker: "Organizaciones de derechos humanos sobre ICE", barLabel: "Org Human Rights", title: data.titulo, sub: data.subtitulo,
      fecha: data.fecha, nota: data.nota, color: colorOf(selOrg),
      body: `<div class="dh-obtns" role="group" aria-label="Organizaciones">${orgs.map((o) => `<button type="button" class="dh-obtn" data-org="${esc(o.id)}" style="--oc:${colorOf(o.id)}" aria-pressed="false">
            <b>${esc(o.nombre)}</b><span>${o.n_publicaciones ?? nOrg(o.id)} publicaciones</span></button>`).join("")}</div>
        <div id="dh-ofi-slot"></div>
        <section class="mi-sec"><h3>Publicaciones en el tiempo</h3>
          <p class="mi-cap">Las ${pubs.length} publicaciones de las cinco organizaciones, de febrero de 2025 a diciembre de 2026. Clic en un punto para abrir su ficha.</p>
          <div id="dh-tl-slot"></div></section>
        ${(data.discrepancias || []).length ? `<details class="dh-disc"><summary>Cifras que no coinciden <span class="fu-n">${data.discrepancias.length}</span></summary>
          <p>Cada cifra se da como la publica su organización, con su periodo; no se suman ni se combinan.</p>
          <ul>${data.discrepancias.map((t) => `<li>${esc(t)}</li>`).join("")}</ul></details>` : ""}`,
      fuentes: pubs.map((d) => ({ url: d.p.url, nombre: `${orgName(d.org)}: ${d.p.titulo_es}` })),
      footNotes: [`Verificación: ${pubs.filter((d) => d.p.verificado === true).length} de ${pubs.length} publicaciones con la página original abierta y leída (ver la nota de cada ficha).`],
      archivo: "Org_Human_Rights_ICE.json",
      after: [(sheet) => {
        drawTimeline(sheet.querySelector("#dh-tl-slot"));
        selectOrg(sheet, selOrg);
        d3.select(sheet).on("click.dh", (e) => {
          const b = e.target.closest(".dh-obtn");
          if (b) { selectOrg(sheet, b.dataset.org); return; }
          const o = e.target.closest(".dh-ig-open");
          if (o) { openPub(o.dataset.id); return; }
          const a = e.target.closest(".dh-all");
          if (a) listOrg(a.dataset.org);
        });
      }],
    }),
  });
  // Al cerrar otra infografía (o esta) no hay que hacer nada aquí; si se cerró esta, el selector se actualiza
  IG.onClose(() => { if (Side.current === "orgdh") panel.selectAll(".dh-switch button").classed("on", function () { return this.dataset.v === view || (view === "pub" && this.dataset.v === back); }); });
  function showInfo() {
    if (Side.current !== "orgdh") Side.show("orgdh");
    if (view === "pub" || view === "grupo") view = back === "mapa" ? "mapa" : "lista";
    IG.show("orgdh"); // after[] enlaza los clics de la hoja
    renderPanel(); // el selector del panel marca "Infografía"
  }

  // Desde el menú, la sección se abre en la vista Infografía (después de que el menú muestre su panel)
  d3.selectAll('.mx-open[data-key="dh"]').on("click.dh", () => setTimeout(showInfo, 0));
  Side.onChange((name) => { if (name === "orgdh" && !panel.html()) renderPanel(); });

  // ---------- Sección "Organizaciones de derechos humanos" en los paneles de casos y de muertes ----------
  OrgDH.sectionHtml = (kind, id) => {
    const field = kind === "caso" ? "casos_relacionados" : "muertes_relacionadas";
    const list = pubs.filter((d) => (d.p[field] || []).includes(id));
    if (!list.length) return "";
    return `<div class="caso-fuentes-sec dh-sec">
        <h4>Organizaciones de derechos humanos</h4>
        <ul class="dh-rel">${list.map((d) => `<li>${orgDot(d.org)}<span><b>${esc(orgName(d.org))}</b> · ${ext(d.p.url, d.p.titulo_es, "dh-rel-a")}
          <small>${esc(fecha(d.p.fecha))}</small> <button type="button" class="dh-ficha" data-id="${esc(d.id)}">Ver ficha</button></span></li>`).join("")}</ul>
      </div>`;
  };
  d3.selectAll("#caso-panel, #mu-panel").on("click.dh", (e) => { const b = e.target.closest(".dh-ficha"); if (b) openPub(b.dataset.id); });

  render();
  window.addEventListener("resize", renderMarks);

  return {
    onZoom: renderMarks,
    setMonth(m) { month = m; render(); },
    close() { if (active && view !== "pub") { active = null; render(); } },
    openById: (id) => openPub(id, { fly: true }),
    showInfo,
    list: () => pubs.map((d) => ({ id: d.id, titulo: d.p.titulo_es, sub: `${orgName(d.org)} · ${fecha(d.p.fecha)}`, key: `${d.p.titulo_es} ${d.p.titulo} ${d.id} ${orgName(d.org)}` })),
    get on() { return F.on; },
    nPubs: pubs.length, nOrgs: orgs.length,
  };
}
