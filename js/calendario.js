// Sección "Calendario ICE Out" (data/calendario/Calendario_ICE_Out.geojson): mítines, vigilias, talleres, vigilancias
// y otras actividades de organizaciones que se oponen a ICE. Un punto del GeoJSON = una fecha (ocurrencia) de una
// actividad (evento_id). El archivo lo regenera cada día actualizar_calendario.py; el mapa solo lee el archivo
// (nunca consulta Mobilize) y oculta al cargar lo que ya terminó según la hora del navegador.
// - Capa del mapa (grupo gIo): un marcador por actividad (su próxima fecha dentro del periodo elegido), con
//   "+N" si tiene más fechas, clusters en la vista nacional y forma de "ficha" redondeada propia de esta capa.
// - Pane "calendario" del menú: selector Mapa · Calendario · Lista, periodo Semana · Mes · Año (‹ Hoy ›), filtros,
//   contador, actividades permanentes y ficha de detalle. La vista Calendario ensancha el menú (body.io-wide).
// Usa esc() y link() de js/ice.js, Side de js/layout.js.

const IO_FAM = [
  { key: "mitin", label: "Mitin, protesta o marcha", color: "#d7263d", tipos: ["Mitin / protesta", "Marcha"] },
  { key: "vis", label: "Acción de visibilidad o solidaridad", color: "#f08a24", tipos: ["Acción de visibilidad", "Acción de solidaridad"] },
  // Vigilia: el violeta propuesto (#7b4fd6) era casi igual al de Ciudadanos detenidos (#6d3fc9)
  { key: "vig", label: "Vigilia", color: "#a8329c", tipos: ["Vigilia"] },
  { key: "taller", label: "Taller / Conozca sus derechos", color: "#1f8a70", tipos: ["Taller / Conozca sus derechos"] },
  { key: "watch", label: "Vigilancia, acompañamiento o respuesta rápida", color: "#1c64d1",
    tipos: ["Observación / vigilancia (ICE Watch)", "Acompañamiento / tribunal", "Respuesta rápida / línea de ayuda"] },
  { key: "otra", label: "Reuniones y otras actividades", color: "#6b7280", tipos: [] },
];
const ioFamOf = (tipo) => IO_FAM.find((f) => f.tipos.includes(tipo)) || IO_FAM[IO_FAM.length - 1];
const IO_VERIF = [
  { value: "Anunciado por el organizador (redes o sitio oficial)", short: "Organizador (redes o sitio oficial)", cls: "iv-org", border: "solid" },
  { value: "Anunciado por el organizador y reportado por un medio", short: "Organizador y medio", cls: "iv-orgmed", border: "solid" },
  { value: "Reportado por un medio", short: "Solo un medio", cls: "iv-med", border: "dashed" },
  { value: "Anunciado por el organizador (Mobilize)", short: "Organizador en Mobilize", cls: "iv-mob", border: "thin" },
];
const ioVerifOf = (v) => IO_VERIF.find((x) => x.value === v) || { value: v || "", short: v || "Sin dato", cls: "iv-mob", border: "thin" };
const IO_TZ = { "America/Los_Angeles": "PT", "America/Chicago": "CT", "America/New_York": "ET", "America/Denver": "MT", "America/Phoenix": "MT" };
const IO_DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
const IO_DIAS_C = ["dom", "lun", "mar", "mié", "jue", "vie", "sáb"];
const IO_MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const IO_MESES_C = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];

// Fechas como texto "AAAA-MM-DD"; la aritmética se hace a mediodía UTC para no tropezar con cambios de horario
const ioD = (s) => new Date(`${s}T12:00:00Z`);
const ioIso = (d) => d.toISOString().slice(0, 10);
const ioAdd = (s, n) => { const d = ioD(s); d.setUTCDate(d.getUTCDate() + n); return ioIso(d); };
const ioToday = () => { const t = new Date(); return ioIso(new Date(Date.UTC(t.getFullYear(), t.getMonth(), t.getDate(), 12))); };
const ioMonday = (s) => ioAdd(s, -((ioD(s).getUTCDay() + 6) % 7));
const ioCorta = (s) => { const d = ioD(s); return `${IO_DIAS_C[d.getUTCDay()]} ${d.getUTCDate()} ${IO_MESES_C[d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
const ioLarga = (s, year = false) => { const d = ioD(s); const t = `${IO_DIAS[d.getUTCDay()]} ${d.getUTCDate()} de ${IO_MESES[d.getUTCMonth()]}${year ? ` de ${d.getUTCFullYear()}` : ""}`; return t[0].toUpperCase() + t.slice(1); };
const ioMin = (h) => { const m = String(h || "").match(/^(\d{1,2}):(\d{2})/); return m ? +m[1] * 60 + +m[2] : null; };
const ioHora = (min) => { const h = Math.floor(min / 60) % 24, m = min % 60; return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "a. m." : "p. m."}`; };

