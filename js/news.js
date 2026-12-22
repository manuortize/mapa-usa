// Capa y sección "News" (data/News_ICE.json): noticias sobre ICE de 13 medios en cinco subcapas
// (California, Texas, Minnesota, Chicago y General). Todo (conteos, títulos, fechas) se lee del archivo.
// - Portada (#np): el clic en "News" del menú abre una portada de periódico a pantalla completa con su URL
//   (#news, #news/california…): arriba la historia especial (destacado con prioridad "portada", D-5, con su infografía), D-1 como nota principal, los demás destacados (D-2, D-4…) en la columna derecha, "Lo último", bloques por región, "Nacionales",
//   columna de demandas (D-3) y "Sobre los medios"; cada región es una sección con filtros. "← Volver al mapa",
//   Esc y el botón atrás la cierran; "Ver en el mapa" la cierra, centra el marcador y abre su ficha en el panel.
// - Menú: entrada "News" con su interruptor y, debajo, un interruptor por subcapa (#nw-subs-menu; copia en la
//   leyenda de la capa). "General" muestra todas (también las nacionales sin ubicación); mientras está encendido,
//   los otros quedan marcados y deshabilitados, y al apagarlo vuelven a su estado anterior.
// - Mapa: un círculo por noticia con lat/lon, del color de su medio (NW_COLORS); las demandas llevan un borde
//   grueso oscuro. Clusters a menos de 16 px: muestran el número y el clic abre su lista en el panel.
// - Panel (pane "news", #nw-panel): cabecera, aviso amarillo, selector Mapa · Lista, destacados (D-1…D-3),
//   filtros (medio, tema, solo demandas, fechas, búsqueda), tarjetas agrupadas por región y "Sobre los medios".
//   La vista Lista ensancha el menú (body.nw-wide) y muestra una tabla ordenable.
// El texto del archivo se muestra tal cual (siempre con esc()); no se suman cifras de noticias distintas.
// Usa esc() (js/ice.js), FK.norm() y FK.safeUrl() (js/fuentes-comun.js), Side (js/layout.js),
// showTip()/hideTip() y W/H (js/map.js).

// Un color por medio, en el orden de `medios_solicitados`
const NW_COLORS = {
  "New York Times": "#4b5563", "Washington Post": "#2563eb", "El País": "#06b6d4", "Telemundo": "#7c3aed",
  "The Guardian": "#16a34a", "The Economist": "#dc2626", "San Francisco Chronicle": "#92400e", "Politico": "#db2777",
  "American Community Media": "#ca8a04", "Peninsula 360 Press": "#84cc16", "AP": "#1e3a8a", "Reuters": "#f97316", "AFP": "#0f766e",
};

