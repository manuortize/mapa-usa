// Mapa interactivo de EE. UU. — estados, condados y ciudades
// D3 v7 + topojson-client + us-atlas (proyección Albers USA)

const W = 975, H = 610;
const fmt = d3.format(",");

// Ciudades cuyo nombre se muestra siempre, aunque no estén entre las más pobladas ("Ciudad|Estado")
const PINNED = new Set(["Minneapolis|Minnesota"]);

// Relieve: recorte de Natural Earth SR_50M (equirectangular, 30 px/°, centro del 1.er píxel en -179.983, 74.983)
const RELIEF = { lon0: -180, lat0: 75, pxPerDeg: 30, flat: 206 };

const svg = d3.select("#map").attr("viewBox", [0, 0, W, H]).attr("preserveAspectRatio", "xMidYMid meet");
const defs = svg.append("defs");
const root = svg.append("g");
const gStates = root.append("g");
const gRelief = root.append("g").attr("class", "relief").attr("clip-path", "url(#clip-nation)");
const gCounties = root.append("g");
const gBorders = root.append("g");
const gCities = root.append("g");
const gIce = root.append("g").attr("class", "ice");
const gLabels = root.append("g").attr("class", "labels");
const gPp = root.append("g").attr("class", "pp");
const gMu = root.append("g").attr("class", "mu"); // capa "Muertes vinculadas a ICE" (js/muertes.js) // capa "Recuento ProPublica" (js/propublica.js), bajo los casos
const gDh = root.append("g").attr("class", "dh"); // capa "Org Human Rights" (js/orgdh.js)
const gPa = root.append("g").attr("class", "pa"); // capa "Papers" (js/papers.js)
const gNw = root.append("g").attr("class", "nw"); // capa "News" (js/news.js)
const gIo = root.append("g").attr("class", "io"); // sección "Calendario ICE Out" (js/calendario.js)
const gCasos = root.append("g").attr("class", "casos"); // encima de las etiquetas para que no tapen los números
const gCd = root.append("g").attr("class", "cd"); // capa "Ciudadanos detenidos" (js/ciudadanos.js), encima de todo
const tooltip = d3.select("#tooltip");
const info = d3.select("#info");

const selState = d3.select("#sel-state");
const selCounty = d3.select("#sel-county");
const selCity = d3.select("#sel-city");

const current = { state: null, county: null, city: null };
let iceLayer = null; // capa ICE (js/ice.js)
let casosLayer = null; // capa "Casos emblemáticos" (js/casos.js)
let cdLayer = null; // capa "Ciudadanos detenidos" (js/ciudadanos.js)
let linea = null; // línea del tiempo lineal (js/linea.js)
let ppLayer = null; // capa "Recuento ProPublica" (js/propublica.js)
let muLayer = null; // capa "Muertes vinculadas a ICE" (js/muertes.js)
let dhLayer = null; // capa "Org Human Rights" (js/orgdh.js)
let paLayer = null; // capa "Papers" (js/papers.js)
let nwLayer = null; // capa "News" (js/news.js)
let ioLayer = null; // sección "Calendario ICE Out" (js/calendario.js)
let layout = null; // modos y panel único (js/layout.js)
let k = 1; // zoom actual
let onZoomEnd = null; // se define en init()

const zoom = d3.zoom()
  .scaleExtent([1, 60])
  .on("zoom", (e) => {
    k = e.transform.k;
    root.attr("transform", e.transform);
    gCities.selectAll("circle").attr("r", (d) => d.r / k);
    if (iceLayer) iceLayer.onZoom();
    if (casosLayer) casosLayer.onZoom();
    if (cdLayer) cdLayer.onZoom();
    if (ppLayer) ppLayer.onZoom();
    if (muLayer) muLayer.onZoom();
    if (ioLayer) ioLayer.onZoom();
    if (dhLayer) dhLayer.onZoom();
    if (paLayer) paLayer.onZoom();
    if (nwLayer) nwLayer.onZoom();
    styleLabels();
  })
  .on("end", (e) => onZoomEnd && onZoomEnd(e.transform));
svg.call(zoom);

