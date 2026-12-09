// Estructura de la página: panel único con pestañas (Side), modos del mapa (initLayout), leyenda por modo,
// menú "Explorar", guía "Cómo leer" y hoja inferior en móvil. Se carga antes de los paneles, que usan Side.

// ---------- Panel único con pestañas ----------
// Cada pestaña (.side-tabs [data-pane]) muestra un .pane del mismo nombre; solo hay uno visible a la vez
const Side = (() => {
  const listeners = [];
  let current = "caso";
  const tabs = () => d3.selectAll(".side-tabs [data-pane]");
  function show(name) {
    if (!document.querySelector(`.pane[data-pane="${name}"]`)) return;
    current = name;
    d3.selectAll("#side .pane").property("hidden", function () { return this.dataset.pane !== name; });
    // Una pestaña puede abarcar varios paneles (data-panes): "Ciudadanos" muestra "Con nombre" o "Recuento ProPublica"
    const owns = (t) => (t.dataset.panes || t.dataset.pane).split(" ").includes(name);
    tabs().attr("aria-selected", function () { return String(owns(this)); })
      .attr("tabindex", function () { return owns(this) ? 0 : -1; })
      .classed("on", function () { return owns(this); });
    listeners.forEach((f) => f(name));
  }
  tabs().on("click", function () { show(this.dataset.pane); });
  // Flechas ← → entre pestañas (patrón de pestañas accesibles)
  d3.select(".side-tabs").on("keydown", (e) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft") return;
    const list = tabs().nodes(), i = list.findIndex((t) => (t.dataset.panes || t.dataset.pane).split(" ").includes(current));
    const next = list[(i + (e.key === "ArrowRight" ? 1 : -1) + list.length) % list.length];
    show(next.dataset.pane); next.focus(); e.preventDefault(); e.stopPropagation();
  });
  show(current);
  return { show, get current() { return current; }, onChange: (f) => listeners.push(f) };
})();

// ---------- Modos ----------
const MODES = {
  california: { tab: "crono", label: "California" },
  casos: { tab: "caso", label: "Casos nacionales" },
  opinion: { tab: "opinion", label: "Opinión pública" },
};

const LEGENDS = {
  california: `
    <div><i class="sw cat-operativo"></i>Operativo federal</div>
    <div><i class="sw cat-resistencia"></i>Resistencia / respuesta</div>
    <div><i class="sw cat-contexto"></i>Contexto</div>
    <div><i class="sw sw-gr"></i>Grupo de resistencia</div>
    <div><i class="sw sw-unc"></i>Sin confirmar</div>
    <div><i class="sw sw-halo"></i>Ubicación general</div>
    <div class="dim"><i class="sw sw-caso"></i>Casos nacionales (atenuados)</div>`,
  casos: `
    <div><i class="sw sw-caso"></i>Caso emblemático</div>
    <div><i class="sw sw-caso sw-small"></i>Lugar adicional</div>
    <div class="dim"><i class="sw cat-operativo"></i>Eventos de California (atenuados)</div>`,
  opinion: `
    <div><i class="sw sw-caso"></i>Caso emblemático</div>
    <div class="legend-note">El mapa sirve de contexto: los casos posteriores a la fecha elegida se atenúan.</div>`,
};

