// Menú único a la izquierda: buscador, índice en acordeón (capas, datos, infografías, vista del mapa y "Acerca de"),
// vista de la sección abierta con "← Volver" y leyendas de las capas encendidas al pie.
// - Los paneles de siempre (Side, js/layout.js) se muestran dentro de la vista: cualquier código que llame a
//   Side.show() (clic en un marcador, recorrido, enlaces internos) abre esa vista en el menú.
// - Cada bloque de leyenda y filtros de una capa (#layer-*) vive en #layer-store y se mueve a la vista de su capa.
// - La URL guarda las capas encendidas (?capas=casos,cd) y la sección abierta (&ver=muertes).
// No cambia los datos ni el contenido de los paneles. Usa esc(), fechaLarga() y monthIdx() de js/ice.js.

function initMenu({ layout, ice, casos, ciudadanos, propublica, muertes, muertesTot, fuentes, videos, opinion, muLayer, ioLayer, orgdh = {}, dhLayer = null, papers = {}, trSection = null, nwLayer = null }) {
  const body = d3.select("body"), menu = d3.select("#menu");
  const index = d3.select("#menu-index"), view = d3.select("#menu-view");
  const store = d3.select("#layer-store"), slot = d3.select("#mv-layer-slot"), mvLayer = d3.select("#mv-layer");
  const toggleBtn = d3.select("#menu-toggle");
  const small = matchMedia("(max-width: 760px)");
  const norm = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

  // ---------- Contadores calculados de los archivos ----------
  const evs = ice.features.filter((f) => f.properties.capa === "evento");
  const grs = ice.features.filter((f) => f.properties.capa === "grupo");
  const inc = propublica.incidentes || [];
  const COUNTS = {
    "cal-ev": [evs.length, `${evs.length} eventos`],
    "cal-gr": [grs.length, `${grs.length} grupos`],
    casos: [casos.features.length, `${casos.features.length} casos`],
    // Una sola capa: destaca el recuento de ProPublica; los casos con nombre van en un recuadro
    cd: [d3.sum(inc, (d) => d.ciudadanos || 0), `${d3.sum(inc, (d) => d.ciudadanos || 0)} ciudadanos según ProPublica (${inc.length} detenciones distintas) y ${ciudadanos.features.length} casos con nombre`],
    mu: [muertes.features.length, `${muertes.features.length} casos`],
    dh: [(orgdh.publicaciones || []).length, `${(orgdh.publicaciones || []).length} publicaciones de ${(orgdh.organizaciones || []).length} organizaciones`],
    pa: [(papers.papers || []).length, `${(papers.papers || []).length} papers académicos`],
    io: [ioLayer.nEvents, `${ioLayer.nEvents} actividades próximas (${ioLayer.nOccs} fechas)`],
    fuentes: [(fuentes.fuentes || []).length, `${(fuentes.fuentes || []).length} fuentes`],
    videos: [(videos.fuentes || []).length, `${(videos.fuentes || []).length} fuentes`],
    nw: [nwLayer ? nwLayer.n : 0, `${nwLayer ? nwLayer.n : 0} noticias de ${nwLayer ? nwLayer.nMedios : 0} medios`],
    tr: [trSection ? trSection.n : 0, `${trSection ? trSection.n : 0} trackers, tableros y bases de datos`],
    opinion: [Object.keys(opinion.series || {}).length, `${Object.keys(opinion.series || {}).length} series de encuestas`],
  };
  index.selectAll("[data-count]").each(function () {
    const c = COUNTS[this.dataset.count];
    if (!c) return;
    d3.select(this).text(c[0]).attr("title", c[1]);
    // El nombre accesible del botón incluye la cifra con su unidad
    const btn = this.closest("button");
    btn.setAttribute("aria-label", `${btn.querySelector(".mx-name").textContent}: ${c[1]}. Abrir`);
  });

  // ---------- Capas: encendido y apagado ----------
  // Las de California (eventos y grupos) dependen del modo "california" y de sus casillas en la cronología
  const evBox = () => document.getElementById("ice-show-events"), grBox = () => document.getElementById("ice-show-groups");
  const SWITCH = { casos: "casos-on", mu: "mu-on", dh: "dh-on", pa: "pa-on", io: "io-on", nw: "nw-on" };
  const LAYER_KEYS = ["cal-ev", "cal-gr", "casos", "cd", "mu", "dh", "pa", "io", "nw"];
  // "Ciudadanos detenidos" reúne dos interruptores: el recuento de ProPublica (#pp-on) y los casos con nombre (#cd-on)
  const CD_BOXES = () => ["pp-on", "cd-on"].map((id) => document.getElementById(id)).filter(Boolean);
  const setBox = (el, v) => { if (el && el.checked !== v) { el.checked = v; el.dispatchEvent(new Event("change", { bubbles: true })); } };
  function isOn(key) {
    if (key === "cal-ev") return layout.mode === "california" && evBox().checked;
    if (key === "cal-gr") return layout.mode === "california" && grBox().checked;
    if (key === "cd") return CD_BOXES().some((el) => el.checked);
    const el = document.getElementById(SWITCH[key]);
    return !!(el && el.checked);
  }
  function setOn(key, v, { fly = true } = {}) {
    if (key === "cal-ev" || key === "cal-gr") {
      const mine = key === "cal-ev" ? evBox() : grBox(), other = key === "cal-ev" ? grBox() : evBox();
      if (v) {
        if (layout.mode !== "california") { setBox(other, false); layout.setMode("california", { tab: false, fly }); }
        setBox(mine, true);
      } else {
        setBox(mine, false);
        if (!evBox().checked && !grBox().checked && layout.mode === "california") layout.setMode("casos", { tab: false, fly: false });
      }
    } else if (key === "cd") CD_BOXES().forEach((el) => setBox(el, v));
    else setBox(document.getElementById(SWITCH[key]), v);
    sync();
  }
  index.selectAll(".mx-switch").on("change", function () { setOn(this.dataset.key, this.checked); });

  // ---------- Vistas dentro del menú ----------
  const VIEWS = {
    "cal-ev": { pane: "crono", title: "Línea del tiempo de California", block: "#layer-cal" },
    "cal-gr": { pane: "crono", title: "Grupos de resistencia", block: "#layer-cal" },
    caldet: { pane: "caldet", title: "California: detalle del punto", block: null },
    casos: { pane: "caso", title: "Casos emblemáticos", block: "#layer-casos" },
    cd: { pane: "propublica", panes: ["propublica", "ciudadanos"], title: "Ciudadanos detenidos", block: "#layer-cd" },
    mu: { pane: "muertes", title: "Muertes vinculadas a ICE", block: "#layer-mu" },
    dh: { pane: "orgdh", title: "Org Human Rights", block: "#layer-dh" },
    pa: { pane: "papers", title: "Papers", block: "#layer-pa" },
    io: { pane: "calendario", title: "Calendario ICE Out", block: "#layer-io" },
    fuentes: { pane: "fuentes", title: "Fuentes", block: null },
    videos: { pane: "videos", title: "Videos y opinión", block: null },
    opinion: { pane: "opinion", title: "Opinión pública: inmigración y Trump", block: null },
    tr: { pane: "tracking", title: "Tracking ICE", block: null },
    nw: { pane: "news", title: "News", block: "#layer-nw" },
  };
  const keyOfPane = (pane) => (pane === "crono" ? (state.view === "cal-gr" ? "cal-gr" : "cal-ev")
    : Object.keys(VIEWS).find((k) => (VIEWS[k].panes || [VIEWS[k].pane]).includes(pane) && k !== "cal-gr"));
  const state = { view: null, opener: null };

  function returnBlock() { slot.selectAll(":scope > *").each(function () { store.node().appendChild(this); }); }
  function openView(key, { focus = false, opener = null } = {}) {
    const v = VIEWS[key];
    if (!v) return;
    const changed = state.view !== key;
    state.view = key;
    if (opener) state.opener = opener;
    index.property("hidden", true);
    view.property("hidden", false);
    d3.select("#menu-view-title").text(v.title);
    if (changed) {
      returnBlock();
      if (v.block) slot.node().appendChild(document.querySelector(v.block));
      mvLayer.property("hidden", !v.block).property("open", false);
    }
    if (!(v.panes || [v.pane]).includes(Side.current)) Side.show(v.pane);
    setMenuOpen(true);
    if (focus) document.getElementById("menu-view-title").focus();
    updateURL();
  }
  function showIndex({ focus = true } = {}) {
    state.view = null;
    returnBlock();
    view.property("hidden", true);
    index.property("hidden", false);
    if (focus && state.opener && document.contains(state.opener)) state.opener.focus();
    updateURL();
  }
  d3.select("#menu-back").on("click", () => showIndex());
  index.selectAll(".mx-open[data-view]").on("click", function () { openView(this.dataset.key, { focus: true, opener: this }); });

  // Cualquier panel que se abra (clic en un marcador, recorrido, enlace) se muestra dentro del menú
  Side.onChange((pane) => {
    const key = keyOfPane(pane);
    if (key && (state.view !== key || view.property("hidden"))) openView(key);
  });
  // Detalle de un punto de California: antes era una ventana emergente sobre el mapa
  const popup = document.getElementById("ice-popup");
  new MutationObserver(() => {
    if (!popup.hidden) Side.show("caldet");
    else if (Side.current === "caldet") Side.show("crono");
  }).observe(popup, { attributes: true, attributeFilter: ["hidden"] });

  // ---------- Infografías ----------
  index.selectAll(".mx-ig").on("click", function () {
    if (this.dataset.ig === "muertes") muLayer.showInfo(); else Infografia.show(this.dataset.ig);
  });

  // ---------- Acordeón ----------
  function setGroup(btn, open) {
    btn.setAttribute("aria-expanded", String(open));
    document.getElementById(btn.getAttribute("aria-controls")).hidden = !open;
  }
  index.selectAll(".mx-h").on("click", function () { setGroup(this, this.getAttribute("aria-expanded") !== "true"); });

  // ---------- Buscador: filtra las secciones por nombre (y map.js muestra personas, casos y lugares) ----------
  const search = document.getElementById("search"), results = document.getElementById("search-results");
  const saved = new Map(); // estado del acordeón antes de buscar
  search.addEventListener("input", () => {
    const q = norm(search.value.trim());
    if (q && !view.property("hidden")) showIndex({ focus: false });
    index.selectAll(".mx-group").each(function () {
      const g = d3.select(this), btn = this.querySelector(".mx-h");
      if (!q) {
        g.property("hidden", false);
        g.selectAll(".mx-item").property("hidden", false);
        if (saved.has(btn)) setGroup(btn, saved.get(btn));
        return;
      }
      if (!saved.has(btn)) saved.set(btn, btn.getAttribute("aria-expanded") === "true");
      const titleHit = norm(btn.textContent).includes(q);
      const items = g.selectAll(".mx-item");
      let hits = 0;
      if (items.size()) items.each(function () { const ok = titleHit || norm(this.textContent).includes(q); this.hidden = !ok; hits += ok; });
      else hits = titleHit || norm(this.querySelector(".mx-b").textContent).includes(q) ? 1 : 0;
      g.property("hidden", !hits);
      if (hits) setGroup(btn, true);
    });
    if (!q) saved.clear();
    // Si no hay personas ni lugares, no se muestra la lista vacía: las secciones ya están filtradas debajo
    if (results.querySelector(".s-empty") && !results.querySelector("li[data-i]")) results.hidden = true;
    const none = q && !index.selectAll(".mx-group").nodes().some((n) => !n.hidden);
    d3.select("#menu-noresults").remove();
    if (none) index.append("p").attr("id", "menu-noresults").attr("class", "mx-empty").text("Ninguna sección se llama así.");
  });

  // ---------- Leyendas de las capas encendidas, al pie del menú ----------
  const LEG = {
    "cal-ev": { name: "Línea del tiempo de California", parts: () => [...document.querySelectorAll("#layer-cal .lg-row")].filter((r) => !r.querySelector(".sw-gr")) },
    "cal-gr": { name: "Grupos de resistencia", parts: () => [...document.querySelectorAll("#layer-cal .lg-row")].filter((r) => r.querySelector(".sw-gr")) },
    casos: { name: "Casos emblemáticos", parts: () => [...document.querySelectorAll("#layer-casos .lg-row")] },
    cd: { name: "Ciudadanos detenidos", parts: () => [
      ...(document.getElementById("pp-on")?.checked ? document.querySelectorAll("#legend-pp .pp-sizes") : []),
      ...(document.getElementById("cd-on")?.checked ? document.querySelectorAll("#legend-cd .cd-syms") : [])] },
    mu: { name: "Muertes vinculadas a ICE", parts: () => [...document.querySelectorAll("#legend-mu .mu-cats, #legend-mu .mu-syms")] },
    dh: { name: "Org Human Rights", parts: () => [...document.querySelectorAll("#legend-dh .dh-syms")] },
    pa: { name: "Papers", parts: () => [...document.querySelectorAll("#legend-pa .pa-syms")] },
    nw: { name: "News", parts: () => [...document.querySelectorAll("#legend-nw .nw-syms")] },
    io: { name: "Calendario ICE Out", parts: () => [...document.querySelectorAll("#io-legend .lg-row")] },
  };
  const legend = d3.select("#menu-legend");
  let legendOpen = !small.matches;
  function renderLegend() {
    const on = LAYER_KEYS.filter(isOn);
    legend.property("hidden", !on.length).html(`<button type="button" class="ml-h" aria-expanded="${legendOpen}" aria-controls="ml-b">
        Leyenda <small>${on.length} ${on.length === 1 ? "capa encendida" : "capas encendidas"}</small><span aria-hidden="true">${legendOpen ? "▾" : "▸"}</span></button>
      <div class="ml-b" id="ml-b"${legendOpen ? "" : " hidden"}></div>`);
    const b = legend.select(".ml-b").node();
    on.forEach((k) => {
      const box = document.createElement("div");
      box.className = "ml-l";
      box.innerHTML = `<b>${esc(LEG[k].name)}</b>`;
      const syms = document.createElement("div");
      syms.className = "ml-syms";
      LEG[k].parts().forEach((n) => {
        const c = n.cloneNode(true);
        c.querySelectorAll("[id]").forEach((x) => x.removeAttribute("id"));
        c.removeAttribute("id");
        syms.appendChild(c);
      });
      box.appendChild(syms);
      b.appendChild(box);
    });
    legend.select(".ml-h").on("click", () => { legendOpen = !legendOpen; renderLegend(); });
  }

  // ---------- Estado de los interruptores, leyenda y URL ----------
  function sync() {
    index.selectAll(".mx-switch").each(function () {
      const on = isOn(this.dataset.key);
      this.checked = on;
      this.closest(".mx-item").classList.toggle("on", on);
    });
    renderLegend();
    updateURL();
  }
  let urlReady = false;
  function updateURL() {
    if (!urlReady) return;
    const p = new URLSearchParams(location.search);
    p.set("capas", LAYER_KEYS.filter(isOn).join(","));
    if (state.view && state.view !== "caldet") p.set("ver", state.view); else p.delete("ver");
    const qs = p.toString().replace(/%2C/g, ",");
    history.replaceState(history.state, "", `${location.pathname}?${qs}${location.hash}`);
  }
  document.addEventListener("change", (e) => { if (!e.target.closest || !e.target.closest("#menu-index")) setTimeout(sync, 0); });
  new MutationObserver(() => sync()).observe(document.body, { attributes: true, attributeFilter: ["data-mode"] });

  // ---------- Abrir y cerrar el menú (☰). En pantallas pequeñas es un cajón sobre el mapa ----------
  function setMenuOpen(open) {
    const was = !body.classed("menu-closed");
    body.classed("menu-closed", !open);
    toggleBtn.attr("aria-expanded", String(open)).attr("aria-label", open ? "Cerrar el menú" : "Abrir el menú");
    menu.attr("aria-hidden", open ? null : "true");
    if (open) menu.node().removeAttribute("inert"); else menu.node().setAttribute("inert", "");
    // El mapa cambia de ancho en pantalla grande: los marcadores recalculan su tamaño
    if (was !== open && !small.matches) requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
  }
  toggleBtn.on("click", () => {
    const open = body.classed("menu-closed");
    setMenuOpen(open);
    if (open) (view.property("hidden") ? search : document.getElementById("menu-back")).focus();
  });
  // Fase de captura: si hay una infografía abierta, Escape la cierra a ella (su propio código) y nada más
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || document.querySelector(".mu-info:not([hidden])")) return;
    if (document.activeElement === search) return;
    if (!view.property("hidden") && menu.node().contains(document.activeElement)) { showIndex(); e.preventDefault(); }
    else if (small.matches && !body.classed("menu-closed")) { setMenuOpen(false); toggleBtn.node().focus(); }
  }, true);
  small.addEventListener("change", (e) => setMenuOpen(!e.matches));

  // ---------- Acerca de: fecha de cada archivo y notas de verificación ----------
  const evFechas = evs.map((f) => f.properties.fecha_inicio).filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s)).sort();
  const pm = propublica.metadata || {};
  const fecha = (iso) => (/^\d{4}-\d{2}-\d{2}/.test(iso || "") ? fechaLarga(iso.slice(0, 10)) : "");
  const DATES = [
    ["Línea del tiempo de California y grupos", "", evFechas.length ? `el archivo no indica fecha; eventos del ${fechaLarga(evFechas[0])} al ${fechaLarga(evFechas[evFechas.length - 1])}` : "el archivo no indica fecha"],
    ["Casos emblemáticos", fecha((casos.metadata || {}).fecha)],
    ["Ciudadanos detenidos", fecha((ciudadanos.metadata || {}).fecha)],
    ["Recuento ProPublica", fecha(pm.extraido), pm.periodo ? `periodo: ${pm.periodo}` : ""],
    ["Muertes vinculadas a ICE", fecha((muertes.metadata || {}).fecha), muertesTot.fecha ? `cifras por fuente: ${fecha(muertesTot.fecha)}` : ""],
    ["Fuentes", fecha(fuentes.fecha)], ["Videos y opinión", fecha(videos.fecha)], ["Opinión pública", fecha(opinion.fecha)],
    ["Org Human Rights", fecha(orgdh.fecha)], ["Papers", fecha(papers.fecha)], ["Tracking ICE", fecha(trSection && trSection.fecha)], ["News", fecha(nwLayer && nwLayer.fecha)],
    ["Calendario ICE Out", fecha(ioLayer.meta.fecha_consulta), "se regenera cada día; lo pasado se oculta al cargar"],
  ];
  const NOTES = [
    ["Casos emblemáticos", (casos.metadata || {}).nota], ["Ciudadanos detenidos", (ciudadanos.metadata || {}).nota],
    ["Recuento ProPublica", pm.metodo_propublica], ["Muertes vinculadas a ICE", (muertes.metadata || {}).nota],
    ["Fuentes", fuentes.nota], ["Org Human Rights", orgdh.nota], ["Papers", papers.nota], ["Tracking ICE", trSection && trSection.nota], ["News", nwLayer && nwLayer.nota], ["Videos y opinión", videos.nota], ["Opinión pública", opinion.nota],
    ["Calendario ICE Out", ioLayer.meta.nota],
  ].filter(([, t]) => t);
  d3.select("#about-dates").html(`<h4>Fecha de los datos</h4>
    <ul class="ab-dates">${DATES.map(([n, f, extra = ""]) => `<li><b>${esc(n)}</b>: ${esc([f ? `datos al ${f}` : "", extra].filter(Boolean).join(" · "))}</li>`).join("")}</ul>
    <h4>Notas de verificación</h4>
    ${NOTES.map(([n, t]) => `<details class="ab-note"><summary>${esc(n)}</summary><p>${esc(t)}</p></details>`).join("")}`);

  // ---------- Estado inicial: URL (?capas=…&ver=…) y menú plegado en pantallas pequeñas ----------
  const params = new URLSearchParams(location.search);
  const capas = params.get("capas");
  if (capas !== null) {
    const want = new Set(capas.split(",").filter(Boolean).map((k) => (k === "pp" ? "cd" : k))); // "pp" = enlaces antiguos
    // Primero se apagan y luego se encienden (California necesita su modo antes de sus casillas)
    LAYER_KEYS.forEach((k) => { if (!want.has(k) && isOn(k)) setOn(k, false, { fly: false }); });
    LAYER_KEYS.forEach((k) => { if (want.has(k) && !isOn(k)) setOn(k, true, { fly: false }); });
  }
  setMenuOpen(!small.matches);
  const ver = params.get("ver") === "pp" ? "cd" : params.get("ver");
  if (ver && VIEWS[ver] && !location.hash) openView(ver);
  urlReady = true;
  sync();
  return { openView, showIndex, setOn, isOn, setMenuOpen };
}