// Los datos se revalidan en cada carga (GitHub Pages los guarda 10 min en caché): así una noticia o un dato nuevo se ve al recargar
const FRESH = { cache: "no-cache" };
Promise.all([
  d3.json("data/counties-10m.json", FRESH),
  d3.csv("data/us-cities.csv", d3.autoType),
  d3.image("data/relieve-usa.jpg"),
  d3.json("data/California_ICE_mapa.geojson", FRESH),
  d3.json("data/Casos_emblematicos_ICE.geojson", FRESH),
  d3.json("data/Fuentes_opinion_publica_ICE.json", FRESH),
  d3.json("data/Fuentes_videos_ICE.json", FRESH),
  d3.json("data/Opinion_inmigracion_Trump.json", FRESH),
  d3.json("data/Ciudadanos_detenidos_ICE.geojson", FRESH),
  d3.json("data/Ciudadanos_ProPublica_519.json", FRESH),
  d3.json("data/Muertes_operativos_ICE.geojson", FRESH),
  d3.json("data/Muertes_totales_por_fuente.json", FRESH),
  d3.json("data/calendario/Calendario_ICE_Out.geojson", FRESH),
  d3.json("data/Org_Human_Rights_ICE.json", FRESH),
  d3.json("data/Papers_ICE.json", FRESH),
  d3.json("data/Tracking_ICE.json", FRESH),
  d3.json("data/News_ICE.json", FRESH),
]).then(([us, citiesRaw, reliefImg, ice, casos, fuentes, videos, opinion, ciudadanos, propublica, muertes, muertesTot, calendario, orgdh, papers, tracking, newsData]) =>
  init(us, citiesRaw, reliefImg, ice, casos, fuentes, videos, opinion, ciudadanos, propublica, muertes, muertesTot, calendario, orgdh, papers, tracking, newsData))
  .catch((err) => {
    d3.select("#caso-panel").html(`<p style="color:#b91c1c">Error cargando datos. ¿Abriste el mapa con el servidor local (<code>./servir.sh</code>)?<br>${err}</p>`);
  });

// Tamaño constante en pantalla para las etiquetas
function styleLabels() {
  gLabels.selectAll("text")
    .attr("x", (d) => d.x + d.r / k + 3 / k)
    .attr("font-size", 13 / k)
    .attr("stroke-width", 3 / k);
}

// Lee el JPG de relieve a un array de grises
function readRelief(img) {
  const c = document.createElement("canvas");
  c.width = img.width; c.height = img.height;
  const ctx = c.getContext("2d");
  ctx.drawImage(img, 0, 0);
  const rgba = ctx.getImageData(0, 0, c.width, c.height).data;
  const gray = new Uint8Array(c.width * c.height);
  for (let i = 0; i < gray.length; i++) gray[i] = rgba[i * 4];
  return { w: c.width, h: c.height, gray };
}

// Reproyecta el relieve a la región [x0,y0]-[x1,y1] (coords del viewBox) con `scale` píxeles por unidad.
// Sombras → gris oscuro translúcido; luces → blanco translúcido. Devuelve un data URL PNG.
function renderRelief(relief, projection, x0, y0, x1, y1, scale, strength = 1) {
  const cw = Math.max(1, Math.round((x1 - x0) * scale)), ch = Math.max(1, Math.round((y1 - y0) * scale));
  const c = document.createElement("canvas");
  c.width = cw; c.height = ch;
  const ctx = c.getContext("2d");
  const out = ctx.createImageData(cw, ch);
  const o = out.data, { w, h, gray } = relief, { lon0, lat0, pxPerDeg, flat } = RELIEF;
  for (let py = 0; py < ch; py++) {
    const y = y0 + (py + 0.5) / scale;
    for (let px = 0; px < cw; px++) {
      const ll = projection.invert([x0 + (px + 0.5) / scale, y]);
      if (!ll) continue;
      const fx = (ll[0] - lon0) * pxPerDeg - 0.5, fy = (lat0 - ll[1]) * pxPerDeg - 0.5;
      if (fx < 0 || fy < 0 || fx >= w - 1 || fy >= h - 1) continue;
      const ix = fx | 0, iy = fy | 0, ax = fx - ix, ay = fy - iy, i = iy * w + ix;
      const v = (gray[i] * (1 - ax) + gray[i + 1] * ax) * (1 - ay) + (gray[i + w] * (1 - ax) + gray[i + w + 1] * ax) * ay;
      const d = v - flat, j = (py * cw + px) * 4;
      if (d < 0) { o[j] = 40; o[j + 1] = 42; o[j + 2] = 48; o[j + 3] = Math.min(255, -d * 1.35 * strength); }
      else { o[j] = o[j + 1] = o[j + 2] = 255; o[j + 3] = Math.min(255, d * 3 * strength); }
    }
  }
  ctx.putImageData(out, 0, 0);
  return c.toDataURL();
}