// map.js llama a initLayout() con lo que necesita para encuadrar cada modo
function initLayout({ zoomTo, nationalBounds, californiaBounds, onModeChange = () => {} }) {
  const body = d3.select("body");
  let mode = body.attr("data-mode") || "casos";

  function setMode(m, { fly = true, tab = true } = {}) {
    if (!MODES[m]) return;
    const changed = m !== mode;
    mode = m;
    body.attr("data-mode", m);
    d3.selectAll(".modes [data-mode]").attr("aria-selected", function () { return String(this.dataset.mode === m); })
      .classed("on", function () { return this.dataset.mode === m; });
    // California es una capa del panel de capas: se ve (y se enciende su interruptor) solo en su modo
    d3.select("#cal-on").property("checked", m === "california");
    d3.select("#layer-cal").classed("off", m !== "california");
    if (tab) Side.show(MODES[m].tab);
    if (fly) zoomTo(m === "california" ? californiaBounds() : nationalBounds(), m === "california" ? 0.85 : 1);
    // El ancho del panel cambia según el modo: los marcadores recalculan su tamaño en pantalla
    if (changed) requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
    onModeChange(m);
  }
  d3.selectAll(".modes [data-mode]").on("click", function () { setMode(this.dataset.mode); });
  d3.select("#cal-on").on("change", function () { setMode(this.checked ? "california" : "casos"); });
  d3.select("#cal-open-list").on("click", () => { if (mode !== "california") setMode("california"); else Side.show("crono"); });

  // ---------- Secciones de la barra superior ----------
  // Explorar = mapa con capas; Historia = recorrido; Opinión = modo opinión; Fuentes y videos = sus paneles
  const nav = d3.selectAll("#topbar .nav [data-nav]");
  nav.on("click", function () {
    const n = this.dataset.nav;
    if (n !== "historia" && document.body.classList.contains("touring")) d3.select("#tour-card .tc-exit").dispatch("click");
    if (n === "explorar") { if (mode === "opinion") setMode("casos"); else if (!["caso", "ciudadanos", "propublica", "crono", "muertes"].includes(Side.current)) Side.show(MODES[mode].tab); }
    else if (n === "historia") { if (!document.body.classList.contains("touring")) d3.select("#btn-tour").dispatch("click"); }
    else if (n === "opinion") setMode("opinion");
    else if (n === "fuentes") { if (mode === "opinion") setMode("casos", { tab: false }); Side.show("fuentes"); }
    else if (n === "muertes" && mode === "opinion") setMode("casos", { fly: false, tab: false }); // muertes.js abre su panel
    updateNav();
  });
  function updateNav() {
    const cur = document.body.classList.contains("touring") ? "historia" : Side.current === "muertes" ? "muertes"
      : ["fuentes", "videos"].includes(Side.current) ? "fuentes" : mode === "opinion" ? "opinion" : "explorar";
    nav.classed("on", function () { return this.dataset.nav === cur; }).attr("aria-current", function () { return this.dataset.nav === cur ? "page" : null; });
  }
  Side.onChange((name) => {
    // Fuentes y Videos comparten la subbarra "Fuentes | Videos"
    const sub = ["fuentes", "videos"].includes(name);
    d3.select("#side-sub").property("hidden", !sub).selectAll("button").classed("on", function () { return this.dataset.pane === name; });
    updateNav();
  });
  d3.selectAll("#side-sub button").on("click", function () { Side.show(this.dataset.pane); });
  new MutationObserver(updateNav).observe(document.body, { attributes: true, attributeFilter: ["class", "data-mode"] });

  // ---------- Menú "Explorar" y guía "Cómo leer" ----------
  const explore = d3.select("#explore"), btnExplore = d3.select("#btn-explore");
  const help = d3.select("#help"), btnHelp = d3.select("#btn-help");
  const setOpen = (el, btn, v) => { el.property("hidden", !v); btn.attr("aria-expanded", String(v)); };
  btnExplore.on("click", (e) => { e.stopPropagation(); setOpen(explore, btnExplore, explore.property("hidden")); setOpen(help, btnHelp, false); });
  btnHelp.on("click", (e) => { e.stopPropagation(); setOpen(help, btnHelp, help.property("hidden")); setOpen(explore, btnExplore, false); });
  help.select(".pp-close").on("click", () => setOpen(help, btnHelp, false));
  explore.on("click", (e) => e.stopPropagation());
  help.on("click", (e) => e.stopPropagation());
  document.addEventListener("click", () => { setOpen(explore, btnExplore, false); setOpen(help, btnHelp, false); });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") { setOpen(explore, btnExplore, false); setOpen(help, btnHelp, false); }
  });

  // ---------- Móvil: hoja inferior que se amplía ----------
  const side = d3.select("#side"), handle = d3.select("#sheet-handle");
  handle.on("click", () => {
    const v = !side.classed("expanded");
    side.classed("expanded", v);
    handle.attr("aria-expanded", String(v)).attr("aria-label", v ? "Reducir el panel" : "Ampliar el panel");
    requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
  });
  // Cada capa muestra solo su cabecera; ▸ despliega su leyenda y sus filtros (para no tapar el mapa)
  d3.selectAll("#layers .layer").each(function () {
    const layer = d3.select(this), h = layer.select(".layer-h");
    if (h.empty()) return;
    const name = h.select("span").node()?.firstChild?.textContent.trim() || "la capa";
    const b = d3.select(h.node().parentNode).insert("button", () => h.node().nextSibling).attr("type", "button").attr("class", "layer-x")
      .attr("aria-expanded", "false").attr("aria-label", `Leyenda y filtros de ${name}`).text("▸");
    layer.classed("collapsed", true);
    b.on("click", () => {
      const open = layer.classed("collapsed");
      layer.classed("collapsed", !open);
      b.attr("aria-expanded", String(open)).text(open ? "▾" : "▸");
    });
  });

  // El panel de capas empieza plegado en pantallas pequeñas
  if (matchMedia("(max-width: 760px)").matches) d3.select("#layers").property("open", false);

  setMode(mode, { fly: false });
  updateNav();
  return { setMode, get mode() { return mode; } };
}
