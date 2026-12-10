// Línea del tiempo lineal (debajo del mapa): eje con un mes por columna, una pista por capa encendida,
// cursor del mes elegido y franja #tl-focus que muestra en claro la fecha y el evento.
// Las capas dibujan sus puntos en su pista (ice.js, casos.js, ciudadanos.js, propublica.js, muertes.js)
// con tlLeft() y tlData(); aquí solo se leen esos atributos (data-m, data-fecha, data-titulo, data-sub).
function initLinea({ getMonth, setMonth, onUserInput = () => {} }) {
  const grid = document.getElementById("tl-grid");
  const axis = document.getElementById("tl-axis");
  const focus = document.getElementById("tl-focus");
  const range = document.getElementById("tl-range");

  // ---------- Eje: años arriba, meses abajo ----------
  const pct = (v) => `${((v / TL_MONTHS) * 100).toFixed(3)}%`;
  const years = d3.range(Math.ceil(TL_MONTHS / 12)).map((y) => TL_YEAR0 + y);
  axis.insertAdjacentHTML("afterbegin",
    years.map((y, i) => `<span class="tl-yr" style="left:${pct(i * 12)};width:${pct(Math.min(12, TL_MONTHS - i * 12))}">${y}</span>`).join("")
    + d3.range(TL_MONTHS).map((m) => `<span class="tl-mo${m % 3 === 0 ? " q" : ""}${m % 12 === 0 ? " y0" : ""}" data-m="${m}" style="left:${pct(m)};width:${pct(1)}">${MESES[m % 12]}</span>`).join(""));
  const monthEls = [...axis.querySelectorAll(".tl-mo")];

  // ---------- Elegir el mes arrastrando sobre el eje (el teclado usa #tl-range, que sigue en el eje) ----------
  const monthAt = (clientX) => {
    const r = axis.getBoundingClientRect();
    return Math.max(0, Math.min(TL_MONTHS - 1, Math.floor(((clientX - r.left) / r.width) * TL_MONTHS)));
  };
  let dragging = false;
  axis.addEventListener("pointerdown", (e) => {
    if (e.button !== 0) return;
    dragging = true; onUserInput();
    try { axis.setPointerCapture(e.pointerId); } catch { /* puntero sin captura: se sigue igual */ }
    setMonth(monthAt(e.clientX));
    e.preventDefault(); range.focus({ preventScroll: true });
  });
  axis.addEventListener("pointermove", (e) => {
    if (dragging) { const m = monthAt(e.clientX); if (m !== getMonth()) setMonth(m); }
    else showMonthHover(monthAt(e.clientX));
  });
  const endDrag = () => { dragging = false; };
  axis.addEventListener("pointerup", endDrag);
  axis.addEventListener("pointercancel", endDrag);
  axis.addEventListener("pointerleave", () => { if (!dragging) { hover = null; render(); } });

  // ---------- Franja de foco ----------
  let hover = null; // botón señalado (ratón o teclado) o { month } al pasar por el eje
  const laneOf = (b) => b.closest(".tl-lane");
  const laneOn = (l) => l.style.display !== "none";
  const SW = { cal: "sw cat-operativo", casos: "sw sw-caso", cd: "sw sw-cd", pp: "sw sw-pp", mu: "sw sw-mu", dh: "sw sw-dh", pa: "sw sw-pa" };

  function itemHtml(b) {
    const lane = laneOf(b).dataset.lane;
    return `<span class="tf-k">Fecha</span><b class="tf-date">${esc(b.dataset.fecha)}</b>
      <span class="tf-ev"><i class="${SW[lane]}"></i><span class="tf-t">${esc(b.dataset.titulo)}</span>
      ${b.dataset.sub ? `<span class="tf-s">${esc(b.dataset.sub)}</span>` : ""}</span>`;
  }

  // Lo que pasó en el mes m, por pista encendida: con 1–2 hechos se nombran; con más, se cuentan
  const MANY = { cal: (n) => `${n} eventos en California`, cd: (n) => `${n} ciudadanos detenidos con nombre`, mu: (n) => `${n} muertes`, casos: (n) => `${n} casos emblemáticos` };
  function monthHtml(m, label) {
    const parts = [];
    for (const l of grid.querySelectorAll(".tl-lane[data-lane]")) {
      if (!laneOn(l)) continue;
      const key = l.dataset.lane;
      const bs = [...l.querySelectorAll(`button[data-m="${m}"]`)];
      if (key === "pp") {
        const b = bs[0];
        if (b && +b.dataset.n) parts.push(`<span class="tf-part"><i class="${SW.pp}"></i>${esc(b.dataset.titulo)} (ProPublica)</span>`);
        continue;
      }
      if (!bs.length) continue;
      if (bs.length <= 2 || key === "casos") bs.forEach((b) => parts.push(
        `<button type="button" class="tf-part tf-link" data-lane="${key}" data-i="${[...l.querySelectorAll("button")].indexOf(b)}"><i class="${SW[key]}"></i>${esc(b.dataset.titulo)}</button>`));
      else parts.push(`<span class="tf-part"><i class="${SW[key]}"></i>${MANY[key](bs.length)}</span>`);
    }
    return `<span class="tf-k">${label}</span><b class="tf-date">${monthLabel(m)}</b>
      <span class="tf-parts">${parts.join("") || '<span class="tf-none">Sin hechos registrados este mes en las capas encendidas.</span>'}</span>`;
  }

  function render() {
    const m = getMonth();
    if (hover && hover.nodeType === 1 && hover.isConnected) focus.innerHTML = itemHtml(hover);
    else if (hover && hover.month !== undefined) focus.innerHTML = monthHtml(hover.month, "Mes");
    else focus.innerHTML = monthHtml(m, "Mes elegido");
    focus.classList.toggle("is-item", !!(hover && hover.nodeType === 1));
    // Eje y cursor
    grid.style.setProperty("--tl-m", m);
    // Eje estrecho (menú ancho o pantalla pequeña): solo se rotula un mes de cada tres
    grid.classList.toggle("tl-narrow", axis.clientWidth / TL_MONTHS < 30);
    monthEls.forEach((el, i) => { el.classList.toggle("cur", i === m); el.classList.toggle("future", i > m); });
  }
  function showMonthHover(m) {
    if (hover && hover.month === m) return;
    hover = { month: m }; render();
  }

  // Señalar un punto de cualquier pista (ratón o teclado) lo muestra en la franja
  const pick = (e) => e.target.closest && e.target.closest(".tl-lt button[data-titulo]");
  grid.addEventListener("pointerover", (e) => { const b = pick(e); if (b) { hover = b; render(); } });
  grid.addEventListener("pointerout", (e) => { const b = pick(e); if (b && hover === b) { hover = null; render(); } });
  grid.addEventListener("focusin", (e) => { const b = pick(e); if (b) { hover = b; render(); } });
  grid.addEventListener("focusout", (e) => { const b = pick(e); if (b && hover === b) { hover = null; render(); } });

  // Los nombres de la franja abren su caso (mismo efecto que el clic en el punto)
  focus.addEventListener("click", (e) => {
    const t = e.target.closest(".tf-link");
    if (!t) return;
    const b = grid.querySelectorAll(`.tl-lane[data-lane="${t.dataset.lane}"] button`)[+t.dataset.i];
    if (b) b.click();
  });

  // Al encender o apagar capas cambian las pistas visibles: se rehace la franja
  const later = () => setTimeout(render, 0);
  document.addEventListener("change", later);
  new MutationObserver(later).observe(document.body, { attributes: true, attributeFilter: ["data-mode"] });

  window.addEventListener("resize", () => setTimeout(render, 0));
  render();
  return { update: render };
}