function initNews({ data, projection, gNw, zoomTo, getK, nationalBounds }) {
  const panel = d3.select("#nw-panel"), legend = d3.select("#legend-nw");

  // ---------- Datos ----------
  const subcapas = data.subcapas || [];
  const regiones = subcapas.filter((s) => s.id !== "General").map((s) => s.id);
  const medios = [...new Set([...(data.medios_solicitados || []), ...(data.noticias || []).map((n) => n.medio)])];
  const colorOf = (m) => NW_COLORS[m] || "#52525b";
  const news = (data.noticias || []).map((n) => {
    const geo = n.lat != null && n.lon != null;
    const xy = geo ? projection([+n.lon, +n.lat]) : null;
    return { n, id: n.id, color: colorOf(n.medio), geo: !!xy, x: xy ? xy[0] : 0, y: xy ? xy[1] : 0 };
  });
  const byId = new Map(news.map((d) => [d.id, d]));
  const byDateDesc = (a, b) => String(b.n.fecha).localeCompare(String(a.n.fecha)) || a.id.localeCompare(b.id);
  const temas = d3.rollups(news.flatMap((d) => d.n.temas || []), (v) => v.length, (t) => t)
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "es"));
  const fechas = news.map((d) => d.n.fecha).filter(Boolean).sort();
  const conteoRegion = data.conteo_por_region || {};
  const subCount = (id) => (id === "General" ? news.length : conteoRegion[id]);

  // ---------- Piezas comunes ----------
  const MES = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const fecha = (iso) => { const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || ""); return m ? `${+m[3]} ${MES[+m[2] - 1]} ${m[1]}` : String(iso || ""); };
  const ext = (url, text, cls = "") => (FK.safeUrl(url) ? `<a${cls ? ` class="${cls}"` : ""} href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text)}</a>` : esc(text));
  const hostOf = (u) => { try { return new URL(u).hostname.replace(/^www\./, ""); } catch { return u; } };
  // Texto con URL: la URL se convierte en enlace (sin la puntuación final) y el resto se muestra igual
  const linkText = (t) => String(t || "").split(/(https?:\/\/[^\s<>"]+)/g).map((part, i) => {
    if (!(i % 2)) return esc(part);
    const m = part.match(/^(.*?)([.,;:)\]]*)$/);
    return `<a href="${esc(m[1])}" target="_blank" rel="noopener noreferrer">${esc(m[1])}</a>${esc(m[2])}`;
  }).join("");
  const dot = (m) => `<i class="nw-dot" style="--mc:${colorOf(m)}" aria-hidden="true"></i>`;
  const symSvg = (m, dem = false, size = 16) => `<svg width="${size}" height="${size}" viewBox="-8 -8 16 16" aria-hidden="true" class="nw-sym">
    ${dem ? '<circle class="nw-dem" r="7.3"/>' : ""}<circle class="nw-pt" r="${dem ? 4.6 : 5.2}" style="fill:${colorOf(m)}"/></svg>`;

  // ---------- Estado ----------
  const S = { on: false, subs: Object.fromEntries(regiones.map((r) => [r, true])), general: false,
    view: "mapa", detail: null, group: null, sort: { col: "fecha", dir: -1 } };
  const F = { medios: new Set(medios), tema: "", demandas: false, desde: "", hasta: "", q: "", qRaw: "" };
  let active = null;
  // Las noticias con ubicación fuera de las cuatro regiones (región "General") se ven siempre que la capa esté encendida
  const regionOn = (d) => (S.general ? true : d.geo && (S.subs[d.n.region] ?? true));
  const filterOk = (d) => F.medios.has(d.n.medio)
    && (!F.tema || (d.n.temas || []).includes(F.tema))
    && (!F.demandas || d.n.es_demanda === true)
    && (!F.desde || d.n.fecha >= F.desde) && (!F.hasta || d.n.fecha <= F.hasta)
    && (!F.q || [d.n.titulo_es, d.n.titulo_original, d.n.resumen_es, d.n.autor].some((v) => FK.norm(v).includes(F.q)));
  const shown = () => news.filter((d) => regionOn(d) && filterOk(d));
  const onMap = () => (S.on ? shown().filter((d) => d.geo) : []);

  // ---------- Interruptores de subcapa (menú y leyenda) ----------
  function subsHtml() {
    return `<ul class="nw-subs" role="group" aria-label="Subcapas de News">${subcapas.map((s) => {
      const isGen = s.id === "General";
      const checked = isGen ? S.general : (S.general || S.subs[s.id]);
      const help = isGen ? `${s.descripcion}: ${news.length} en total, ${news.filter((d) => !d.geo).length} nacionales sin ubicación` : s.descripcion;
      return `<li><label class="nw-sub${!isGen && S.general ? " is-locked" : ""}" title="${esc(help)}">
        <input type="checkbox" class="switch nw-sub-on" data-sub="${esc(s.id)}"${checked ? " checked" : ""}${!isGen && S.general ? " disabled" : ""}
          aria-label="Subcapa ${esc(s.nombre)}: ${esc(subCount(s.id))} noticias">
        <span class="nw-sub-n">${esc(s.nombre)}</span><span class="mx-n">${esc(subCount(s.id))}</span></label></li>`;
    }).join("")}</ul>`;
  }
  function renderSubs() { d3.selectAll(".nw-subs-slot").html(subsHtml()); }
  document.addEventListener("change", (e) => {
    const box = e.target.closest && e.target.closest(".nw-sub-on");
    if (!box) return;
    const id = box.dataset.sub;
    if (id === "General") S.general = box.checked; else S.subs[id] = box.checked;
    if (box.checked && !S.on) setOn(true); // encender una subcapa enciende la capa
    renderSubs();
    update();
  });

  // ---------- Leyenda y filtros de la capa (el menú la muestra en "Leyenda y filtros") ----------
  const nMedio = (m) => (data.conteo_por_medio || {})[m] ?? news.filter((d) => d.n.medio === m).length;
  legend.html(`
    <label class="layer-h"><input type="checkbox" id="nw-on" class="switch"><b class="ic ic-nw">${news.length}</b>
      <span>News<small>${news.length} noticias de ${medios.length} medios</small></span></label>
    <div class="layer-b nw-legend-body">
      <div class="nw-subs-slot"></div>
      <details class="nw-legend" open><summary>Medios <span class="fu-n">${medios.length}</span></summary>
        <div class="nw-syms">${medios.map((m) => `<div class="lg-row">${symSvg(m)}${esc(m)} <small>(${esc(nMedio(m))})</small></div>`).join("")}
          <div class="lg-row">${symSvg("", true)}Demanda (borde grueso oscuro)</div>
          <div class="lg-row"><svg width="18" height="18" viewBox="-9 -9 18 18" aria-hidden="true"><circle r="8" class="nw-cl-bg"/><text class="nw-cl-n" dy="0.35em">5</text></svg>Varias noticias en el mismo lugar</div>
        </div>
      </details>
      <p class="cd-counter"><b id="nw-count"></b><small>Las noticias nacionales sin ubicación solo aparecen en la lista, con «General» encendido.</small></p>
    </div>`);
  legend.select("#nw-on").on("change", function () { setOn(this.checked, { notify: false }); });

  // notify: avisa al menú (interruptor, leyenda del pie y URL) cuando la capa se enciende desde el código
  function setOn(v, { notify = true } = {}) {
    S.on = v;
    const box = legend.select("#nw-on").property("checked", v).node();
    if (!v) active = null;
    update();
    if (notify && box) box.dispatchEvent(new Event("change", { bubbles: true }));
  }

  // ---------- Marcadores y clusters (tamaño constante en pantalla) ----------
  const svgScale = () => { const r = gNw.node().ownerSVGElement.getBoundingClientRect(); return Math.min(r.width / W, r.height / H) || 1; };
  const CLUSTER_PX = 16;
  let kPx = 1;
  // Mismo punto (o casi): no se separan ni con el zoom máximo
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
  const pie = d3.pie().sort(null).value((d) => d[1]);
  function clusterSvg(members) {
    const r = Math.min(15, 9 + Math.sqrt(members.length) * 1.2);
    const arc = d3.arc().innerRadius(r - 3.4).outerRadius(r);
    const counts = medios.map((m) => [m, members.filter((d) => d.n.medio === m).length]).filter((x) => x[1]);
    return `<circle class="nw-cl-bg" r="${r}"/>${pie(counts).map((a) => `<path d="${arc(a)}" style="fill:${colorOf(a.data[0])}"/>`).join("")}
      <text class="nw-cl-n" dy="0.35em">${members.length}</text>`;
  }
  const singleSvg = (d) => `${d.n.es_demanda ? '<circle class="nw-dem" r="7.6"/>' : ""}<circle class="nw-pt" r="${d.n.es_demanda ? 4.8 : 5.4}" style="fill:${d.color}"/>`;
  const tipOf = (d) => `<b>${esc(d.n.titulo_es)}</b><br>${esc(d.n.medio)} · ${esc(fecha(d.n.fecha))}`;
  const placeOf = (ms) => { const ls = [...new Set(ms.map((m) => m.n.lugar).filter(Boolean))]; return ls.length === 1 ? ls[0] : ""; };

  function renderMarks() {
    const k = getK();
    kPx = k * svgScale();
    const vis = onMap();
    gNw.attr("display", S.on ? null : "none");
    gNw.selectAll("g.nw-node").data(clusterize(vis), (d) => d.key).join((enter) => {
      const g = enter.append("g").attr("class", "nw-node");
      g.filter((d) => d.members).classed("is-cluster", true).html((d) => clusterSvg(d.members));
      g.filter((d) => d.single).html((d) => singleSvg(d.single));
      return g;
    })
      .classed("active", (d) => d.single && d.single === active)
      .attr("transform", (d) => `translate(${d.x},${d.y}) scale(${(d.single && d.single === active ? 1.5 : 1.1) / kPx})`)
      .on("click", (e, d) => { e.stopPropagation(); hideTip(); d.single ? openNews(d.single.id) : openCluster(d); })
      .on("mousemove", (e, d) => showTip(e, d.single ? tipOf(d.single)
        : `<b>${d.members.length} noticias</b>${placeOf(d.members) ? ` · ${esc(placeOf(d.members))}` : ""}<br>${[...d.members].sort(byDateDesc).slice(0, 6).map((m) => `${esc(m.n.titulo_es)} <small>(${esc(m.n.medio)}, ${esc(fecha(m.n.fecha))})</small>`).join("<br>")}${d.members.length > 6 ? `<br>… y ${d.members.length - 6} más` : ""}<br><i>Clic para ver la lista</i>`))
      .on("mouseleave", hideTip);
    gNw.selectAll("g.nw-node.active").raise();
    legend.select("#nw-count").text(S.on ? `Noticias en el mapa: ${vis.length}` : "Capa apagada");
  }
  function boundsOf(list) {
    const g = list.filter((d) => d.geo);
    if (!g.length) return null;
    const [x0, x1] = d3.extent(g, (d) => d.x), [y0, y1] = d3.extent(g, (d) => d.y);
    const pad = Math.max(20, (x1 - x0) * 0.15, (y1 - y0) * 0.15);
    return [[x0 - pad, y0 - pad * 0.65], [x1 + pad, y1 + pad * 0.65]];
  }
  function centerOn(list) {
    const b = boundsOf(list);
    if (!b) return;
    if (!S.on) setOn(true);
    zoomTo(b, 0.85);
  }
  function openCluster(c) {
    showGroup(c.members, placeOf(c.members));
    if (!inseparable(c.members)) centerOn(c.members);
  }

  // ---------- Panel ----------
  const switchHtml = () => `<div class="cd-switch nw-switch" role="group" aria-label="Vista">
      ${[["mapa", "Mapa"], ["lista", "Lista"]].map(([k, l]) => `<button type="button" data-v="${k}" class="${S.view === k ? "on" : ""}" aria-pressed="${S.view === k}">${l}</button>`).join("")}</div>`;
  const headHtml = () => `<div class="pp-tag nw-tag">News</div>
    <h3>${esc(data.titulo || "News")}</h3>
    ${data.subtitulo ? `<p class="tr-sub">${esc(data.subtitulo)}</p>` : ""}
    <p class="tr-nota">${esc(data.nota || "")}${data.fecha ? ` <span class="tr-fecha">${esc(fecha(data.fecha))}</span>` : ""}</p>
    ${data.aviso_verificacion ? `<div class="tr-aviso nw-aviso" role="note">${esc(data.aviso_verificacion)}</div>` : ""}`;

  // Destacados
  const fpById = new Map((data.fuentes_primarias || []).map((f) => [f.id, f]));
  const miniList = (ids) => `<ul class="nw-mini">${ids.map((id) => byId.get(id)).filter(Boolean).map((d) => `<li>
      <button type="button" class="nw-open" data-id="${esc(d.id)}">${esc(d.n.titulo_es)}</button>
      <small>${dot(d.n.medio)}${esc(d.n.medio)} · ${esc(fecha(d.n.fecha))}</small></li>`).join("")}</ul>`;
  const destMembers = (dd) => (dd.filtro_tema ? news.filter((d) => (d.n.temas || []).includes(dd.filtro_tema)) : (dd.noticias || []).map((id) => byId.get(id)).filter(Boolean));
  function destacadosHtml() {
    return `<div class="nw-dests">${(data.destacados || []).map((dd) => {
      const fp = fpById.get(dd.fuente_primaria);
      return `<details class="nw-dest" data-id="${esc(dd.id)}" open>
        <summary><span class="nw-dest-id">${esc(dd.id)}</span>${esc(dd.titulo)}</summary>
        <div class="nw-dest-b">
          <p>${esc(dd.texto || dd.resumen || "")}</p>
          ${fp && FK.safeUrl(fp.url) ? `<p class="nw-fp">${ext(fp.url, dd.infografia ? "Leer el informe original (PDF)" : "Comunicado oficial de la fiscalía", "nw-fp-a")} <small>${esc(fp.id)} · ${esc(fecha(fp.fecha))}</small></p>` : ""}
          ${(dd.noticias || []).length ? miniList(dd.noticias) : ""}
          ${dd.nota_verificacion ? `<div class="nw-amber" role="note"><p>${esc(dd.nota_verificacion)}</p>
            ${(dd.fuentes_verificacion || []).length ? `<p class="nw-amber-f">${dd.fuentes_verificacion.map((u) => ext(u, hostOf(u))).join(" · ")}</p>` : ""}</div>` : ""}
          ${dd.filtro_tema ? `<button type="button" class="nw-tema-go" data-tema="${esc(dd.filtro_tema)}">Ver todas las demandas</button>` : ""}
        </div></details>`;
    }).join("")}</div>`;
  }

  // Filtros
  function filtersHtml() {
    return `<details class="nw-filt" open><summary>Filtros</summary>
      <input type="search" class="tr-q nw-q" placeholder="Buscar en títulos, resúmenes y autores" aria-label="Buscar noticias en títulos, resúmenes y autores" value="${esc(F.qRaw)}">
      <div class="tr-cats nw-temas" role="group" aria-label="Tema">
        ${[["", "Todos", news.length], ...temas.map(([t, n]) => [t, t, n])].map(([v, l, n]) => `<button type="button" data-tema="${esc(v)}" class="${F.tema === v ? "on" : ""}${v === "Demanda" ? " nw-t-dem" : ""}" aria-pressed="${F.tema === v}">${esc(l)} <small>${n}</small></button>`).join("")}
      </div>
      <label class="chk nw-dem-chk"><input type="checkbox" class="nw-f-dem"${F.demandas ? " checked" : ""}> Solo demandas</label>
      <div class="nw-dates"><label>Desde <input type="date" class="nw-f-desde" min="${fechas[0]}" max="${fechas[fechas.length - 1]}" value="${esc(F.desde)}"></label>
        <label>Hasta <input type="date" class="nw-f-hasta" min="${fechas[0]}" max="${fechas[fechas.length - 1]}" value="${esc(F.hasta)}"></label></div>
      <fieldset class="nw-medios"><legend>Medio <button type="button" class="nw-m-all">Todos</button> <button type="button" class="nw-m-none">Ninguno</button></legend>
        ${medios.map((m) => `<label class="chk"><input type="checkbox" class="nw-f-medio" value="${esc(m)}"${F.medios.has(m) ? " checked" : ""}>${dot(m)}${esc(m)} <small>(${esc(nMedio(m))})</small></label>`).join("")}
      </fieldset>
      <button type="button" class="nw-reset">Quitar filtros</button>
    </details>
    <p class="tr-count nw-count" aria-live="polite"></p>`;
  }

  // Tarjeta
  function cardHtml(d, { solo = false } = {}) {
    const n = d.n;
    const sameTitle = String(n.titulo_original || "").trim() === String(n.titulo_es || "").trim();
    const meta = [`<span class="nw-medio" style="--mc:${d.color}">${dot(n.medio)}<b>${esc(n.medio)}</b></span>`, esc(fecha(n.fecha)),
      n.autor ? esc(n.autor) : "", n.lugar ? esc(n.lugar) : ""].filter(Boolean);
    return `<article class="nw-card${solo ? " nw-solo" : ""}" id="nw-card-${esc(d.id)}" data-id="${esc(d.id)}" style="--mc:${d.color}">
      <h4 class="nw-ti">${esc(n.titulo_es)}${n.aviso_titulo ? ` <span class="nw-warn" tabindex="0" role="img" title="${esc(n.aviso_titulo)}" aria-label="Aviso: ${esc(n.aviso_titulo)}">⚠</span>` : ""}</h4>
      ${n.titulo_original && !sameTitle ? `<p class="nw-ti-o"><i>${esc(n.titulo_original)}</i></p>` : ""}
      <div class="nw-meta">${meta.join('<span class="dh-sep">·</span>')}</div>
      <div class="nw-tags">${(n.temas || []).map((t) => `<button type="button" class="nw-chip${t === "Demanda" ? " nw-chip-dem" : ""}" data-tema="${esc(t)}" title="Filtrar por «${esc(t)}»">${esc(t)}</button>`).join("")}
        ${n.verificacion === "Bloqueada" ? `<span class="nw-blocked" tabindex="0" title="${esc(n.nota_verificacion || "")}" aria-label="No abierta: ${esc(n.nota_verificacion || "")}">No abierta</span>` : ""}</div>
      <p class="nw-res">${esc(n.resumen_es || "")}</p>
      <div class="nw-foot">${FK.safeUrl(n.url) ? `<a class="nw-read" href="${esc(n.url)}" target="_blank" rel="noopener noreferrer">Leer en ${esc(n.medio)}</a>` : ""}
        ${d.geo ? '<button type="button" class="nw-onmap">Ver en el mapa</button>' : '<span class="nw-nat">Nacional, sin ubicación</span>'}
        ${n.fecha_consulta ? `<span class="fu-info nw-info" tabindex="0" role="img" title="Consultado: ${esc(fecha(n.fecha_consulta))}" aria-label="Consultado: ${esc(fecha(n.fecha_consulta))}">i</span>` : ""}</div>
      ${n.nota ? `<p class="nw-nota">${linkText(n.nota)}</p>` : ""}
    </article>`;
  }

  // Lista agrupada por región (orden de `subcapas`); dentro, de la más reciente a la más antigua
  function cardsHtml(list) {
    if (!list.length) return '<p class="fu-empty">Ninguna noticia con estos filtros y subcapas.</p>';
    return subcapas.map((s) => {
      const isGen = s.id === "General";
      const g = list.filter((d) => (isGen ? !d.geo : d.geo && d.n.region === s.id)).sort(byDateDesc);
      return g.length ? `<section class="nw-group"><h4 class="tr-group-h nw-group-h">${esc(isGen ? "Noticias nacionales (sin ubicación)" : s.nombre)} <span class="fu-n">${g.length}</span></h4>
        ${g.map((d) => cardHtml(d)).join("")}</section>` : "";
    }).join("");
  }
  // Tabla de la vista Lista
  const regName = (d) => d.n.region;
  const COLS = [["fecha", "Fecha"], ["medio", "Medio"], ["region", "Región"], ["titulo", "Título"], ["temas", "Temas"], ["verificacion", "Verificación"]];
  function sortKey(d, col) {
    if (col === "fecha") return `${d.n.fecha} ${d.id}`;
    if (col === "region") return `${String(subcapas.findIndex((s) => s.id === d.n.region)).padStart(2, "0")} ${d.n.fecha}`;
    if (col === "titulo") return FK.norm(d.n.titulo_es);
    if (col === "temas") return FK.norm((d.n.temas || []).join(", "));
    return FK.norm(d.n[col]);
  }
  function tableHtml(list) {
    if (!list.length) return '<p class="fu-empty">Ninguna noticia con estos filtros y subcapas.</p>';
    const { col, dir } = S.sort;
    const rows = [...list].sort((a, b) => sortKey(a, col).localeCompare(sortKey(b, col), "es") * dir || byDateDesc(a, b));
    return `<div class="tr-table-wrap"><table class="tr-table nw-table">
      <thead><tr>${COLS.map(([k, l]) => `<th scope="col" aria-sort="${col === k ? (dir > 0 ? "ascending" : "descending") : "none"}">
        <button type="button" data-col="${k}">${l}<span aria-hidden="true">${col === k ? (dir > 0 ? " ▲" : " ▼") : ""}</span></button></th>`).join("")}</tr></thead>
      <tbody>${rows.map((d) => `<tr data-id="${esc(d.id)}" tabindex="0" aria-label="Ver la tarjeta de ${esc(d.n.titulo_es)}">
        <td class="nw-td-f">${esc(fecha(d.n.fecha))}</td>
        <td><span class="nw-medio">${dot(d.n.medio)}${esc(d.n.medio)}</span></td>
        <td>${esc(regName(d))}${d.geo ? "" : ' <small class="nw-nat">sin ubicación</small>'}</td>
        <td>${ext(d.n.url, d.n.titulo_es, "tr-tlink")}${d.n.aviso_titulo ? ` <span class="nw-warn" title="${esc(d.n.aviso_titulo)}" aria-label="Aviso: ${esc(d.n.aviso_titulo)}">⚠</span>` : ""}</td>
        <td>${(d.n.temas || []).map((t) => `<span class="nw-chip nw-chip-s${t === "Demanda" ? " nw-chip-dem" : ""}">${esc(t)}</span>`).join(" ")}</td>
        <td>${d.n.verificacion === "Bloqueada" ? `<span class="nw-blocked" title="${esc(d.n.nota_verificacion || "")}">No abierta</span>` : esc(d.n.verificacion || "")}</td></tr>`).join("")}</tbody>
    </table></div>`;
  }
  // "Sobre los medios"
  const mediosHtml = () => `<details class="tr-fold nw-about"><summary>Sobre los medios</summary>
      ${Object.keys(data.notas_medios || {}).length ? `<ul>${Object.entries(data.notas_medios).map(([m, t]) => `<li><b>${esc(m)}</b>: ${esc(t)}</li>`).join("")}</ul>` : ""}
      <table class="nw-ctable"><thead><tr><th scope="col">Medio</th><th scope="col">Noticias</th></tr></thead>
        <tbody>${Object.entries(data.conteo_por_medio || {}).map(([m, c]) => `<tr><td>${dot(m)}${esc(m)}</td><td>${esc(c)}</td></tr>`).join("")}</tbody></table>
    </details>`;

  // ---------- Dibujo del panel ----------
  let wide = false;
  const small = matchMedia("(max-width: 760px)");
  function setWide(v) {
    if (v === wide) return;
    wide = v;
    document.body.classList.toggle("nw-wide", v);
    if (!small.matches) requestAnimationFrame(() => window.dispatchEvent(new Event("resize")));
  }
  function renderPanel() {
    setWide(Side.current === "news" && S.view === "lista" && !S.detail && !S.group);
    if (S.detail) {
      const d = byId.get(S.detail);
      panel.html(`<button type="button" class="dh-back nw-back">← ${S.group ? "Volver a la lista del lugar" : "Volver a la lista"}</button>${cardHtml(d, { solo: true })}`);
    } else if (S.group) {
      const list = [...S.group.list].sort(byDateDesc);
      panel.html(`<button type="button" class="dh-back nw-back">← Volver a la lista</button>
        <div class="pp-tag nw-tag">News</div>
        <h3>${list.length} noticias${S.group.lugar ? ` en ${esc(S.group.lugar)}` : ""}</h3>
        ${list.map((d) => cardHtml(d)).join("")}`);
    } else {
      panel.html(`${headHtml()}${switchHtml()}${S.view === "mapa" ? destacadosHtml() : ""}${filtersHtml()}<div class="nw-results"></div>${mediosHtml()}`);
      renderResults();
    }
  }
  function renderResults() {
    const list = shown();
    const nGeo = list.filter((d) => d.geo).length;
    panel.select(".nw-count").html(`<b>${list.length}</b> de ${news.length} noticias${S.view === "mapa" ? ` · ${S.on ? `${nGeo} en el mapa` : "capa apagada"}` : ""}${S.general ? "" : " · «General» apagado: sin las nacionales"}`);
    panel.select(".nw-results").html(S.view === "lista" ? tableHtml(list) : cardsHtml(list));
  }
  // Filtros o subcapas cambiados: mapa, lista y contador
  function update() {
    renderMarks();
    if (Side.current === "news" && !S.detail && !S.group) renderResults();
  }
  const syncFilterUi = () => {
    panel.selectAll(".nw-temas button").classed("on", function () { return this.dataset.tema === F.tema; }).attr("aria-pressed", function () { return String(this.dataset.tema === F.tema); });
    panel.selectAll(".nw-f-medio").property("checked", function () { return F.medios.has(this.value); });
    panel.select(".nw-f-dem").property("checked", F.demandas);
    panel.select(".nw-f-desde").property("value", F.desde);
    panel.select(".nw-f-hasta").property("value", F.hasta);
    panel.select(".nw-q").property("value", F.qRaw);
  };
  function setTema(t) { F.tema = t; syncFilterUi(); update(); }

  panel.on("input", (e) => {
    if (e.target.matches(".nw-q")) { F.qRaw = e.target.value; F.q = FK.norm(e.target.value.trim()); update(); }
  });
  panel.on("change", (e) => {
    const t = e.target;
    if (t.matches(".nw-f-medio")) { t.checked ? F.medios.add(t.value) : F.medios.delete(t.value); update(); }
    else if (t.matches(".nw-f-dem")) { F.demandas = t.checked; update(); }
    else if (t.matches(".nw-f-desde")) { F.desde = t.value; update(); }
    else if (t.matches(".nw-f-hasta")) { F.hasta = t.value; update(); }
  });
  panel.on("click", (e) => {
    const t = e.target;
    const sw = t.closest(".nw-switch button");
    if (sw) { setView(sw.dataset.v); return; }
    const open = t.closest(".nw-open");
    if (open) { openNews(open.dataset.id, { fly: true }); return; }
    const tg = t.closest(".nw-tema-go");
    if (tg) {
      // "Ver todas las demandas": tema "Demanda" con todas las subcapas (General incluye las nacionales)
      if (!S.general) { S.general = true; renderSubs(); }
      setTema(tg.dataset.tema);
      centerOn(news.filter((d) => (d.n.temas || []).includes(tg.dataset.tema)));
      const r = panel.select(".nw-count").node();
      if (r) r.scrollIntoView({ block: "start" });
      return;
    }
    const tb = t.closest(".nw-temas button");
    if (tb) { setTema(tb.dataset.tema); return; }
    const chip = t.closest("button.nw-chip");
    if (chip) {
      if (S.detail || S.group) { S.detail = null; S.group = null; F.tema = chip.dataset.tema; renderPanel(); update(); }
      else setTema(chip.dataset.tema);
      return;
    }
    if (t.closest(".nw-m-all")) { F.medios = new Set(medios); syncFilterUi(); update(); return; }
    if (t.closest(".nw-m-none")) { F.medios = new Set(); syncFilterUi(); update(); return; }
    if (t.closest(".nw-reset")) { Object.assign(F, { medios: new Set(medios), tema: "", demandas: false, desde: "", hasta: "", q: "", qRaw: "" }); syncFilterUi(); update(); return; }
    const th = t.closest(".nw-table th button");
    if (th) { const c = th.dataset.col; S.sort = { col: c, dir: S.sort.col === c ? -S.sort.dir : (c === "fecha" ? -1 : 1) }; renderResults(); return; }
    const row = t.closest(".nw-table tbody tr");
    if (row && !t.closest("a")) { openNews(row.dataset.id); return; }
    if (t.closest(".nw-back")) {
      if (S.detail && S.group) { S.detail = null; active = null; renderPanel(); renderMarks(); return; }
      const id = S.detail; S.detail = null; S.group = null; active = null; renderPanel(); renderMarks(); scrollToItem(id); return;
    }
    const om = t.closest(".nw-onmap");
    if (om) { const d = byId.get(om.closest(".nw-card").dataset.id); if (d) { active = d; flyTo(d); renderMarks(); } return; }
    // Clic en un destacado (fuera de sus enlaces y botones): el mapa se centra en sus marcadores
    const dest = t.closest(".nw-dest");
    if (dest && !t.closest("a, button")) {
      const dd = (data.destacados || []).find((x) => x.id === dest.dataset.id);
      if (dd) centerOn(destMembers(dd));
    }
  });
  panel.on("keydown", (e) => {
    const row = e.target.closest && e.target.closest(".nw-table tbody tr");
    if (row && e.key === "Enter" && !e.target.closest("a")) { e.preventDefault(); openNews(row.dataset.id); }
  });
  function scrollToItem(id) {
    if (!id) return;
    const n = S.view === "lista" ? panel.select(`tr[data-id="${id}"]`).node() : document.getElementById(`nw-card-${id}`);
    if (n) n.scrollIntoView({ block: "center" });
  }

  function setView(v) {
    S.view = v; S.detail = null; S.group = null;
    if (v === "mapa" && !S.on) setOn(true);
    renderPanel();
  }
  function flyTo(d) {
    if (!d.geo) return;
    if (!S.on) setOn(true);
    zoomTo([[d.x - 25, d.y - 16], [d.x + 25, d.y + 16]]);
  }
  function openNews(id, { fly = false } = {}) {
    const d = byId.get(id);
    if (!d) return false;
    S.detail = id;
    active = d.geo ? d : null;
    if (Side.current !== "news") Side.show("news");
    renderPanel();
    panel.node().scrollTop = 0;
    if (fly && d.geo) flyTo(d);
    renderMarks();
    return true;
  }
  function showGroup(list, lugar) {
    S.group = { list, lugar }; S.detail = null; active = null;
    if (Side.current !== "news") Side.show("news");
    renderPanel();
    panel.node().scrollTop = 0;
    renderMarks();
  }

  // ---------- Portada a pantalla completa (#news, #news/california…) ----------
  // Se abre con el clic en "News" del menú; "← Volver al mapa", Esc y el botón atrás del navegador la cierran.
  // Cada sección es una entrada del historial (pushState con {nwDepth}); al cerrar se vuelve atrás esas entradas.
  const P = { open: false, sec: null, opener: null, inerted: [], f: null };
  const DIAS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
  const MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
  const ymd = (iso) => /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso || "");
  const fLarga = (iso) => { const m = ymd(iso); return m ? `${+m[3]} de ${MESES[+m[2] - 1]} de ${m[1]}` : String(iso || ""); };
  const fDia = (iso) => {
    const m = ymd(iso);
    if (!m) return String(iso || "");
    const dia = DIAS[new Date(Date.UTC(+m[1], +m[2] - 1, +m[3])).getUTCDay()];
    return `${dia[0].toUpperCase()}${dia.slice(1)}, ${fLarga(iso)}`;
  };
  const slugOf = (r) => FK.norm(r).replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  const regBySlug = new Map(regiones.map((r) => [slugOf(r), r]));
  const regNombre = (r) => (subcapas.find((s) => s.id === r) || {}).nombre || r;
  const hashOf = (sec) => (sec ? `#news/${slugOf(sec)}` : "#news");
  const nacionales = news.filter((d) => d.n.region === "General");

  const ov = d3.select("body").append("div").attr("id", "np").attr("class", "np").attr("role", "dialog")
    .attr("aria-modal", "true").attr("aria-labelledby", "np-title").property("hidden", true);
  ov.html(`<button type="button" class="np-back">← Volver al mapa</button><div class="np-page"></div>`);
  const page = ov.select(".np-page");

  // Piezas de una nota
  const solicitados = new Set(data.medios_solicitados || []);
  const otroHtml = (n) => (solicitados.size && !solicitados.has(n.medio) ? ' <span class="np-otro" title="No está entre los medios solicitados">Otro medio</span>' : "");
  const placeTxt = (n) => n.lugar || (n.region === "General" ? "Nacional" : regNombre(n.region));
  const warnHtml = (n) => (n.aviso_titulo ? ` <span class="np-warn" tabindex="0" role="img" title="${esc(n.aviso_titulo)}" aria-label="Aviso sobre el título: ${esc(n.aviso_titulo)}">⚠</span>` : "");
  const blockedHtml = (n) => (n.verificacion === "Bloqueada" ? ` <span class="np-blocked" tabindex="0" title="${esc(n.nota_verificacion || "")}" aria-label="No abierta: ${esc(n.nota_verificacion || "")}">No abierta</span>` : "");
  const origHtml = (n) => (n.titulo_original && String(n.titulo_original).trim() !== String(n.titulo_es || "").trim() ? `<p class="np-orig" lang="${esc(n.idioma || "")}">${esc(n.titulo_original)}</p>` : "");
  const readHtml = (n) => (FK.safeUrl(n.url) ? `<a class="np-read" href="${esc(n.url)}" target="_blank" rel="noopener noreferrer">Leer en ${esc(n.medio)} ↗</a>` : "");
  const mapBtn = (d) => (d.geo ? `<button type="button" class="np-map" data-id="${esc(d.id)}">Ver en el mapa</button>` : "");
  const timeHtml = (iso) => `<time datetime="${esc(iso)}">${esc(fecha(iso))}</time>`;
  // size: "lead" (sección), "md" (bloque), "sm" (lista, sin resumen)
  function story(d, { size = "md", h = "h3", resumen = true } = {}) {
    const n = d.n;
    return `<article class="np-st np-${size}" data-id="${esc(d.id)}">
      <p class="np-kick"><b>${esc(n.medio)}</b>${otroHtml(n)} · ${esc(placeTxt(n))}</p>
      <${h} class="np-h">${esc(n.titulo_es)}${warnHtml(n)}</${h}>
      ${origHtml(n)}
      <p class="np-by">${n.autor ? `<span>${esc(n.autor)}</span> · ` : ""}${timeHtml(n.fecha)}${blockedHtml(n)}</p>
      ${resumen && n.resumen_es ? `<p class="np-res">${esc(n.resumen_es)}</p>` : ""}
      ${(n.temas || []).length ? `<ul class="np-chips" aria-label="Temas">${n.temas.map((t) => `<li class="np-chip${t === "Demanda" ? " np-chip-dem" : ""}">${esc(t)}</li>`).join("")}</ul>` : ""}
      <p class="np-links">${readHtml(n)}${mapBtn(d)}</p>
      ${n.nota ? `<p class="np-nota">${linkText(n.nota)}</p>` : ""}
    </article>`;
  }
  // Línea de cobertura: medio en negrita, título enlazado y fecha
  const covLine = (d) => `<li><b>${esc(d.n.medio)}</b>${otroHtml(d.n)} ${FK.safeUrl(d.n.url) ? `<a href="${esc(d.n.url)}" target="_blank" rel="noopener noreferrer">${esc(d.n.titulo_es)} ↗</a>` : esc(d.n.titulo_es)}${warnHtml(d.n)}
    <span class="np-cov-f">· ${timeHtml(d.n.fecha)}${blockedHtml(d.n)}</span></li>`;
  const membersOf = (dd) => (dd.noticias || []).map((id) => byId.get(id)).filter(Boolean);
  // Antetítulo de un destacado: región más frecuente de sus noticias · tema de su fuente primaria o el más propio
  function destKicker(dd) {
    const ms = membersOf(dd);
    const reg = d3.greatest(d3.rollups(ms, (v) => v.length, (d) => d.n.region), (x) => x[1]);
    const fp = fpById.get(dd.fuente_primaria);
    const all = new Map(temas);
    const tema = fp && fp.tema ? fp.tema : (d3.greatest(d3.rollups(ms.flatMap((d) => d.n.temas || []), (v) => v.length, (t) => t),
      (a, b) => a[1] - b[1] || all.get(b[0]) - all.get(a[0])) || [""])[0];
    return [reg && reg[0] !== "General" ? regNombre(reg[0]) : "", tema].filter(Boolean).join(" · ");
  }
  const dest = (id) => (data.destacados || []).find((x) => x.id === id);

  function headHtml2() {
    const cnt = (r) => (r ? conteoRegion[r] : news.length);
    return `<div class="np-top"><span>${esc(fDia(data.fecha))}</span><span>Actualizado: ${esc(fLarga(data.fecha))}</span></div>
      <header class="np-mast"><h1 id="np-title">${esc(data.titulo || "News")}</h1>${data.subtitulo ? `<p>${esc(data.subtitulo)}</p>` : ""}</header>
      <nav class="np-nav" aria-label="Secciones de News"><ul>
        ${["", ...regiones].map((r) => `<li><a href="${hashOf(r)}" data-sec="${esc(r)}"${P.sec === r ? ' aria-current="page"' : ""}>${esc(r ? regNombre(r) : "Portada")} <span class="np-n">${esc(cnt(r) ?? "")}</span></a></li>`).join("")}
      </ul></nav>
      ${data.nota || data.aviso_verificacion ? `<details class="np-how"><summary>Cómo se verificaron estas noticias</summary>
        ${data.nota ? `<p>${esc(data.nota)}</p>` : ""}${data.aviso_verificacion ? `<p>${esc(data.aviso_verificacion)}</p>` : ""}</details>` : ""}`;
  }
  function footHtml() {
    return `<footer class="np-foot"><h2 class="np-sh">Sobre los medios</h2>
      <div class="np-foot-g">
        ${Object.keys(data.notas_medios || {}).length ? `<ul class="np-notas">${Object.entries(data.notas_medios).map(([m, t]) => `<li><b>${esc(m)}</b>: ${esc(t)}</li>`).join("")}</ul>` : ""}
        <table class="np-ctable"><caption>Noticias por medio</caption><thead><tr><th scope="col">Medio</th><th scope="col">Noticias</th></tr></thead>
          <tbody>${Object.entries(data.conteo_por_medio || {}).map(([m, c]) => `<tr><td>${esc(m)}</td><td>${esc(c)}</td></tr>`).join("")}</tbody></table>
      </div></footer>`;
  }
  // Bloque con nota grande y 3 en lista
  function blockHtml(title, list, link = "") {
    const [lead, ...rest] = [...list].sort(byDateDesc);
    if (!lead) return "";
    return `<section class="np-block"><h2 class="np-sh">${esc(title)}</h2>
      <div class="np-block-g"><div class="np-block-lead">${story(lead, { size: "md" })}</div>
        <div class="np-block-list">${rest.slice(0, 3).map((d) => story(d, { size: "sm", resumen: false })).join("")}</div></div>
      ${link}</section>`;
  }
  // Historia especial (destacado con prioridad "portada", p. ej. D-5): franja a todo el ancho con su infografía
  const MES3 = ["ene", "feb", "mar", "abr", "may", "jun", "jul", "ago", "sep", "oct", "nov", "dic"];
  const fCrono = (s) => { const m = /^(\d{4})-(\d{2})$/.exec(s || ""); return m ? `${MES3[+m[2] - 1]} ${m[1]}` : fecha(s); };
  const numEs = (v) => (typeof v === "number" ? v.toLocaleString("es-ES", { maximumFractionDigits: 1 }) : esc(v));
  const srcA = (u, t = "fuente") => (FK.safeUrl(u) ? ` <a class="np-src" href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(t)} ↗</a>` : "");
  const amberHtml = (dd) => (dd.nota_verificacion ? `<div class="np-amber" role="note"><p>${esc(dd.nota_verificacion)}</p>
    ${(dd.fuentes_verificacion || []).filter(FK.safeUrl).length ? `<p class="np-amber-f">${dd.fuentes_verificacion.filter(FK.safeUrl).map((u) => `<a href="${esc(u)}" target="_blank" rel="noopener noreferrer">${esc(hostOf(u))} ↗</a>`).join(" · ")}</p>` : ""}</div>` : "");
  function infoHtml(ig, id) {
    if (!ig) return "";
    const ad = ig.antes_despues, pv = ig.programa_virtual;
    const cifras = (ig.cifras || []).length ? `<ul class="np-ig-cifras">${ig.cifras.map((c, i) => `<li class="np-ig-c">
        <span class="np-ig-v">${esc(c.valor)}</span><span class="np-ig-e">${esc(c.etiqueta)}</span>
        <span class="np-ig-cf">${c.nota ? `<button type="button" class="np-i" aria-expanded="false" aria-controls="np-i-${esc(id)}-${i}" aria-label="Nota: ${esc(c.nota)}">i</button><span class="np-i-t" id="np-i-${esc(id)}-${i}" role="note">${esc(c.nota)}</span>` : ""}${srcA(c.url)}</span></li>`).join("")}</ul>` : "";
    const adHtml = ad && (ad.filas || []).length ? `<div class="np-ig-box"><h4 class="np-ig-h">${esc(ad.titulo || "Antes y después")}</h4>
      <p class="np-ig-ley"><span class="np-ig-k np-ig-k0"></span>Antes <span class="np-ig-k np-ig-k1"></span>Después</p>
      <dl class="np-ig-ad">${ad.filas.map((f) => {
        const mx = Math.max(+f.antes || 0, +f.despues || 0) || 1;
        const u = f.unidad ? ` ${esc(f.unidad)}` : "";
        return `<div class="np-ig-row"><dt>${esc(f.concepto)}</dt><dd>
          <div class="np-bar"><span class="np-bar-f np-bar-0" style="width:${(70 * (+f.antes || 0) / mx).toFixed(1)}%"></span><span class="np-bar-n">Antes: ${numEs(f.antes)}${u}</span></div>
          <div class="np-bar"><span class="np-bar-f np-bar-1" style="width:${(70 * (+f.despues || 0) / mx).toFixed(1)}%"></span><span class="np-bar-n">Después: ${numEs(f.despues)}${u}</span></div></dd></div>`;
      }).join("")}</dl>
      ${ad.nota ? `<p class="np-ig-nota">${esc(ad.nota)}${srcA(ad.url)}</p>` : srcA(ad.url)}</div>` : "";
    // Total de graduados revisados: el número del título ("…de 997 graduados…"); si no está, 997, el que da el informe
    const TOTAL_PV = (pv && +(/(\d[\d.]*)\s+graduados/.exec(pv.titulo || "") || [, ""])[1].replace(/\./g, "")) || 997;
    const pvHtml = pv && (pv.filas || []).length ? `<div class="np-ig-box"><h4 class="np-ig-h">${esc(pv.titulo || "Programa virtual")}</h4>
      <dl class="np-ig-pv">${pv.filas.map((f) => `<div class="np-ig-row"><dt>${esc(f.etiqueta)}</dt><dd>
          <div class="np-bar"><span class="np-bar-f np-bar-1" style="width:${(70 * (+f.cantidad || 0) / TOTAL_PV).toFixed(1)}%"></span><span class="np-bar-n">${numEs(f.cantidad)} de ${numEs(TOTAL_PV)}${f.porcentaje != null ? ` (${numEs(f.porcentaje)}%)` : ""}</span></div></dd></div>`).join("")}</dl>
      ${pv.nota ? `<p class="np-ig-nota">${esc(pv.nota)}${srcA(pv.url)}</p>` : srcA(pv.url)}</div>` : "";
    const hall = (ig.hallazgos || []).length ? `<div class="np-ig-box"><h4 class="np-ig-h">Hallazgos</h4><ul class="np-ig-hall">${ig.hallazgos.map((h) => `<li>${esc(h.texto)}${srcA(h.url)}</li>`).join("")}</ul></div>` : "";
    const citas = (ig.citas || []).length ? `<div class="np-ig-citas">${ig.citas.map((c) => `<figure class="np-ig-q"><blockquote>
        <p class="np-ig-qt">${esc(c.traduccion || c.texto)}</p>${c.traduccion && c.texto ? `<p class="np-ig-qo" lang="en">“${esc(c.texto)}”</p>` : ""}</blockquote>
        <figcaption>${esc(c.autor || "")}${srcA(c.url)}</figcaption></figure>`).join("")}</div>` : "";
    const crono = (ig.cronologia || []).length ? `<div class="np-ig-box np-ig-cro"><h4 class="np-ig-h">Cronología</h4><ol class="np-ig-tl">${ig.cronologia.map((c) => `<li>
        <time datetime="${esc(c.fecha)}">${esc(fCrono(c.fecha))}</time><p>${esc(c.texto)}${srcA(c.url)}</p></li>`).join("")}</ol></div>` : "";
    const resp = ig.respuesta_ice && ig.respuesta_ice.texto ? `<div class="np-ig-resp"><h4 class="np-ig-h">Respuesta de ICE</h4><p>${esc(ig.respuesta_ice.texto)}${srcA(ig.respuesta_ice.url)}</p></div>` : "";
    return `<section class="np-ig" aria-labelledby="np-ig-${esc(id)}"><h3 class="np-ig-t" id="np-ig-${esc(id)}">${esc(ig.titulo || "Infografía")}</h3>
      ${ig.fuente ? `<p class="np-ig-src">Fuente: ${FK.safeUrl(ig.url) ? `<a href="${esc(ig.url)}" target="_blank" rel="noopener noreferrer">${esc(ig.fuente)} ↗</a>` : esc(ig.fuente)}</p>` : ""}
      ${cifras}<div class="np-ig-g">${adHtml}${pvHtml}</div>${hall}${citas}${crono}${resp}</section>`;
  }
  function specialHtml(dd) {
    const fp = fpById.get(dd.fuente_primaria);
    const fpU = fp && FK.safeUrl(fp.url) ? fp.url : "";
    const ms = membersOf(dd);
    return `<section class="np-esp c8" aria-labelledby="np-${esc(dd.id)}">
      <p class="np-esp-k">Especial · Informe del inspector general</p>
      <h2 class="np-esp-h" id="np-${esc(dd.id)}">${esc(dd.titulo)}</h2>
      ${dd.fecha ? `<p class="np-by">${timeHtml(dd.fecha)}</p>` : ""}
      ${dd.resumen ? `<p class="np-esp-dek">${esc(dd.resumen)}</p>` : ""}
      ${fpU ? `<p class="np-esp-cta"><a class="np-esp-btn" href="${esc(fpU)}" target="_blank" rel="noopener noreferrer">Leer el informe original (PDF) ↗</a>
        <small>${esc(fp.titulo || "")}${fp.fecha ? ` · ${timeHtml(fp.fecha)}` : ""}</small></p>` : ""}
      <details class="np-esp-more"><summary>Ver la infografía, las verificaciones y la cobertura</summary>
        ${infoHtml(dd.infografia, dd.id)}
        ${amberHtml(dd)}
        ${ms.length ? `<h3 class="np-cov-h np-esp-cov">Cobertura</h3><ul class="np-cov">${ms.map(covLine).join("")}</ul>` : ""}
      </details>
    </section>`;
  }
  function portadaHtml() {
    const dests = data.destacados || [];
    const specials = dests.filter((x) => x.prioridad === "portada");
    const d1 = dest("D-1"), d3d = dests.find((x) => x.filtro_tema) || dest("D-3");
    const side = dests.filter((x) => x !== d1 && x !== d3d && !x.prioridad);
    const fp = d1 && fpById.get(d1.fuente_primaria);
    const latest = [...news].sort(byDateDesc).slice(0, 8);
    const dems = news.filter((d) => d.n.es_demanda === true).sort(byDateDesc);
    const nacRest = [...nacionales].sort(byDateDesc).slice(4);
    // Noticias marcadas con "destacada": true en el JSON, junto al especial
    const tops = news.filter((d) => d.n.destacada === true).sort(byDateDesc);
    const topHtml = tops.length ? `<aside class="np-top c4" aria-label="Noticia destacada">${tops.map((d) => story(d, { size: "dest", h: "h2" })).join("")}</aside>` : "";
    return `<div class="np-grid">
      ${specials.map(specialHtml).join("")}${topHtml}
      ${d1 ? `<section class="np-lead c8" aria-labelledby="np-d1"><p class="np-kick np-kick-up">${esc(destKicker(d1))}</p>
        <h2 class="np-h1" id="np-d1">${esc(d1.titulo)}</h2>
        <p class="np-dek">${esc(d1.texto || "")}</p>
        ${fp && FK.safeUrl(fp.url) ? `<p class="np-fp"><a href="${esc(fp.url)}" target="_blank" rel="noopener noreferrer">Comunicado oficial de la fiscalía ↗</a>
          <small>${esc(fp.titulo || "")} · ${timeHtml(fp.fecha)}${fp.nota ? ` · ${esc(fp.nota)}` : ""}</small></p>` : ""}
        ${membersOf(d1).length ? `<h3 class="np-cov-h">Cobertura en otros medios</h3><ul class="np-cov">${membersOf(d1).map(covLine).join("")}</ul>` : ""}
      </section>` : ""}
      ${side.length ? `<aside class="np-d2 c4" aria-label="Otros destacados">${side.map((dd) => `<section class="np-side-d" aria-labelledby="np-${esc(dd.id)}">
        <p class="np-kick np-kick-up">${esc(destKicker(dd))}</p>
        <h2 class="np-h2" id="np-${esc(dd.id)}">${esc(dd.titulo)}</h2>
        <p class="np-dek np-dek-s">${esc(dd.texto || "")}</p>
        ${membersOf(dd).length ? `<ul class="np-cov">${membersOf(dd).map(covLine).join("")}</ul>` : ""}
        ${amberHtml(dd)}
      </section>`).join("")}</aside>` : ""}
      <section class="np-latest c12" aria-labelledby="np-lat"><h2 class="np-sh" id="np-lat">Lo último</h2>
        <ol class="np-lat-l">${latest.map((d) => `<li>${story(d, { size: "sm", resumen: false })}</li>`).join("")}</ol></section>
      <div class="np-main c8">
        ${regiones.map((r) => blockHtml(regNombre(r), news.filter((d) => d.n.region === r),
          `<p class="np-more"><a href="${hashOf(r)}" data-sec="${esc(r)}">Todas las noticias de ${esc(regNombre(r))} →</a></p>`)).join("")}
        ${blockHtml("Nacionales", nacionales, nacRest.length ? `<details class="np-nac-more"><summary>Más noticias nacionales</summary>
          <div class="np-cards">${nacRest.map((d) => story(d, { size: "sm", resumen: false })).join("")}</div></details>` : "")}
      </div>
      ${d3d ? `<aside class="np-dem c4" aria-labelledby="np-d3"><h2 class="np-sh" id="np-d3">${esc(d3d.titulo)}</h2>
        ${d3d.texto ? `<p class="np-dek-s">${esc(d3d.texto)}</p>` : ""}
        <ol class="np-dem-l">${dems.map((d) => `<li><h3 class="np-dem-h">${FK.safeUrl(d.n.url) ? `<a href="${esc(d.n.url)}" target="_blank" rel="noopener noreferrer">${esc(d.n.titulo_es)} ↗</a>` : esc(d.n.titulo_es)}${warnHtml(d.n)}</h3>
          <p class="np-by"><b>${esc(d.n.medio)}</b>${otroHtml(d.n)} · ${timeHtml(d.n.fecha)}${blockedHtml(d.n)}</p></li>`).join("")}</ol>
      </aside>` : ""}
    </div>`;
  }
  // Sección por región: nota más reciente arriba, filtros y cuadrícula de 3 columnas
  const secList = (r) => news.filter((d) => d.n.region === r).sort(byDateDesc);
  const fActive = () => P.f.medio || P.f.tema || P.f.dem || P.f.q;
  function secCardsHtml() {
    const all = secList(P.sec);
    const ok = (d) => (!P.f.medio || d.n.medio === P.f.medio) && (!P.f.tema || (d.n.temas || []).includes(P.f.tema))
      && (!P.f.dem || d.n.es_demanda === true)
      && (!P.f.q || [d.n.titulo_es, d.n.titulo_original, d.n.resumen_es, d.n.autor].some((v) => FK.norm(v).includes(P.f.q)));
    const list = (fActive() ? all : all.slice(1)).filter(ok);
    const msg = fActive() ? `${list.length} de ${all.length} noticias con estos filtros` : `${list.length} noticias más, de la más reciente a la más antigua`;
    return { msg, html: list.length ? list.map((d) => story(d, { size: "md" })).join("") : '<p class="np-empty">Ninguna noticia con estos filtros.</p>' };
  }
  function sectionHtml() {
    const all = secList(P.sec);
    const ms = [...new Set(all.map((d) => d.n.medio))].sort((a, b) => a.localeCompare(b, "es"));
    const ts = d3.rollups(all.flatMap((d) => d.n.temas || []), (v) => v.length, (t) => t).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "es"));
    const c = secCardsHtml();
    return `<section class="np-sec" aria-labelledby="np-sec-h">
      <h2 class="np-sh np-sec-h" id="np-sec-h">${esc(regNombre(P.sec))} <span class="np-n">${esc(conteoRegion[P.sec] ?? all.length)} noticias</span></h2>
      ${all[0] ? `<div class="np-sec-lead">${story(all[0], { size: "lead" })}</div>` : ""}
      <div class="np-filters" role="search" aria-label="Filtrar noticias de ${esc(regNombre(P.sec))}">
        <label class="np-f-l">Medio <select class="np-f-medio"><option value="">Todos los medios</option>${ms.map((m) => `<option value="${esc(m)}"${P.f.medio === m ? " selected" : ""}>${esc(m)}</option>`).join("")}</select></label>
        <label class="np-f-l np-f-chk"><input type="checkbox" class="np-f-dem"${P.f.dem ? " checked" : ""}> Solo demandas</label>
        <label class="np-f-l np-f-ql">Buscar <input type="search" class="np-f-q" value="${esc(P.f.qRaw)}" placeholder="Títulos, resúmenes y autores"></label>
        <div class="np-f-temas" role="group" aria-label="Tema">${[["", "Todos los temas"], ...ts.map(([t]) => [t, t])].map(([v, l]) => `<button type="button" data-tema="${esc(v)}" class="np-tchip${v === "Demanda" ? " np-chip-dem" : ""}${P.f.tema === v ? " on" : ""}" aria-pressed="${P.f.tema === v}">${esc(l)}</button>`).join("")}</div>
      </div>
      <p class="np-count" aria-live="polite">${esc(c.msg)}</p>
      <div class="np-cards np-cards-3">${c.html}</div>
    </section>`;
  }
  function renderSecCards() {
    const c = secCardsHtml();
    page.select(".np-count").text(c.msg);
    page.select(".np-cards-3").html(c.html);
    page.selectAll(".np-tchip").classed("on", function () { return this.dataset.tema === P.f.tema; }).attr("aria-pressed", function () { return String(this.dataset.tema === P.f.tema); });
  }
  function renderPortada() {
    page.html(`${headHtml2()}<main class="np-body">${P.sec ? sectionHtml() : portadaHtml()}</main>${footHtml()}`);
  }

  // Abrir, cambiar de sección y cerrar
  const baseUrl = () => `${location.pathname}${location.search}`;
  function showPortada(sec) {
    const first = !P.open;
    if (!first && P.sec === sec) return;
    P.sec = sec;
    P.f = { medio: "", tema: "", dem: false, q: "", qRaw: "" };
    if (first) {
      P.open = true;
      if (!S.on) setOn(true);
      ov.property("hidden", false);
      document.body.classList.add("np-open");
      P.inerted = [...document.body.children].filter((el) => el !== ov.node() && el.tagName !== "SCRIPT" && !el.hasAttribute("inert"));
      P.inerted.forEach((el) => el.setAttribute("inert", ""));
    }
    renderPortada();
    ov.node().scrollTop = 0;
    if (first) ov.select(".np-back").node().focus();
    else { const a = page.select(`.np-nav a[data-sec="${sec}"]`).node(); if (a) a.focus(); }
  }
  function hidePortada() {
    if (!P.open) return;
    P.open = false; P.sec = null;
    P.inerted.forEach((el) => el.removeAttribute("inert"));
    P.inerted = [];
    ov.property("hidden", true);
    document.body.classList.remove("np-open");
    page.html("");
    // El foco vuelve a quien abrió la portada o, si ya no se ve (el índice del menú se oculta), al título de la vista
    const visible = (el) => el && document.contains(el) && el.getClientRects().length;
    const back = [P.opener, document.getElementById("menu-view-title"), document.querySelector(".mx-open[data-key='nw']")].find(visible);
    P.opener = null;
    if (!P.keepFocus) { if (back) back.focus(); else document.activeElement.blur(); }
    P.keepFocus = false;
  }
  function route() {
    const m = /^#news(?:\/([^/?#]*))?$/.exec(location.hash);
    if (!m) { hidePortada(); return; }
    showPortada(m[1] ? regBySlug.get(decodeURIComponent(m[1]).toLowerCase()) || "" : "");
  }
  function goSection(sec) {
    if (P.open && P.sec === sec) return;
    const depth = (P.open && history.state && history.state.nwDepth) || 0;
    history.pushState({ nwDepth: depth + 1 }, "", `${baseUrl()}${hashOf(sec)}`);
    route();
  }
  function closePortada({ keepFocus = false } = {}) {
    if (!P.open) return;
    P.keepFocus = keepFocus;
    const depth = (history.state && history.state.nwDepth) || 0;
    if (depth > 0) history.go(-depth); // el popstate cierra la portada
    else { history.replaceState(history.state, "", baseUrl()); route(); }
  }
  window.addEventListener("popstate", route);
  window.addEventListener("hashchange", route);
  const menuBtn = document.querySelector('.mx-open[data-key="nw"]');
  if (menuBtn) menuBtn.addEventListener("click", () => { P.opener = menuBtn; setTimeout(() => goSection(""), 0); });
  ov.select(".np-back").on("click", () => closePortada());
  document.addEventListener("keydown", (e) => {
    if (!P.open || e.key !== "Escape") return;
    e.preventDefault(); e.stopImmediatePropagation();
    closePortada();
  }, true);
  ov.on("click", (e) => {
    const t = e.target;
    const a = t.closest(".np-nav a, .np-more a");
    if (a) { e.preventDefault(); goSection(a.dataset.sec || ""); return; }
    const mb = t.closest(".np-map");
    if (mb) {
      const d = byId.get(mb.dataset.id);
      if (!d) return;
      // Que su marcador se vea: su subcapa encendida y sin filtros que lo oculten
      if (!S.general && S.subs[d.n.region] === false) { S.subs[d.n.region] = true; renderSubs(); }
      if (!filterOk(d)) Object.assign(F, { medios: new Set(medios), tema: "", demandas: false, desde: "", hasta: "", q: "", qRaw: "" });
      closePortada({ keepFocus: true });
      setTimeout(() => { openNews(d.id, { fly: true }); const b = panel.select(".nw-back").node(); if (b) b.focus(); }, 0);
      return;
    }
    const ib = t.closest(".np-i");
    if (ib) { const on = ib.getAttribute("aria-expanded") !== "true"; ib.setAttribute("aria-expanded", String(on)); return; }
    const tc = t.closest(".np-tchip");
    if (tc) { P.f.tema = tc.dataset.tema; renderSecCards(); }
  });
  ov.on("input", (e) => {
    if (e.target.matches(".np-f-q")) { P.f.qRaw = e.target.value; P.f.q = FK.norm(e.target.value.trim()); renderSecCards(); }
  });
  ov.on("change", (e) => {
    const t = e.target;
    if (t.matches(".np-f-medio")) { P.f.medio = t.value; renderSecCards(); }
    else if (t.matches(".np-f-dem")) { P.f.dem = t.checked; renderSecCards(); }
  });
  if (/^#news(\/|$)/.test(location.hash)) setTimeout(route, 0);

  // Al abrir la sección por primera vez se enciende la capa (vista Mapa)
  let opened = false;
  Side.onChange((name) => {
    if (name === "news") {
      if (!opened) { opened = true; if (!S.on) setOn(true); }
      if (!panel.html()) renderPanel();
    }
    setWide(name === "news" && S.view === "lista" && !S.detail && !S.group);
  });

  renderSubs();
  renderMarks();
  window.addEventListener("resize", renderMarks);

  return {
    onZoom: renderMarks,
    openById: (id) => openNews(id, { fly: true }),
    list: () => news.map((d) => ({ id: d.id, titulo: d.n.titulo_es, sub: `${d.n.medio} · ${fecha(d.n.fecha)}`, key: `${d.n.titulo_es} ${d.n.titulo_original} ${d.id} ${d.n.medio}` })),
    get on() { return S.on; },
    n: news.length, nMedios: medios.length, fecha: data.fecha, nota: data.nota,
    openPortada: (sec = "") => goSection(sec), closePortada: () => closePortada(),
  };
}