function initCalendario({ data, projection, gIo, zoomTo, getK }) {
  const meta = data.metadata || {};
  const panel = d3.select("#io-panel");
  const legendBox = d3.select("#io-legend");
  const onBox = d3.select("#io-on");
  const small = matchMedia("(max-width: 760px)");
  const norm = (t) => String(t || "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const tz = (o) => IO_TZ[o.p.zona_horaria] || o.p.zona_horaria || "";
  const horaTxt = (o) => (o.start == null ? "Hora por confirmar" : `${ioHora(o.start)}${o.end != null ? ` – ${ioHora(o.end)}` : ""} ${tz(o)}`);

  // ---------- Datos: ocurrencias que aún no terminaron ----------
  const now = Date.now();
  const offsetOf = (iso) => (String(iso || "").match(/[+-]\d{2}:\d{2}$/) || ["Z"])[0];
  const all = (data.features || []).map((f, i) => {
    const p = f.properties || {};
    const xy = f.geometry && projection(f.geometry.coordinates);
    const perm = p.permanente === true;
    const start = ioMin(p.hora_inicio), end = ioMin(p.hora_fin);
    // Fin: fin_iso; sin hora publicada, la actividad dura todo su día (no se oculta a las 2 a. m.)
    let endMs = Infinity;
    if (!perm) {
      if (start == null) endMs = Date.parse(`${p.fecha}T23:59:59${offsetOf(p.inicio_iso)}`);
      else endMs = Date.parse(p.fin_iso) || Date.parse(p.inicio_iso) + 2 * 3600e3;
    }
    return {
      key: String(i), p, id: p.id, ev: p.evento_id || p.id, date: perm ? null : p.fecha, start, end, perm, endMs,
      fam: ioFamOf(p.tipo), verif: ioVerifOf(p.verificacion), sec: p.enfoque_ice === "Secundario",
      x: xy ? xy[0] : null, y: xy ? xy[1] : null,
      text: norm(`${p.titulo} ${p.organizador} ${p.ciudad}`),
    };
  });
  const occs = all.filter((o) => o.perm || !(o.endMs < now))
    .sort((a, b) => d3.ascending(a.date || "", b.date || "") || d3.ascending(a.start ?? -1, b.start ?? -1) || d3.ascending(a.id, b.id));
  const byEv = d3.group(occs, (o) => o.ev);
  const hiddenPast = all.length - occs.length;

  // ---------- Filtros ----------
  const regions = (meta.alcance && meta.alcance.length ? meta.alcance : [...new Set(occs.map((o) => o.p.region))]);
  const tipos = [...new Set(occs.map((o) => o.p.tipo))].sort((a, b) => IO_FAM.indexOf(ioFamOf(a)) - IO_FAM.indexOf(ioFamOf(b)) || a.localeCompare(b));
  const verifs = (meta.valores_verificacion && meta.valores_verificacion.length ? meta.valores_verificacion : IO_VERIF.map((v) => v.value));
  const F = { on: false, regions: new Set(regions), tipos: new Set(tipos), verifs: new Set(verifs), principal: true, perm: true, q: "", qRaw: "" };
  const passes = (o) => F.regions.has(o.p.region) && F.tipos.has(o.p.tipo) && F.verifs.has(o.p.verificacion)
    && (!F.principal || !o.sec) && (!F.q || o.text.includes(F.q)) && (!o.perm || F.perm);

  // ---------- Periodo (semana lunes–domingo, mes o año) y vista ----------
  const S = { mode: "semana", anchor: ioToday(), view: "calendario", detail: null, place: null };
  function range() {
    const a = S.anchor;
    if (S.mode === "semana") { const m = ioMonday(a); return [m, ioAdd(m, 6)]; }
    if (S.mode === "mes") { const d = ioD(a); return [ioIso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1, 12))), ioIso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0, 12)))]; }
    return [`${a.slice(0, 4)}-01-01`, `${a.slice(0, 4)}-12-31`];
  }
  function rangeLabel() {
    const [a, b] = range(), da = ioD(a), db = ioD(b);
    if (S.mode === "semana") {
      return da.getUTCMonth() === db.getUTCMonth()
        ? `${da.getUTCDate()} – ${db.getUTCDate()} ${IO_MESES_C[db.getUTCMonth()]} ${db.getUTCFullYear()}`
        : `${da.getUTCDate()} ${IO_MESES_C[da.getUTCMonth()]}${da.getUTCFullYear() !== db.getUTCFullYear() ? ` ${da.getUTCFullYear()}` : ""} – ${db.getUTCDate()} ${IO_MESES_C[db.getUTCMonth()]} ${db.getUTCFullYear()}`;
    }
    if (S.mode === "mes") return `${IO_MESES[da.getUTCMonth()]} ${da.getUTCFullYear()}`;
    return a.slice(0, 4);
  }
  function shift(dir) {
    const d = ioD(S.anchor);
    if (S.mode === "semana") S.anchor = ioAdd(S.anchor, 7 * dir);
    else if (S.mode === "mes") S.anchor = ioIso(new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + dir, 1, 12)));
    else S.anchor = `${d.getUTCFullYear() + dir}-01-01`;
  }
  const inRange = (o) => { const [a, b] = range(); return !o.perm && o.date >= a && o.date <= b; };
  const periodOccs = () => occs.filter((o) => !o.perm && passes(o) && inRange(o));
  const permOccs = () => occs.filter((o) => o.perm && passes(o));

  // ---------- Mapa: un marcador por actividad, clusters en la vista nacional ----------
  const gMarks = gIo.append("g");
  function mapItems() {
    if (!F.on) return [];
    const first = new Map();
    for (const o of periodOccs()) if (o.x != null && !first.has(o.ev)) first.set(o.ev, o);
    const list = [...first.values()];
    for (const o of permOccs()) if (o.x != null) list.push(o);
    return list;
  }
  const CLUSTER_PX = 16;
  function clusters(list, k) {
    const out = [];
    for (const o of list.slice().sort((a, b) => a.x - b.x)) {
      const c = out.find((q) => Math.hypot((q.x - o.x) * k, (q.y - o.y) * k) < CLUSTER_PX);
      if (c) { c.members.push(o); c.x = d3.mean(c.members, (m) => m.x); c.y = d3.mean(c.members, (m) => m.y); }
      else out.push({ x: o.x, y: o.y, members: [o] });
    }
    return out;
  }
  const nFechas = (o) => (byEv.get(o.ev) || []).length;
  const markSvg = (o) => {
    const v = o.verif.border, col = o.fam.color;
    const stroke = v === "thin" ? `stroke="#8b919c" stroke-width="1"` : `stroke="#1f2328" stroke-width="1.8"${v === "dashed" ? ' stroke-dasharray="2.6 1.8"' : ""}`;
    const body = o.perm
      ? `<circle r="7.5" fill="#fff" ${stroke}/><circle r="5" fill="none" stroke="${col}" stroke-width="3.2"/>`
      : `<rect x="-6.5" y="-6.5" width="13" height="13" rx="3.5" fill="${col}" ${stroke}/>`;
    const n = o.perm ? 0 : nFechas(o);
    return `<rect class="io-halo" x="-9" y="-9" width="18" height="18" rx="5"/>${body}`
      + (n > 1 ? `<g class="io-more" transform="translate(9,-8)"><rect x="-1" y="-6" width="${String(n - 1).length * 5 + 8}" height="11" rx="5.5"/><text x="3" y="2.6">+${n - 1}</text></g>` : "");
  };
  let active = null;
  function renderMap() {
    const k = getK();
    const cs = clusters(mapItems(), k);
    gMarks.selectAll("g.io-node").data(cs, (c) => c.members.map((m) => m.key).join(",")).join("g")
      .attr("class", (c) => `io-node${c.members.length > 1 ? " io-cluster" : ""}${c.members.length === 1 && c.members[0].sec ? " io-sec" : ""}`)
      .classed("active", (c) => c.members.some((m) => active && m.ev === active.ev))
      .attr("transform", (c) => `translate(${c.x},${c.y}) scale(${1 / k})`)
      .html((c) => (c.members.length > 1
        ? `<circle r="${9 + Math.min(6, c.members.length)}" class="io-cl"/><text dy="0.35em">${c.members.length}</text>`
        : markSvg(c.members[0])))
      .on("mousemove", (e, c) => showIoTip(e, c.members.length > 1
        ? `<b>${c.members.length} actividades</b><br>${esc(c.members.slice(0, 3).map((m) => m.p.titulo).join(" · "))}${c.members.length > 3 ? " · …" : ""}<br><i>Clic para acercar</i>`
        : tipHtml(c.members[0])))
      .on("mouseleave", hideIoTip)
      .on("click", (e, c) => {
        e.stopPropagation(); hideIoTip();
        if (c.members.length === 1) return openDetail(c.members[0], { fly: true });
        const [x0, x1] = d3.extent(c.members, (m) => m.x), [y0, y1] = d3.extent(c.members, (m) => m.y);
        // Mismo lugar (no se separan con el zoom): lista de las actividades de ese punto
        if (x1 - x0 < 0.05 && y1 - y0 < 0.05) { S.place = c.members; S.detail = null; showPane(); render(); return; }
        const pad = Math.max(3, (x1 - x0) * 0.25, (y1 - y0) * 0.25);
        zoomTo([[x0 - pad, y0 - pad], [x1 + pad, y1 + pad]], 0.8);
      });
    gMarks.selectAll("g.io-node.active").raise();
  }

  // ---------- Tooltip propio (por encima del menú) ----------
  const tip = d3.select("body").append("div").attr("class", "io-tip").attr("hidden", true);
  const tipHtml = (o) => `<b>${esc(o.p.titulo)}</b><br>${o.perm ? esc(o.p.horario_texto || "Actividad permanente") : `${esc(ioCorta(o.date))} · ${esc(horaTxt(o))}`}<br>${esc(o.p.ciudad)}${o.p.estado ? `, ${esc(o.p.estado)}` : ""}`;
  function showIoTip(e, html) {
    tip.html(html).attr("hidden", null);
    const r = tip.node().getBoundingClientRect();
    tip.style("left", `${Math.max(6, Math.min(e.clientX + 12, innerWidth - r.width - 6))}px`).style("top", `${Math.max(6, e.clientY - r.height - 10)}px`);
  }
  function hideIoTip() { tip.attr("hidden", true); }

  // ---------- Leyenda (bloque "Leyenda" de la vista y pie del menú) ----------
  legendBox.html(`<div class="io-leg">
      ${IO_FAM.map((f) => `<div class="lg-row"><i class="sw io-sw" style="background:${f.color}"></i>${esc(f.label)}</div>`).join("")}
      <div class="lg-row"><svg width="16" height="16" viewBox="-8 -8 16 16" aria-hidden="true"><rect x="-6" y="-6" width="12" height="12" rx="3.5" fill="#d9d9d6" stroke="#1f2328" stroke-width="1.8"/></svg>Organizador (redes o sitio) o medio</div>
      <div class="lg-row"><svg width="16" height="16" viewBox="-8 -8 16 16" aria-hidden="true"><rect x="-6" y="-6" width="12" height="12" rx="3.5" fill="#d9d9d6" stroke="#1f2328" stroke-width="1.8" stroke-dasharray="2.6 1.8"/></svg>Solo un medio</div>
      <div class="lg-row"><svg width="16" height="16" viewBox="-8 -8 16 16" aria-hidden="true"><rect x="-6" y="-6" width="12" height="12" rx="3.5" fill="#d9d9d6" stroke="#8b919c" stroke-width="1"/></svg>Organizador en Mobilize</div>
      <div class="lg-row"><svg width="16" height="16" viewBox="-8 -8 16 16" aria-hidden="true"><circle r="6.5" fill="#fff" stroke="#8b919c" stroke-width="1"/><circle r="4.2" fill="none" stroke="#6b7280" stroke-width="2.8"/></svg>Actividad permanente</div>
      <div class="lg-row"><svg width="16" height="16" viewBox="-8 -8 16 16" aria-hidden="true" style="opacity:.45"><rect x="-6" y="-6" width="12" height="12" rx="3.5" fill="#d7263d" stroke="#8b919c" stroke-width="1"/></svg>ICE como tema secundario</div>
      <div class="lg-row"><span class="io-more-sw">+5</span>Otras fechas de la misma actividad</div>
    </div>`);

  // ---------- Panel ----------
  const updated = meta.actualizado ? Date.parse(meta.actualizado) : NaN;
  const fechaHora = (iso) => {
    const m = String(iso || "").match(/^(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})(?::\d{2})?([+-]\d{2}:\d{2}|Z)?/);
    if (!m) return iso ? esc(iso) : "";
    const zone = { "-08:00": "PT", "-07:00": "PT", "-06:00": "CT", "-05:00": "CT" }[m[4]] || (m[4] ? `UTC${m[4]}` : "");
    const d = ioD(m[1]);
    return `${d.getUTCDate()} ${IO_MESES_C[d.getUTCMonth()]} ${d.getUTCFullYear()}, ${ioHora(+m[2] * 60 + +m[3])}${zone ? ` ${zone}` : ""}`;
  };
  const staleDays = Number.isNaN(updated) ? 0 : (now - updated) / 864e5;

  function headHtml() {
    const avisos = (meta.avisos || []).filter(Boolean);
    return `<div class="io-head">
        <div class="pp-tag io-tag">Calendario ICE Out</div>
        <p class="io-upd">Actualizado: <b>${fechaHora(meta.actualizado) || "sin fecha"}</b>${hiddenPast ? ` · ${hiddenPast} fechas ya pasadas ocultas` : ""}</p>
        ${staleDays > 2 ? `<p class="io-warn">Datos sin actualizar desde el ${esc(fechaHora(meta.actualizado))}. Pueden faltar actividades nuevas.</p>` : ""}
        ${avisos.length ? `<div class="io-warn">${avisos.map((a) => `<p>${esc(a)}</p>`).join("")}</div>` : ""}
      </div>
      <div class="cd-switch io-views" role="group" aria-label="Vista del calendario">
        ${[["mapa", "Mapa"], ["calendario", "Calendario"], ["lista", "Lista"]].map(([k, t]) => `<button type="button" data-view="${k}" class="${S.view === k ? "on" : ""}" aria-pressed="${S.view === k}">${t}</button>`).join("")}
      </div>
      <div class="io-period">
        <div class="io-modes" role="group" aria-label="Periodo">
          ${[["semana", "Semana"], ["mes", "Mes"], ["anio", "Año"]].map(([k, t]) => `<button type="button" data-mode="${k}" class="${S.mode === k ? "on" : ""}" aria-pressed="${S.mode === k}">${t}</button>`).join("")}
        </div>
        <div class="io-nav">
          <button type="button" class="io-prev" aria-label="Periodo anterior">‹</button>
          <button type="button" class="io-today">Hoy</button>
          <button type="button" class="io-next" aria-label="Periodo siguiente">›</button>
          <b class="io-range">${esc(rangeLabel())}</b>
        </div>
      </div>
      <p class="io-count" aria-live="polite"><b>${periodOccs().length}</b> actividades en este periodo${F.perm && permOccs().length ? ` · ${permOccs().length} permanentes` : ""}</p>
      ${filtersHtml()}`;
  }
  let filtersOpen = false;
  function filtersHtml() {
    const nOff = (regions.length - F.regions.size) + (tipos.length - F.tipos.size) + (verifs.length - F.verifs.size) + (F.principal ? 0 : 1) + (F.perm ? 0 : 1) + (F.q ? 1 : 0);
    const box = (name, value, checked, label, extra = "") => `<label class="chk"><input type="checkbox" data-f="${name}" value="${esc(value)}"${checked ? " checked" : ""}>${extra}${esc(label)}</label>`;
    return `<details class="io-filters"${filtersOpen ? " open" : ""}>
      <summary>Filtros${nOff ? ` <small>(${nOff} cambiado${nOff === 1 ? "" : "s"})</small>` : ""}</summary>
      <input type="search" class="io-q" placeholder="Buscar título, organizador o ciudad" aria-label="Buscar actividades por título, organizador o ciudad" value="${esc(F.qRaw)}">
      <label class="chk io-strong"><input type="checkbox" data-f="principal"${F.principal ? " checked" : ""}>Solo actividades centradas en ICE</label>
      <label class="chk io-strong"><input type="checkbox" data-f="perm"${F.perm ? " checked" : ""}>Mostrar actividades permanentes</label>
      <fieldset><legend>Región</legend>${regions.map((r) => box("region", r, F.regions.has(r), r)).join("")}</fieldset>
      <fieldset><legend>Tipo de actividad</legend>${tipos.map((t) => box("tipo", t, F.tipos.has(t), t, `<i class="sw io-sw" style="background:${ioFamOf(t).color}"></i>`)).join("")}</fieldset>
      <fieldset><legend>Verificación</legend>${verifs.map((v) => box("verif", v, F.verifs.has(v), v)).join("")}</fieldset>
      ${nOff ? '<button type="button" class="io-reset">Quitar filtros</button>' : ""}
    </details>`;
  }

  const itemHtml = (o, { date = false } = {}) => `<li><button type="button" class="io-item${o.sec ? " io-sec" : ""}" data-key="${o.key}" style="--fc:${o.fam.color}">
      <span class="io-time">${o.perm ? "Permanente" : `${date ? `${esc(ioCorta(o.date))} · ` : ""}${esc(horaTxt(o))}`}</span>
      <span class="io-t">${esc(o.p.titulo)}</span>
      <small>${esc(o.p.organizador)} · ${esc(o.p.ciudad)}${o.p.estado ? `, ${esc(o.p.estado)}` : ""}${o.sec ? " · ICE como tema secundario" : ""}</small></button></li>`;
  function permHtml() {
    const ps = permOccs();
    if (!ps.length) return "";
    return `<section class="io-perm"><h4>Actividades permanentes</h4><ul>${ps.map((o) => `<li>
      <button type="button" class="io-item io-permi" data-key="${o.key}" style="--fc:${o.fam.color}"><span class="io-t">${esc(o.p.titulo)}</span>
      <small>${esc(o.p.organizador)}</small><span class="io-time">${esc(o.p.horario_texto || "")}</span></button>
      ${/^https?:/i.test(o.p.url || "") ? `<a class="io-perm-a" href="${esc(o.p.url)}" target="_blank" rel="noopener noreferrer">Ver anuncio ↗</a>` : ""}</li>`).join("")}</ul></section>`;
  }

  function listHtml(list = periodOccs()) {
    if (!list.length) return '<p class="fu-empty">Ninguna actividad en este periodo con los filtros actuales.</p>';
    const byDay = d3.groups(list, (o) => o.date);
    const yr = ioToday().slice(0, 4);
    return byDay.map(([day, os]) => `<section class="io-day" data-day="${day}"><h4${day === ioToday() ? ' class="today"' : ""}>${esc(ioLarga(day, day.slice(0, 4) !== yr))}${day === ioToday() ? " · hoy" : ""}</h4>
      <ul class="io-list">${os.map((o) => itemHtml(o)).join("")}</ul></section>`).join("");
  }

  // ---------- Vistas del calendario ----------
  function weekHtml() {
    const [a] = range(), days = d3.range(7).map((i) => ioAdd(a, i));
    const os = periodOccs();
    if (small.matches) return `<div class="io-weeklist">${days.map((d) => {
      const ds = os.filter((o) => o.date === d);
      return `<section class="io-day" data-day="${d}"><h4${d === ioToday() ? ' class="today"' : ""}>${esc(ioLarga(d))}${d === ioToday() ? " · hoy" : ""}</h4>
        ${ds.length ? `<ul class="io-list">${ds.map((o) => itemHtml(o)).join("")}</ul>` : '<p class="io-none">Sin actividades.</p>'}</section>`;
    }).join("")}</div>`;
    const timed = os.filter((o) => o.start != null), untimed = os.filter((o) => o.start == null);
    const h0 = Math.min(9, ...timed.map((o) => Math.floor(o.start / 60))), h1 = Math.max(20, ...timed.map((o) => Math.ceil((o.end ?? o.start + 60) / 60)));
    const HPX = 34, top = (m) => ((m - h0 * 60) / 60) * HPX;
    const col = (d) => {
      // Los turnos de una misma actividad en el mismo día forman un solo bloque (de su primer inicio a su último fin)
      const byEvDay = new Map();
      for (const o of timed.filter((o) => o.date === d)) {
        const s0 = o.start, e0 = Math.max(o.start + 45, o.end ?? o.start + 60), it = byEvDay.get(o.ev);
        if (!it) byEvDay.set(o.ev, { o, s: s0, e: e0 });
        else { if (s0 < it.s) { it.s = s0; it.o = o; } it.e = Math.max(it.e, e0); }
      }
      const ds = [...byEvDay.values()].sort((x, y) => x.s - y.s);
      // Columnas para las que se solapan
      const groups = [];
      for (const it of ds) { const g = groups.find((gr) => gr.some((x) => x.s < it.e && it.s < x.e)); g ? g.push(it) : groups.push([it]); }
      // Como mucho tres columnas: si coinciden más, la tercera es un botón "+N" que abre ese día en la Lista.
      // Las columnas se reparten primero a mítines, protestas y marchas, y después a lo centrado en ICE,
      // y entre ellos a los más cortos (un bloque de todo el día no tapa a los demás), para que lo que más
      // interesa no quede escondido en "+N".
      const prio = (it) => (it.o.fam.key === "mitin" ? 0 : 2) + (it.o.sec ? 1 : 0);
      const mores = [];
      for (const g of groups) {
        const cols = [];
        for (const it of [...g].sort((x, y) => prio(x) - prio(y) || (x.e - x.s) - (y.e - y.s) || x.s - y.s)) {
          let c = 0;
          while (cols[c] && cols[c].some((q) => q.s < it.e && it.s < q.e)) c++;
          (cols[c] = cols[c] || []).push(it); it.c = c;
        }
        const n = cols.length;
        g.forEach((it) => { it.n = Math.min(n, 3); });
        if (n > 3) {
          const extra = g.filter((it) => it.c >= 2);
          extra.forEach((it) => { it.hide = true; });
          mores.push({ s: d3.min(extra, (it) => it.s), e: d3.max(extra, (it) => it.e), k: extra.length });
        }
      }
      return mores.map((m) => `<button type="button" class="io-blk io-blk-more" data-day="${d}" style="top:${top(m.s)}px;height:${Math.max(22, top(m.e) - top(m.s) - 2)}px;left:calc(66.67% + 2px);width:calc(33.33% - 4px)" aria-label="${m.k} actividades más el ${esc(ioLarga(d))}: ver en la lista">+${m.k}<br>más</button>`).join("")
        + ds.filter((it) => !it.hide).map(({ o, s, e, c, n }) => `<button type="button" class="io-blk${o.sec ? " io-sec" : ""} ${o.verif.cls}" data-key="${o.key}" style="--fc:${o.fam.color};top:${top(s)}px;height:${Math.max(22, top(e) - top(s) - 2)}px;left:calc(${(c / n) * 100}% + 2px);width:calc(${100 / n}% - 4px)">
        <span class="io-bt">${esc(ioHora(o.start))}${o.end != null ? `–${esc(ioHora(o.end))}` : ""} ${esc(tz(o))}</span><span class="io-bn">${esc(o.p.titulo)}</span></button>`).join("");
    };
    return `<div class="io-week" style="--h:${(h1 - h0) * HPX}px">
      <div class="io-wk-head"><span></span>${days.map((d) => { const dd = ioD(d); return `<span class="${d === ioToday() ? "today" : ""}">${IO_DIAS_C[dd.getUTCDay()]} <b>${dd.getUTCDate()}</b></span>`; }).join("")}</div>
      <div class="io-wk-tbc"><span class="io-wk-lbl">Hora por confirmar</span>${days.map((d) => `<div>${untimed.filter((o) => o.date === d).map((o) => `<button type="button" class="io-chip${o.sec ? " io-sec" : ""} ${o.verif.cls}" data-key="${o.key}" style="--fc:${o.fam.color}">${esc(o.p.titulo)}</button>`).join("")}</div>`).join("")}</div>
      <div class="io-wk-body">
        <div class="io-hours">${d3.range(h0, h1).map((h) => `<span style="top:${top(h * 60)}px">${h % 12 || 12} ${h < 12 ? "a. m." : "p. m."}</span>`).join("")}</div>
        ${days.map((d) => `<div class="io-wk-col${d === ioToday() ? " today" : ""}" data-day="${d}">${col(d)}</div>`).join("")}
      </div></div>`;
  }
  function monthHtml() {
    const [a, b] = range(), start = ioMonday(a), os = periodOccs();
    const end = ioAdd(ioMonday(b), 6), cells = [];
    for (let d = start; d <= end; d = ioAdd(d, 1)) cells.push(d);
    const mon = a.slice(0, 7);
    return `<div class="io-month">
      <div class="io-mo-head">${["lun", "mar", "mié", "jue", "vie", "sáb", "dom"].map((d) => `<span>${d}</span>`).join("")}</div>
      <div class="io-mo-grid">${cells.map((d) => {
        const ds = os.filter((o) => o.date === d), out = d.slice(0, 7) !== mon;
        return `<div class="io-mo-day${out ? " out" : ""}${d === ioToday() ? " today" : ""}"><span class="io-mo-n">${ioD(d).getUTCDate()}</span>
          ${out ? "" : ds.slice(0, 3).map((o) => `<button type="button" class="io-chip${o.sec ? " io-sec" : ""} ${o.verif.cls}" data-key="${o.key}" style="--fc:${o.fam.color}">${o.start != null ? `<b>${esc(ioHora(o.start).replace(":00", "").replace(" a. m.", "a").replace(" p. m.", "p"))}</b> ` : ""}${esc(o.p.titulo)}</button>`).join("")}
          ${!out && ds.length > 3 ? `<button type="button" class="io-more-btn" data-day="${d}">+${ds.length - 3} más</button>` : ""}</div>`;
      }).join("")}</div></div>`;
  }
  const HEAT = ["#fdd0a2", "#fd8d3c", "#d94801", "#7f2704"];
  const heat = (n) => (n <= 0 ? "" : HEAT[n === 1 ? 0 : n <= 3 ? 1 : n <= 6 ? 2 : 3]);
  function yearHtml() {
    const y = +S.anchor.slice(0, 4), os = periodOccs(), cnt = d3.rollup(os, (v) => v.length, (o) => o.date);
    return `<div class="io-year">${d3.range(12).map((m) => {
      const first = ioIso(new Date(Date.UTC(y, m, 1, 12))), last = ioIso(new Date(Date.UTC(y, m + 1, 0, 12)));
      const pad = (ioD(first).getUTCDay() + 6) % 7, days = [];
      for (let d = first; d <= last; d = ioAdd(d, 1)) days.push(d);
      const total = d3.sum(days, (d) => cnt.get(d) || 0);
      return `<div class="io-ym"><h5>${IO_MESES[m]} <small>${total ? `${total}` : ""}</small></h5><div class="io-ym-grid">
        ${["l", "m", "x", "j", "v", "s", "d"].map((d) => `<span class="io-ym-h">${d}</span>`).join("")}
        ${"<span></span>".repeat(pad)}${days.map((d) => { const n = cnt.get(d) || 0; return `<button type="button" class="io-yd${d === ioToday() ? " today" : ""}" data-day="${d}" style="${n ? `background:${heat(n)};${n > 3 ? "color:#fff;" : ""}` : ""}" aria-label="${esc(ioLarga(d, true))}: ${n} actividades" title="${esc(ioCorta(d))}: ${n} actividades">${ioD(d).getUTCDate()}</button>`; }).join("")}
      </div></div>`;
    }).join("")}</div>
    <div class="io-heat-leg"><span>Actividades por día:</span>${["1", "2–3", "4–6", "7 o más"].map((t, i) => `<span><i style="background:${HEAT[i]}"></i>${t}</span>`).join("")}</div>`;
  }

  // ---------- Detalle ----------
  const fechaSola = (s) => { if (!/^\d{4}-\d{2}-\d{2}$/.test(s || "")) return s || ""; const d = ioD(s); return `${d.getUTCDate()} de ${IO_MESES[d.getUTCMonth()]} de ${d.getUTCFullYear()}`; };
  function detailHtml(o) {
    const p = o.p, more = (byEv.get(o.ev) || []).filter((x) => !x.perm);
    const fuentes = (p.fuentes || []).filter((f) => f && (f.url || f.nombre));
    const enf = (meta.valores_enfoque || {})[p.enfoque_ice] || "";
    const when = o.perm ? "Actividad permanente" : `${ioLarga(o.date, o.date.slice(0, 4) !== ioToday().slice(0, 4))}, ${o.start == null ? "hora por confirmar" : `${ioHora(o.start)}${o.end != null ? ` a ${ioHora(o.end)}` : ""} ${tz(o)}`}`;
    return `<button type="button" class="io-back">← Volver ${S.place ? "a las actividades de este lugar" : { mapa: "a la vista Mapa", calendario: "al calendario", lista: "a la lista" }[S.view]}</button>
      <article class="io-detail" style="--fc:${o.fam.color}">
        <div class="io-d-tipo"><i class="sw io-sw" style="background:${o.fam.color}"></i>${esc(p.tipo)}</div>
        <h3>${esc(p.titulo)}</h3>
        <p class="io-d-org">${esc(p.organizador)}</p>
        <p class="io-d-when"><b>${esc(when)}</b>${p.horario_texto ? `<br><span>${esc(p.horario_texto)}</span>` : ""}</p>
        <p class="io-d-where">${[p.lugar, p.direccion].filter(Boolean).map(esc).join("<br>")}${p.ciudad ? `<br>${esc(p.ciudad)}${p.estado ? `, ${esc(p.estado)}` : ""}` : ""}${p.region ? ` · <span class="io-d-reg">${esc(p.region)}</span>` : ""}</p>
        ${p.precision_geo ? `<p class="io-small">Ubicación: ${esc(p.precision_geo)}</p>` : ""}
        <div class="io-badges">
          <span class="io-badge ${o.verif.cls}">${esc(p.verificacion || "Sin verificación")}</span>
          ${p.enfoque_ice ? `<span class="io-badge io-enf${o.sec ? " sec" : ""}" title="${esc(enf)}" tabindex="0">Enfoque en ICE: ${esc(p.enfoque_ice)}${enf ? " ⓘ" : ""}</span>` : ""}
        </div>
        ${!o.perm && more.length > 1 ? `<div class="io-rep"><b>Se repite: ${more.length} fechas próximas</b><ul>${more.map((x) => `<li><button type="button" class="io-date${x === o ? " on" : ""}" data-key="${x.key}">${esc(ioCorta(x.date))}${x.start != null ? `, ${esc(ioHora(x.start))} ${esc(tz(x))}` : ", hora por confirmar"}</button></li>`).join("")}</ul></div>` : ""}
        ${p.nota ? `<p class="io-small io-nota">${esc(p.nota)}</p>` : ""}
        ${fuentes.length ? `<h4>Fuentes</h4><ul class="cd-fuentes">${fuentes.map((f) => `<li>${link(f.url, f.nombre || f.url)}</li>`).join("")}</ul>` : ""}
        ${/^https?:/i.test(p.url || "") ? `<a class="io-orig" href="${esc(p.url)}" target="_blank" rel="noopener noreferrer">Ver anuncio original ↗</a>` : ""}
        <p class="io-foot">Consultado el ${esc(fechaSola(p.fecha_consulta || meta.fecha_consulta))}. Las actividades pueden cancelarse o cambiar: confirme en el anuncio original.</p>
      </article>`;
  }

  // ---------- Dibujo del panel ----------
  let wide = false;
  function setWide(v) {
    if (v === wide) return;
    wide = v;
    document.body.classList.toggle("io-wide", v);
    if (!small.matches) requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
  }
  function render() {
    renderMap();
    if (Side.current !== "calendario") return;
    const q = panel.select(".io-q").node();
    const hadFocus = q && document.activeElement === q, caret = q ? q.selectionStart : 0;
    let body;
    const calHtml = () => `<div class="io-cal">${S.mode === "semana" ? weekHtml() : S.mode === "mes" ? monthHtml() : yearHtml()}</div>`;
    const wideCal = S.view === "calendario" && !S.place && !small.matches;
    if (S.detail && wideCal) body = `<div class="io-split">${calHtml()}<aside class="io-side">${detailHtml(S.detail)}</aside></div>`;
    else if (S.detail) body = detailHtml(S.detail);
    else if (S.place) body = `<button type="button" class="io-back">← Volver</button><h4 class="io-place-h">${S.place.length} actividades en ${esc(S.place[0].p.lugar || S.place[0].p.ciudad)}</h4><ul class="io-list">${S.place.map((o) => itemHtml(o, { date: true })).join("")}</ul>`;
    else if (S.view === "lista") body = `${listHtml()}${permHtml()}`;
    else if (S.view === "calendario") body = `${calHtml()}${permHtml()}`;
    else body = `<div class="io-mapview"><p class="io-hint">El mapa muestra las actividades del periodo elegido: un marcador por actividad, en su próxima fecha. Los números agrupan actividades cercanas; haz clic para acercar.</p>
      <h4>Próximas en el mapa</h4><ul class="io-list">${[...new Map(periodOccs().map((o) => [o.ev, o])).values()].sort((a, b) => d3.ascending(a.date, b.date) || d3.ascending(a.start ?? -1, b.start ?? -1)).map((o) => itemHtml(o, { date: true })).join("") || '<li class="fu-empty">Ninguna actividad en este periodo con los filtros actuales.</li>'}</ul>${permHtml()}</div>`;
    panel.html(`${headHtml()}<div class="io-body">${body}</div>`);
    setWide(wideCal);
    if (hadFocus) { const n = panel.select(".io-q").node(); n.focus(); n.setSelectionRange(caret, caret); }
    bind();
  }
  function bind() {
    panel.selectAll(".io-views button").on("click", function () { S.view = this.dataset.view; S.detail = null; S.place = null; render(); });
    panel.selectAll(".io-modes button").on("click", function () { S.mode = this.dataset.mode; S.detail = null; render(); });
    panel.select(".io-prev").on("click", () => { shift(-1); S.detail = null; render(); });
    panel.select(".io-next").on("click", () => { shift(1); S.detail = null; render(); });
    panel.select(".io-today").on("click", () => { S.anchor = ioToday(); S.detail = null; render(); });
    panel.select(".io-filters").on("toggle", function () { filtersOpen = this.open; });
    panel.select(".io-q").on("input", function () { F.qRaw = this.value; F.q = norm(this.value.trim()); render(); });
    panel.selectAll(".io-filters input[type=checkbox]").on("change", function () {
      const f = this.dataset.f, set = { region: F.regions, tipo: F.tipos, verif: F.verifs }[f];
      if (set) this.checked ? set.add(this.value) : set.delete(this.value);
      else F[f] = this.checked;
      render();
    });
    panel.select(".io-reset").on("click", () => {
      Object.assign(F, { regions: new Set(regions), tipos: new Set(tipos), verifs: new Set(verifs), principal: true, perm: true, q: "", qRaw: "" }); render();
    });
    panel.selectAll("[data-key]").filter(function () { return !this.closest(".io-views"); })
      .on("mousemove", function (e) { const o = occs.find((x) => x.key === this.dataset.key); if (o && this.matches(".io-blk, .io-chip")) showIoTip(e, tipHtml(o)); })
      .on("mouseleave", hideIoTip)
      .on("click", function () { hideIoTip(); const o = occs.find((x) => x.key === this.dataset.key); if (o) openDetail(o, { fly: true }); });
    panel.selectAll(".io-more-btn, .io-blk-more").on("click", function () { S.view = "lista"; S.detail = null; const day = this.dataset.day; render(); scrollToDay(day); });
    panel.selectAll(".io-yd").on("click", function () { S.mode = "semana"; S.anchor = this.dataset.day; S.view = "calendario"; render(); });
    panel.select(".io-back").on("click", () => { if (S.detail && S.place) S.detail = null; else { S.detail = null; S.place = null; } render(); });
  }
  function scrollToDay(day) {
    const el = panel.select(`.io-day[data-day="${day}"]`).node();
    if (!el) return;
    el.scrollIntoView({ block: "start" });
    el.classList.add("flash"); setTimeout(() => el.classList.remove("flash"), 1800);
  }
  function showPane() { if (Side.current !== "calendario") Side.show("calendario"); }
  function openDetail(o, { fly = false } = {}) {
    if (!F.on) setOn(true);
    active = o; S.detail = o;
    showPane(); render();
    if (!document.body.classList.contains("io-wide")) panel.node().scrollTop = 0;
    if (fly && o.x != null) zoomTo([[o.x - 20, o.y - 13], [o.x + 20, o.y + 13]]);
  }

  // ---------- Encendido ----------
  function setOn(v) {
    F.on = v;
    // Evento nativo que burbujea: el menú lo oye y actualiza el interruptor, la leyenda del pie y la URL
    if (onBox.property("checked") !== v) { onBox.property("checked", v); onBox.node().dispatchEvent(new Event("change", { bubbles: true })); }
    renderMap();
  }
  onBox.on("change.io", function () { F.on = this.checked; renderMap(); });
  let opened = false;
  Side.onChange((pane) => {
    if (pane === "calendario") {
      if (!opened) { opened = true; if (!F.on) setOn(true); } // la primera vez se enciende la capa
      render();
    } else { setWide(false); hideIoTip(); }
  });
  // Al volver al índice del menú, el menú recupera su ancho
  const mv = document.getElementById("menu-view");
  new MutationObserver(() => { if (mv.hidden) setWide(false); else if (Side.current === "calendario") render(); })
    .observe(mv, { attributes: true, attributeFilter: ["hidden"] });
  small.addEventListener("change", () => { if (Side.current === "calendario") render(); });

  // Enlace propio: #MOB-1085556 (evento_id) o el id de una fecha abre su próxima fecha en su semana y centra el mapa
  function openById(id) {
    const o = occs.filter((x) => x.ev === id || x.id === id).sort((a, b) => String(a.date).localeCompare(String(b.date)))[0];
    if (!o) return false;
    if (o.date) { S.mode = "semana"; S.anchor = o.date; }
    S.place = null;
    openDetail(o, { fly: true });
    return true;
  }

  renderMap();
  return {
    onZoom: renderMap,
    openById,
    nEvents: new Set(occs.map((o) => o.ev)).size,
    nOccs: occs.filter((o) => !o.perm).length,
    meta,
  };
}
