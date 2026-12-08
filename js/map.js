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
const tooltip = d3.select("#tooltip");
const info = d3.select("#info");

const selState = d3.select("#sel-state");
const selCounty = d3.select("#sel-county");
const selCity = d3.select("#sel-city");

const current = { state: null, county: null, city: null, ice: null };
let k = 1; // zoom actual
let onZoomEnd = null; // se define en init()

const zoom = d3.zoom()
  .scaleExtent([1, 60])
  .on("zoom", (e) => {
    k = e.transform.k;
    root.attr("transform", e.transform);
    gCities.selectAll("circle").attr("r", (d) => d.r / k);
    gIce.selectAll("path").attr("transform", iceTransform);
    styleLabels();
  })
  .on("end", (e) => onZoomEnd && onZoomEnd(e.transform));
svg.call(zoom);

Promise.all([
  d3.json("data/counties-10m.json"),
  d3.csv("data/us-cities.csv", d3.autoType),
  d3.image("data/relieve-usa.jpg"),
  d3.json("data/California_ICE_mapa.geojson"),
]).then(([us, citiesRaw, reliefImg, ice]) => init(us, citiesRaw, reliefImg, ice))
  .catch((err) => {
    info.html(`<p style="color:#b91c1c">Error cargando datos. ¿Abriste el mapa con el servidor local (<code>./servir.sh</code>)?<br>${err}</p>`);
  });

// ---------- Capa ICE (California) ----------
const ICE_LAYERS = {
  evento: { label: "Eventos ICE", symbol: d3.symbolCircle, size: 60 },
  grupo: { label: "Grupos de resistencia", symbol: d3.symbolDiamond, size: 80 },
};
const iceTransform = (d) => `translate(${d.x},${d.y}) scale(${(d.active ? 1.6 : 1) / k})`;

// Escapa texto del GeoJSON antes de meterlo en HTML
const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
const link = (url, text) => /^https?:\/\//i.test(url || "")
  ? `<a href="${esc(url)}" target="_blank" rel="noopener noreferrer">${esc(text || url)}</a>` : esc(text);
const row = (label, v) => v ? `<div class="ice-row"><span>${label}</span>${esc(v)}</div>` : "";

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

function init(us, citiesRaw, reliefImg, ice) {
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

  // ---------- Capa ICE ----------
  const iceData = ice.features
    .map((f, i) => {
      const p = projection(f.geometry.coordinates);
      const props = f.properties;
      return p && { key: String(i), capa: props.capa === "grupo" ? "grupo" : "evento", x: p[0], y: p[1], props, active: false };
    })
    .filter(Boolean);
  const iceByEventId = new Map(iceData.filter((d) => d.capa === "evento").map((d) => [d.props.id, d]));
  const iceVisible = { evento: true, grupo: true };

  // Casillas para mostrar/ocultar cada capa
  d3.select("#ice-toggles").selectAll("label").data(Object.keys(ICE_LAYERS)).join("label")
    .attr("class", (c) => `ice-toggle ice-${c}`)
    .html((c) => `<input type="checkbox" checked> <i></i>${ICE_LAYERS[c].label} (${iceData.filter((d) => d.capa === c).length})`)
    .select("input").on("change", function (e, c) { iceVisible[c] = this.checked; drawIce(); });

  function drawIce() {
    gIce.selectAll("path")
      .data(iceData.filter((d) => iceVisible[d.capa]), (d) => d.key)
      .join("path")
      .attr("class", (d) => `ice-mark ice-${d.capa}`)
      .attr("d", (d) => d3.symbol(ICE_LAYERS[d.capa].symbol, ICE_LAYERS[d.capa].size)())
      .classed("active", (d) => d.active)
      .attr("transform", iceTransform)
      .on("click", (e, d) => { e.stopPropagation(); selectIce(d); })
      .on("mousemove", (e, d) => showTip(e, d.capa === "grupo"
        ? `<b>${esc(d.props.nombre)}</b><br>${esc(d.props.tipo)}`
        : `<b>${esc(d.props.id)}</b> · ${esc(d.props.localidad)}<br>${esc(d.props.tipo)} · ${esc(d.props.fecha_inicio)}`))
      .on("mouseleave", hideTip);
    gIce.selectAll("path.active").raise();
  }

  function setActiveIce(d) {
    current.ice = d ? d.key : null;
    for (const x of iceData) x.active = x === d;
    drawIce();
  }

  function selectIce(d) {
    setActiveIce(d);
    const p = d.props;
    if (d.capa === "grupo") {
      const linked = String(p.eventos_vinculados || "").split(/[,;]\s*/).map((s) => s.trim()).filter(Boolean);
      info.html(`<div class="ice-card">
        <div class="ice-tag ice-grupo">Grupo de resistencia</div>
        <h2>${esc(p.nombre)}</h2>
        <div class="muted">${esc(p.tipo)} · ${esc(p.region)}</div>
        ${row("Área de acción", p.area_de_accion)}
        ${row("Desde", p.desde)}
        ${row("Actividad", p.actividad)}
        ${row("Contacto público", p.contacto_publico)}
        ${linked.length ? `<div class="ice-row"><span>Eventos vinculados</span>${linked.map((id) => iceByEventId.has(id)
          ? `<button class="ice-link" data-id="${esc(id)}">${esc(id)}</button>` : esc(id)).join(" ")}</div>` : ""}
        <div class="ice-row"><span>Fuente</span>${link(p.url, p.fuente)}</div>
      </div>`);
      info.selectAll("button.ice-link").on("click", function () {
        const ev = iceByEventId.get(this.dataset.id);
        if (!iceVisible.evento) { iceVisible.evento = true; d3.select("#ice-toggles .ice-evento input").property("checked", true); }
        selectIce(ev); zoomTo([[ev.x - 6, ev.y - 4], [ev.x + 6, ev.y + 4]]);
      });
    } else {
      const fechas = p.fecha_fin && p.fecha_fin !== p.fecha_inicio ? `${p.fecha_inicio} → ${p.fecha_fin}` : p.fecha_inicio;
      info.html(`<div class="ice-card">
        <div class="ice-tag ice-evento">${esc(p.tipo)}</div>
        <h2>${esc(p.localidad)} <span class="muted">${esc(p.id)}</span></h2>
        <div class="muted">${esc(fechas)} · Condado de ${esc(p.condado)} · ${esc(p.region)}</div>
        ${row("Lugar", p.lugar)}
        ${row("Dirección / referencia", p.direccion_o_referencia)}
        ${row("Descripción", p.descripcion)}
        ${row("Cifras", p.cifras)}
        ${row("Actor federal", p.actor_federal)}
        ${row("Grupos vinculados", p.grupos_resistencia_vinculados)}
        ${row("Verificación", p.estado_verificacion)}
        ${row("Precisión de la ubicación", p.precision_geo)}
        ${row("Notas", p.notas)}
        <div class="ice-row"><span>Fuentes</span>${link(p.url_1, p.fuente_1)}${p.fuente_2 || p.url_2 ? "<br>" + link(p.url_2, p.fuente_2) : ""}</div>
      </div>`);
    }
  }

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
    setActiveIce(null);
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