function init(us, citiesRaw, reliefImg, ice, casos, fuentes, videos, opinion, ciudadanos, propublica, muertes, muertesTot, calendario, orgdh, papers, tracking, newsData) {
  // Sección "Tracking ICE" (js/tracking.js): directorio de trackers; se inicia antes que las capas para que sus
  // paneles puedan mostrar "Para seguir los datos"
  const trSection = initTracking({ data: tracking });
  const states = topojson.feature(us, us.objects.states).features
    .sort((a, b) => d3.ascending(a.properties.name, b.properties.name));
  const counties = topojson.feature(us, us.objects.counties).features;
  const stateBorders = topojson.mesh(us, us.objects.states, (a, b) => a !== b);

  const projection = d3.geoAlbersUsa().fitSize([W, H], { type: "FeatureCollection", features: states });
  const path = d3.geoPath(projection);

  const stateById = new Map(states.map((s) => [s.id, s]));
  const stateIdByName = new Map(states.map((s) => [s.properties.name, s.id]));
  const countiesByState = d3.group(counties, (c) => c.id.slice(0, 2));
  const countyById = new Map(counties.map((c) => [c.id, c]));

  const rScale = d3.scaleSqrt().domain(d3.extent(citiesRaw, (d) => d.Population)).range([2, 11]);
  const cities = citiesRaw
    .map((d, i) => {
      const p = projection([d.lon, d.lat]);
      return p && {
        id: String(i), name: d.City, stateName: d.State, stateId: stateIdByName.get(d.State),
        pop: d.Population, lat: d.lat, lon: d.lon, x: p[0], y: p[1], r: rScale(d.Population), countyId: undefined,
        pinned: PINNED.has(`${d.City}|${d.State}`),
      };
    })
    .filter(Boolean)
    .sort((a, b) => b.pop - a.pop);
  const cityById = new Map(cities.map((c) => [c.id, c]));

  // Asigna condado a las ciudades de un estado (cálculo bajo demanda)
  function ensureCityCounties(stateId) {
    const cs = countiesByState.get(stateId) || [];
    for (const city of cities) {
      if (city.stateId !== stateId || city.countyId !== undefined) continue;
      const hit = cs.find((c) => d3.geoContains(c, [city.lon, city.lat]));
      city.countyId = hit ? hit.id : null;
    }
  }

  // ---------- Dibujo ----------
  gStates.selectAll("path").data(states).join("path")
    .attr("class", "state").attr("d", path)
    .on("click", (e, d) => { e.stopPropagation(); if (current.state !== d.id) selectState(d.id); })
    .on("mousemove", (e, d) => showTip(e, d.properties.name))
    .on("mouseleave", hideTip);

  gBorders.append("path").attr("class", "state-borders").attr("d", path(stateBorders));

  // ---------- Relieve ----------
  defs.append("clipPath").attr("id", "clip-nation")
    .append("path").attr("d", path(topojson.feature(us, us.objects.nation)));
  const relief = readRelief(reliefImg);
  gRelief.append("image").attr("class", "relief-base")
    .attr("x", 0).attr("y", 0).attr("width", W).attr("height", H)
    .attr("href", renderRelief(relief, projection, 0, 0, W, H, 2));
  const reliefDetail = gRelief.append("image").attr("class", "relief-detail");

  // Al terminar un zoom, redibuja nítida solo la zona visible
  let detailTimer = null;
  onZoomEnd = (t) => {
    clearTimeout(detailTimer);
    declutterLabels();
    if (t.k <= 1.5) { reliefDetail.attr("href", null); return; }
    detailTimer = setTimeout(() => {
      const [ax, ay] = t.invert([0, 0]), [bx, by] = t.invert([W, H]);
      const x0 = Math.max(0, ax), y0 = Math.max(0, ay), x1 = Math.min(W, bx), y1 = Math.min(H, by);
      if (x1 <= x0 || y1 <= y0) return;
      reliefDetail.attr("x", x0).attr("y", y0).attr("width", x1 - x0).attr("height", y1 - y0)
        .attr("href", renderRelief(relief, projection, x0, y0, x1, y1, 2 * t.k, 1 / (1 + 0.3 * Math.log2(t.k))));
    }, 120);
  };

  svg.on("click", () => reset());

  // ---------- Capa ICE (California) y línea del tiempo ----------
  // La línea del tiempo filtra los eventos de California y atenúa los casos posteriores a la fecha elegida.
  // El contador cambia según el modo: eventos en "California", casos en los otros dos
  iceLayer = initIce({
    ice, projection, svg, root, gIce, zoomTo, getK: () => k,
    onMonth: (m) => { if (casosLayer) casosLayer.setMonth(m); if (cdLayer) cdLayer.setMonth(m); if (ppLayer) ppLayer.setMonth(m); if (muLayer) muLayer.setMonth(m); if (dhLayer) dhLayer.setMonth(m); if (paLayer) paLayer.setMonth(m); if (linea) setTimeout(linea.update, 0); },
    label: (m, nEv, total) => `Hasta <b>${monthLabel(m)}</b><span>`
      + (document.body.dataset.mode !== "california" && casosLayer ? `${casosLayer.count()} de ${casosLayer.total} casos` : `${nEv} de ${total} eventos`) + "</span>",
  });

  // ---------- Pestañas del panel único: Fuentes, Videos y Opinión ----------
  // Los chips CE-xx abren el caso en la pestaña "Caso" y centran el mapa en él
  const fuentesPanel = initFuentes({
    data: fuentes,
    onCaso: (id) => casosLayer && casosLayer.openById(id),
    casoTitle: (id) => (casosLayer ? casosLayer.titleOf(id) : ""),
  });
  const videosPanel = initVideos({
    data: videos,
    onCaso: (id) => casosLayer && casosLayer.openById(id),
    casoTitle: (id) => (casosLayer ? casosLayer.titleOf(id) : ""),
  });
  initOpinion({ data: opinion });

  // ---------- Capa "Casos emblemáticos" (nacional) ----------
  casosLayer = initCasos({
    data: casos, projection, path, states, gCasos, zoomTo, getK: () => k,
    onOpen: () => iceLayer && iceLayer.close(),
    fuentes: fuentesPanel,
    videos: videosPanel,
  });

  // ---------- Capa "Ciudadanos detenidos" (nacional, se enciende y apaga en la leyenda) ----------
  cdLayer = initCiudadanos({
    data: ciudadanos, projection, gCd, zoomTo, getK: () => k,
    getMonth: () => iceLayer.getMonth(), setMonth: (m) => iceLayer.setMonth(m),
    onOpen: () => { if (iceLayer) iceLayer.close(); if (ppLayer) ppLayer.close(); },
    switchHtml: () => (ppLayer ? ppLayer.switchHtml("ciudadanos") : ""),
  });

  // ---------- Capa "Recuento ProPublica" (519 ciudadanos en 302 incidentes; comparte la leyenda de Ciudadanos) ----------
  ppLayer = initPropublica({
    data: propublica, projection, path, states, gPp, zoomTo, getK: () => k,
    named: { n: ciudadanos.features.length, verified: ciudadanos.features.filter((f) => !/^No verificado/.test(f.properties.verificacion || "")).length },
    getMonth: () => iceLayer.getMonth(), setMonth: (m) => iceLayer.setMonth(m),
    onOpen: () => { if (iceLayer) iceLayer.close(); if (cdLayer) cdLayer.close(); if (casosLayer) casosLayer.close(); },
  });
  cdLayer.refreshIndex();

  // ---------- Capa "Muertes vinculadas a ICE" (apagada al inicio; botón "Muertes" de la barra superior) ----------
  muLayer = initMuertes({
    data: muertes, totales: muertesTot, projection, path, states, gMu, zoomTo, getK: () => k,
    getMonth: () => iceLayer.getMonth(), setMonth: (m) => iceLayer.setMonth(m),
    onOpen: () => { if (iceLayer) iceLayer.close(); },
  });

  // ---------- Sección "Calendario ICE Out" (js/calendario.js; capa apagada al inicio) ----------
  ioLayer = initCalendario({ data: calendario, projection, gIo, zoomTo, getK: () => k });

  // ---------- Vista "Infografía" de cada capa y sección (js/infografia.js) ----------
  initInfografias({ ice, casos, ciudadanos, propublica, fuentes, videos, opinion, casosLayer, cdLayer });

  // ---------- Capa y sección "Org Human Rights" (js/orgdh.js; apagada al inicio, se abre en su Infografía) ----------
  dhLayer = initOrgDH({ data: orgdh, projection, gDh, zoomTo, getK: () => k, getMonth: () => iceLayer.getMonth(),
    nationalBounds: casosLayer.nationalBounds, casosLayer, muLayer });

  // ---------- Capa y sección "Papers" (js/papers.js; apagada al inicio, se abre en su Infografía) ----------
  paLayer = initPapers({ data: papers, projection, gPa, zoomTo, getK: () => k, getMonth: () => iceLayer.getMonth(),
    nationalBounds: casosLayer.nationalBounds, casosLayer });

  // ---------- Capa y sección "News" (js/news.js; apagada al inicio, se enciende al abrir la sección) ----------
  nwLayer = initNews({ data: newsData, projection, gNw, zoomTo, getK: () => k, nationalBounds: casosLayer.nationalBounds });

  // ---------- Modos, recorrido y botones ‹ › de la línea del tiempo ----------
  layout = initLayout({
    zoomTo,
    nationalBounds: casosLayer.nationalBounds,
    californiaBounds: () => path.bounds(stateById.get("06")),
    onModeChange: () => iceLayer.refresh(),
  });
  initTour({ layout, casosLayer, iceLayer, zoomTo });

  // ---------- Menú único (js/menu.js): todas las capas, secciones y controles ----------
  const menuApi = initMenu({ layout, ice, casos, ciudadanos, propublica, muertes, muertesTot, fuentes, videos, opinion, muLayer, ioLayer, orgdh, dhLayer, papers, trSection, nwLayer });
  trSection.setMenu(menuApi);

  // En "California" avanza de mes en mes; en los otros modos salta a la fecha del caso anterior o siguiente
  function stepTime(dir) {
    const m = iceLayer.getMonth();
    if (layout.mode === "california") return iceLayer.setMonth(m + dir);
    const stops = [...new Set([0, ...casosLayer.months(), TL_MONTHS - 1])].sort((a, b) => a - b);
    const next = dir > 0 ? stops.find((s) => s > m) : stops.reverse().find((s) => s < m);
    if (next !== undefined) iceLayer.setMonth(next);
  }
  d3.select("#tl-prev").on("click", () => { stopPlay(); stepTime(-1); });
  d3.select("#tl-next").on("click", () => { stopPlay(); stepTime(1); });

  // ▶ / ❚❚: avanza un mes cada 0,9 s hasta el final (si ya está al final, empieza en enero de 2025)
  let playTimer = null;
  const btnPlay = d3.select("#tl-play");
  function stopPlay() {
    clearInterval(playTimer); playTimer = null;
    btnPlay.text("▶").attr("aria-label", "Reproducir la línea del tiempo").classed("on", false);
  }
  btnPlay.on("click", () => {
    if (playTimer) return stopPlay();
    if (iceLayer.getMonth() >= TL_MONTHS - 1) iceLayer.setMonth(0);
    btnPlay.text("❚❚").attr("aria-label", "Pausar").classed("on", true);
    playTimer = setInterval(() => {
      const m = iceLayer.getMonth() + 1;
      if (m > TL_MONTHS - 1) return stopPlay();
      iceLayer.setMonth(m);
      if (m === TL_MONTHS - 1) stopPlay();
    }, 900);
  });
  d3.select("#tl-range").on("pointerdown.play keydown.play", stopPlay);

  // Eje lineal, cursor del mes elegido y franja "fecha y evento" (js/linea.js)
  linea = initLinea({ getMonth: () => iceLayer.getMonth(), setMonth: (m) => iceLayer.setMonth(m), onUserInput: stopPlay });

  // ---------- Controles del mapa: acercar / alejar ----------
  d3.select("#zoom-in").on("click", () => svg.transition().duration(300).call(zoom.scaleBy, 1.8));
  d3.select("#zoom-out").on("click", () => svg.transition().duration(300).call(zoom.scaleBy, 1 / 1.8));

  // ---------- Buscador: personas, casos, localidades de ProPublica, estados y ciudades ----------
  const norm = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
  // Nombres alternativos que anota la nota de un caso, con la fórmula "Nombre: ABC7 dice A; Al Jazeera/AP, B."
  // (no cambia los datos: solo permite encontrar el caso también por esos nombres)
  const altNames = (p) => {
    const m = String(p.nota || "").match(/\bNombres?:\s*([^.]+)/i);
    if (!m) return [];
    return m[1].split(";").map((x) => x.trim().replace(/^.*?\bdice\s+/i, "").replace(/^[^,]+,\s*/, "").trim())
      .filter((n) => n && norm(n) !== norm(p.titulo));
  };
  const altById = new Map([...casos.features, ...ciudadanos.features, ...muertes.features]
    .map((f) => [f.properties.id, altNames(f.properties)]).filter(([, a]) => a.length));
  const withAlt = (id, key) => `${key} ${(altById.get(id) || []).join(" ")}`;
  const searchIndex = [
    ...casos.features.map((f) => ({ tipo: "Caso", cls: "caso", label: `${f.properties.orden}. ${f.properties.titulo}`,
      sub: f.properties.fecha_texto, key: withAlt(f.properties.id, `${f.properties.titulo} ${f.properties.lugar} ${f.properties.id}`), go: () => casosLayer.openById(f.properties.id) })),
    ...ciudadanos.features.map((f) => ({ tipo: "Ciudadano", cls: "cd", label: f.properties.titulo,
      sub: `${f.properties.fecha_texto} · ${f.properties.lugar}, ${f.properties.estado}`, key: withAlt(f.properties.id, `${f.properties.titulo} ${f.properties.lugar} ${f.properties.id}`), go: () => cdLayer.openById(f.properties.id) })),
    ...ppLayer.places().map((pl) => ({ tipo: "ProPublica", cls: "pp", label: pl.lugar,
      sub: `${pl.n} ${pl.n === 1 ? "ciudadano detenido" : "ciudadanos detenidos"}`, key: pl.lugar, go: () => ppLayer.openPlace(pl.lugar) })),
    ...muLayer.list().map((r) => ({ tipo: "Muerte", cls: "mu", label: r.titulo, sub: r.sub, key: withAlt(r.id, r.key), go: () => muLayer.openById(r.id) })),
    ...dhLayer.list().map((r) => ({ tipo: "Org DD. HH.", cls: "dh", label: r.titulo, sub: r.sub, key: r.key, go: () => dhLayer.openById(r.id) })),
    ...nwLayer.list().map((r) => ({ tipo: "Noticia", cls: "nw", label: r.titulo, sub: r.sub, key: r.key, go: () => nwLayer.openById(r.id) })),
    ...paLayer.list().map((r) => ({ tipo: "Paper", cls: "pa", label: r.titulo, sub: r.sub, key: r.key, go: () => paLayer.openById(r.id) })),
    ...states.map((st) => ({ tipo: "Estado", cls: "lugar", label: st.properties.name, sub: "", key: st.properties.name, go: () => selectState(st.id) })),
    ...cities.map((c) => ({ tipo: "Ciudad", cls: "lugar", label: `${c.name}, ${c.stateName}`, sub: `${fmt(c.pop)} hab.`, key: `${c.name} ${c.stateName}`, go: () => selectCity(c.id) })),
  ].map((r) => ({ ...r, n: norm(r.key), nl: norm(r.label) }));
  // Si coincide solo por un nombre alternativo, el resultado lo muestra: "También: Roberto Carlos Montoya Valdez"
  const altHit = (r, q) => { if (r.nl.includes(q)) return ""; for (const ids of altById) { const a = ids[1].find((n) => norm(n).includes(q)); if (a && r.key.includes(a)) return a; } return ""; };
  const sInput = d3.select("#search"), sList = d3.select("#search-results");
  let sHits = [], sSel = 0;
  function searchRender() {
    const q = norm(sInput.property("value").trim());
    sHits = q.length < 2 ? [] : searchIndex.filter((r) => r.n.includes(q))
      .sort((a, b) => (b.n.startsWith(q) - a.n.startsWith(q)) || 0).slice(0, 9);
    sSel = 0;
    sList.property("hidden", !q || q.length < 2).html(sHits.length ? sHits.map((r, i) => `<li role="option" data-i="${i}" class="${i === sSel ? "sel" : ""}">
      <span class="s-tag s-${r.cls}">${r.tipo}</span><span class="s-t">${esc(r.label)}${altHit(r, q) ? `<small class="s-alt">También: ${esc(altHit(r, q))}</small>` : ""}${r.sub ? `<small>${esc(r.sub)}</small>` : ""}</span></li>`).join("")
      : '<li class="s-empty">Sin resultados</li>');
    sInput.attr("aria-expanded", String(!sList.property("hidden")));
    sList.selectAll("li[data-i]").on("mousedown", function (e) { e.preventDefault(); choose(+this.dataset.i); });
  }
  function choose(i) {
    const r = sHits[i]; if (!r) return;
    sList.property("hidden", true); sInput.property("value", "").attr("aria-expanded", "false"); sInput.node().blur();
    if (layout.mode === "opinion") layout.setMode("casos", { fly: false, tab: false });
    r.go();
  }
  sInput.on("input", searchRender)
    .on("keydown", (e) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        sSel = (sSel + (e.key === "ArrowDown" ? 1 : -1) + sHits.length) % Math.max(1, sHits.length);
        sList.selectAll("li[data-i]").classed("sel", function () { return +this.dataset.i === sSel; }); e.preventDefault();
      } else if (e.key === "Enter") { choose(sSel); e.preventDefault(); }
      else if (e.key === "Escape") { sList.property("hidden", true); sInput.node().blur(); }
    })
    .on("blur", () => setTimeout(() => sList.property("hidden", true), 150))
    .on("focus", () => { if (sInput.property("value").trim().length >= 2) searchRender(); });
  sInput.on("click", (e) => e.stopPropagation());

  // ---------- Enlace propio por caso: #CE-03 abre el caso, #CD-46 el ciudadano, #MOB-1085556 una actividad del calendario ----------
  const openHash = () => {
    const id = decodeURIComponent(location.hash.slice(1));
    if (/^CE-/.test(id)) casosLayer.openById(id);
    else if (/^CD-/.test(id)) cdLayer.openById(id);
    else if (/^(DA|OM|CU)-/.test(id)) muLayer.openById(id);
    else if (/^(HRW|AI|ONU|CIDH|PHR)-\d/.test(id)) dhLayer.openById(id);
    else if (/^PA-\d/.test(id)) paLayer.openById(id);
    else if (/^N-\d/.test(id)) nwLayer.openById(id);
    else if (/^(MOB|M)-\d/.test(id)) ioLayer.openById(id);
  };
  if (location.hash) setTimeout(openHash, 50);
  window.addEventListener("hashchange", openHash);

  function drawCounties(stateId) {
    const data = stateId ? countiesByState.get(stateId) || [] : [];
    gCounties.selectAll("path").data(data, (d) => d.id).join("path")
      .attr("class", "county").attr("d", path)
      .classed("active", (d) => d.id === current.county)
      .on("click", (e, d) => { e.stopPropagation(); selectCounty(d.id); })
      .on("mousemove", (e, d) => showTip(e, `${d.properties.name} County`))
      .on("mouseleave", hideTip);
  }

  function visibleCities() {
    return cities.filter((c) =>
      (!current.state || c.stateId === current.state) &&
      (!current.county || c.countyId === current.county));
  }

  function drawCities() {
    gCities.selectAll("circle").data(visibleCities(), (d) => d.id).join("circle")
      .attr("class", "city")
      .attr("cx", (d) => d.x).attr("cy", (d) => d.y).attr("r", (d) => d.r / k)
      .classed("active", (d) => d.id === current.city)
      .on("click", (e, d) => { e.stopPropagation(); selectCity(d.id); })
      .on("mousemove", (e, d) => showTip(e, `<b>${d.name}</b>, ${d.stateName}<br>${fmt(d.pop)} hab.`))
      .on("mouseleave", hideTip);
    gCities.selectAll("circle.active").raise();
    drawLabels();
  }

  // Nombres de las ciudades más pobladas de la vista actual (cities ya va ordenado por población)
  function drawLabels() {
    const vis = visibleCities();
    const n = !current.state ? 12 : 10;
    const data = vis.slice(0, n);
    for (const c of vis) if (c.pinned && !data.includes(c)) data.push(c);
    const sel = current.city && cityById.get(current.city);
    if (sel && !data.includes(sel)) data.push(sel);
    gLabels.selectAll("text").data(data, (d) => d.id).join("text")
      .attr("y", (d) => d.y).attr("dy", "0.35em")
      .classed("active", (d) => d.id === current.city)
      .classed("pinned", (d) => d.pinned)
      .text((d) => d.name);
    styleLabels();
    declutterLabels();
  }

  // Oculta etiquetas que se solapan (prioridad: ciudad seleccionada, fijadas y luego población)
  function declutterLabels() {
    const placed = [];
    const nodes = gLabels.selectAll("text").nodes()
      .sort((a, b) => (b.__data__.id === current.city) - (a.__data__.id === current.city)
        || b.__data__.pinned - a.__data__.pinned || b.__data__.pop - a.__data__.pop);
    for (const n of nodes) {
      n.removeAttribute("visibility");
      const b = n.getBBox();
      const hit = placed.some((p) => b.x < p.x + p.width && b.x + b.width > p.x && b.y < p.y + p.height && b.y + b.height > p.y);
      if (hit) n.setAttribute("visibility", "hidden"); else placed.push(b);
    }
  }

  function updateStateStyles() {
    gStates.selectAll("path")
      .classed("active", (d) => d.id === current.state)
      .classed("dim", (d) => current.state && d.id !== current.state);
  }

  // ---------- Selectores ----------
  selState.selectAll("option.s").data(states).join("option")
    .attr("class", "s").attr("value", (d) => d.id).text((d) => d.properties.name);

  selState.on("change", function () { this.value ? selectState(this.value) : reset(); });
  selCounty.on("change", function () { this.value ? selectCounty(this.value) : selectState(current.state); });
  selCity.on("change", function () {
    if (this.value) selectCity(this.value);
    else current.county ? selectCounty(current.county) : selectState(current.state);
  });
  d3.select("#btn-reset").on("click", () => reset());

  function fillCountySelect() {
    const data = current.state
      ? [...(countiesByState.get(current.state) || [])].sort((a, b) => d3.ascending(a.properties.name, b.properties.name))
      : [];
    selCounty.property("disabled", !current.state);
    selCounty.selectAll("option").remove();
    selCounty.append("option").attr("value", "").text(current.state ? "— Todos los condados —" : "— Elige un estado —");
    selCounty.selectAll("option.c").data(data).join("option")
      .attr("class", "c").attr("value", (d) => d.id).text((d) => d.properties.name);
    selCounty.property("value", current.county || "");
  }

  function fillCitySelect() {
    const data = current.state ? visibleCities().slice().sort((a, b) => d3.ascending(a.name, b.name)) : [];
    selCity.property("disabled", !current.state || data.length === 0);
    selCity.selectAll("option").remove();
    const label = !current.state ? "— Elige un estado —" : data.length ? `— Todas (${data.length}) —` : "— Sin ciudades en la lista —";
    selCity.append("option").attr("value", "").text(label);
    selCity.selectAll("option.ci").data(data).join("option")
      .attr("class", "ci").attr("value", (d) => d.id).text((d) => `${d.name} (${fmt(d.pop)})`);
    selCity.property("value", current.city || "");
  }

  // ---------- Acciones ----------
  function selectState(id) {
    Object.assign(current, { state: id, county: null, city: null });
    ensureCityCounties(id);
    selState.property("value", id);
    updateStateStyles(); drawCounties(id); drawCities(); fillCountySelect(); fillCitySelect();
    zoomTo(path.bounds(stateById.get(id)));

    const st = stateById.get(id);
    const cs = visibleCities();
    info.html(`<h2>${st.properties.name}</h2>
      <div class="muted">FIPS ${id}</div>
      <div>${(countiesByState.get(id) || []).length} condados</div>
      <div>${cs.length} ciudades en la lista · ${fmt(d3.sum(cs, (c) => c.pop))} hab.</div>`);
  }

  function selectCounty(id) {
    const stateId = id.slice(0, 2);
    if (current.state !== stateId) selectState(stateId);
    Object.assign(current, { county: id, city: null });
    drawCounties(stateId); drawCities(); fillCountySelect(); fillCitySelect();
    zoomTo(path.bounds(countyById.get(id)), 0.6);

    const c = countyById.get(id);
    const cs = visibleCities();
    info.html(`<h2>${c.properties.name} County</h2>
      <div class="muted">${stateById.get(stateId).properties.name} · FIPS ${id}</div>
      <div>${cs.length} ciudades en la lista${cs.length ? ": " + cs.slice(0, 8).map((x) => x.name).join(", ") + (cs.length > 8 ? "…" : "") : ""}</div>`);
  }

  function selectCity(id) {
    const city = cityById.get(id);
    if (current.state !== city.stateId) selectState(city.stateId);
    current.city = id;
    drawCities(); fillCitySelect();
    zoomTo([[city.x - 12, city.y - 8], [city.x + 12, city.y + 8]]);

    const county = city.countyId && countyById.get(city.countyId);
    info.html(`<h2>${city.name}</h2>
      <div class="muted">${city.stateName}${county ? " · " + county.properties.name + " County" : ""}</div>
      <div>Población: ${fmt(city.pop)}</div>
      <div class="muted">${city.lat.toFixed(4)}, ${city.lon.toFixed(4)}</div>`);
  }

  function reset() {
    Object.assign(current, { state: null, county: null, city: null });
    if (iceLayer) iceLayer.close();
    if (casosLayer) casosLayer.close();
    if (cdLayer) cdLayer.close();
    if (ppLayer) ppLayer.close();
    if (muLayer) muLayer.close();
    selState.property("value", "");
    updateStateStyles(); drawCounties(null); drawCities(); fillCountySelect(); fillCitySelect();
    svg.transition().duration(750).call(zoom.transform, d3.zoomIdentity);
    info.html(`<h2>Estados Unidos</h2>
      <div>${states.length} estados/territorios · ${counties.length} condados · ${cities.length} ciudades</div>
      <p class="muted">Haz clic en un estado o usa los selectores. Rueda del ratón para zoom, arrastra para mover.</p>`);
  }

  function zoomTo([[x0, y0], [x1, y1]], pad = 0.85) {
    const scale = Math.min(60, pad / Math.max((x1 - x0) / W, (y1 - y0) / H));
    svg.transition().duration(750).call(
      zoom.transform,
      d3.zoomIdentity.translate(W / 2, H / 2).scale(scale).translate(-(x0 + x1) / 2, -(y0 + y1) / 2)
    );
  }

  reset();
}

// ---------- Tooltip ----------
function showTip(e, html) {
  const [x, y] = d3.pointer(e, document.getElementById("map-wrap"));
  tooltip.html(html).attr("hidden", null).style("left", x + 14 + "px").style("top", y + 14 + "px");
}
function hideTip() { tooltip.attr("hidden", true); }
