// Estructura de la página: paneles (Side) que el menú único muestra dentro de su vista (js/menu.js) y modos del
// mapa (initLayout). Se carga antes de los paneles, que usan Side.

// ---------- Panel único con pestañas ----------
// Cada pestaña (.side-tabs [data-pane]) muestra un .pane del mismo nombre; solo hay uno visible a la vez
const Side = (() => {
  const listeners = [];
  let current = "caso";
  const tabs = () => d3.selectAll(".side-tabs [data-pane]");
  function show(name) {
    if (!document.querySelector(`.pane[data-pane="${name}"]`)) return;
    current = name;
    d3.selectAll("#side-body .pane").property("hidden", function () { return this.dataset.pane !== name; });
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

  // La barra superior, el menú "Lugar", la guía, la hoja del móvil y el pliegue de cada capa ya no existen:
  // todos los controles están en el menú único (js/menu.js).

  setMode(mode, { fly: false });
  return { setMode, get mode() { return mode; } };
}
