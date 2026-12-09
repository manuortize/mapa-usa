// Recorrido paso a paso: 10 pasos en orden cronológico que alternan casos y datos de opinión.
// No avanza solo: "Siguiente" / "Anterior" (o flechas ← → del teclado). Cada paso fija el modo, la fecha de la
// línea del tiempo, el encuadre del mapa y la pestaña del panel. "Salir" deja el mapa libre en ese punto.
// Las cifras salen de los JSON del mapa (casos, Opinion_inmigracion_Trump, Fuentes_videos_ICE).

const TOUR_STEPS = [
  { mode: "casos", fecha: "Inicio", month: "2026-12", view: "national", tab: "caso",
    titulo: "Diez casos que marcaron la opinión pública",
    texto: "Entre 2025 y 2026, diez casos de ICE y otras agencias federales tuvieron un peso especial en la opinión pública. Este recorrido los sigue en orden y los cruza con las encuestas." },
  { mode: "casos", fecha: "Ene–mar 2025", month: "2025-03", view: "national", casos: ["CE-06", "CE-01", "CE-02"], open: "CE-06",
    titulo: "Muertes bajo custodia, CECOT y Öztürk",
    texto: "Récord de muertes bajo custodia de ICE, envíos a la cárcel CECOT de El Salvador y la detención de la estudiante Rümeysa Öztürk." },
  { mode: "california", fecha: "Jun 2025", month: "2025-06", view: "casos", casos: ["CE-03"], pad: 0.25, open: "CE-03",
    titulo: "Redadas y despliegue militar en Los Ángeles",
    texto: "En modo California se ven también los eventos de ICE registrados en la zona hasta junio de 2025." },
  { mode: "opinion", fecha: "Jun 2025", month: "2025-06", view: "national", tab: "opinion", scroll: "#op-chart-a",
    titulo: "Récord: 79 % ve la inmigración como algo bueno",
    texto: "En junio de 2025, el 79 % de los estadounidenses dijo a Gallup que la inmigración es algo bueno para el país, la cifra más alta de la serie. En 2026 fue el 73 %." },
  { mode: "casos", fecha: "Sep 2025", month: "2025-09", view: "casos", casos: ["CE-04", "CE-05"], open: "CE-04",
    titulo: "Hyundai en Georgia y Midway Blitz en Chicago",
    texto: "Redada en la planta de Hyundai-LG en Georgia y la Operación Midway Blitz en Chicago y sus suburbios." },
  { mode: "opinion", fecha: "2025", month: "2025-12", view: "national", tab: "opinion", scroll: "#op-chart-b",
    titulo: "La aprobación de Trump baja de 47 % a 36 %",
    texto: "Según Gallup, la aprobación de Trump pasó del 47 % en enero al 36 % en diciembre de 2025, y la desaprobación, del 48 % al 59 %." },
  { mode: "casos", fecha: "Ene 2026", month: "2026-01", view: "casos", casos: ["CE-07", "CE-08", "CE-09"], open: "CE-07",
    titulo: "Tres casos en Minneapolis",
    texto: "En 17 días: el homicidio de Renée Good (7 ene), la detención de Liam Conejo Ramos, de 5 años (20 ene), y el homicidio de Alex Pretti (24 ene)." },
  { mode: "opinion", fecha: "Ene 2026", month: "2026-01", view: "national", tab: "videos",
    titulo: "La opinión después de Minneapolis",
    texto: "“ICE ha ido demasiado lejos”: 54 % en junio de 2025 y 65 % a finales de enero de 2026 (NPR/PBS/Marist). El 82 % de los votantes registrados vio el video de la muerte de Renée Good (Quinnipiac)." },
  { mode: "casos", fecha: "Jul 2026", month: "2026-07", view: "national", casos: ["CE-10"], open: "CE-10",
    titulo: "Houston y Biddeford",
    texto: "Homicidios de Lorenzo Salgado Araujo en Houston y de Johan Sebastián Durán Guerrero en Maine." },
  { mode: "casos", fecha: "Hoy", month: "2026-12", view: "national", tab: "fuentes",
    titulo: "Cómo leer los datos y las fuentes",
    texto: "Cada fuente lleva su tipo de afirmación: evidencia, opinión experta o dato oficial no verificado. Las ubicaciones son aproximadas. En las pestañas Fuentes, Videos y Opinión están todos los enlaces." },
];

function initTour({ layout, casosLayer, iceLayer, zoomTo, steps = TOUR_STEPS }) {
  const card = d3.select("#tour-card");
  const btn = d3.select("#btn-tour");
  let i = -1; // paso actual; -1 = recorrido cerrado

  const monthOf = (ym) => monthIdx(`${ym}-01`);

  function go(n) {
    i = Math.max(0, Math.min(steps.length - 1, n));
    const s = steps[i];
    layout.setMode(s.mode, { fly: false, tab: false });
    iceLayer.setMonth(monthOf(s.month));
    if (s.open) casosLayer.openById(s.open, { fly: false, tab: !s.tab });
    else casosLayer.close();
    if (s.tab) Side.show(s.tab);
    if (s.view === "casos") zoomTo(casosLayer.boundsOf(s.casos), s.pad ?? 0.85);
    else zoomTo(casosLayer.nationalBounds(), 1);
    if (s.scroll) {
      const pane = document.querySelector(`.pane[data-pane="${s.tab}"]`), el = pane && pane.querySelector(s.scroll);
      if (el) pane.scrollTop = el.offsetTop - 8;
    }
    render();
  }

  function render() {
    d3.select("body").classed("touring", i >= 0);
    btn.text(i >= 0 ? `Recorrido: paso ${i + 1} de ${steps.length}` : "Recorrido paso a paso").attr("aria-pressed", String(i >= 0));
    if (i < 0) { card.property("hidden", true).html(""); return; }
    const s = steps[i], last = i === steps.length - 1;
    card.property("hidden", false).html(`
      <div class="tc-k">Recorrido · paso ${i + 1} de ${steps.length} <button type="button" class="tc-exit">Salir ✕</button></div>
      <div class="tc-date">${esc(s.fecha)} · ${esc(MODES[s.mode].label)}</div>
      <h2>${esc(s.titulo)}</h2>
      <p>${esc(s.texto)}</p>
      ${(s.casos || []).length ? `<div class="tc-casos">${s.casos.map((id) => {
        const t = casosLayer.titleOf(id);
        return `<button type="button" data-id="${esc(id)}" title="${esc(t)}" aria-label="Abrir el caso ${esc(t)}">${esc(t.split(".")[0])}</button>`;
      }).join("")}</div>` : ""}
      <div class="tc-dots" aria-hidden="true">${steps.map((_, j) => `<i class="${j < i ? "done" : j === i ? "now" : ""}"></i>`).join("")}</div>
      <div class="tc-nav">
        <button type="button" class="btn tc-prev" ${i === 0 ? "disabled" : ""}>‹ Anterior</button>
        <span class="tc-hint">o flechas ← →</span>
        <button type="button" class="btn primary tc-next">${last ? "Terminar" : "Siguiente ›"}</button>
      </div>`);
    card.select(".tc-prev").on("click", () => go(i - 1));
    card.select(".tc-next").on("click", () => (last ? exit() : go(i + 1)));
    card.select(".tc-exit").on("click", exit);
    card.selectAll(".tc-casos button").on("click", function () { casosLayer.openById(this.dataset.id, { fly: true }); });
  }

  function exit() { i = -1; render(); btn.node().focus(); }

  btn.on("click", () => (i >= 0 ? card.select(".tc-next").node()?.focus() : (go(0), card.select(".tc-next").node()?.focus())));
  document.addEventListener("keydown", (e) => {
    if (i < 0 || e.altKey || e.ctrlKey || e.metaKey) return;
    if (e.target.closest?.("input, select, textarea, [role=tab]")) return;
    if (e.key === "ArrowRight") { go(i + 1); e.preventDefault(); }
    else if (e.key === "ArrowLeft") { go(i - 1); e.preventDefault(); }
    else if (e.key === "Escape") exit();
  });

  render();
  return { go, exit, get step() { return i; }, steps };
}
