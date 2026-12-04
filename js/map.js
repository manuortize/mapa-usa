// Mapa interactivo de EE. UU. — estados, condados y ciudades
// D3 v7 + topojson-client + us-atlas (proyección Albers USA)

const W = 975, H = 610;
const fmt = d3.format(",");

const svg = d3.select("#map").attr("viewBox", [0, 0, W, H]).attr("preserveAspectRatio", "xMidYMid meet");
const root = svg.append("g");
const gStates = root.append("g");
const gCounties = root.append("g");
const gBorders = root.append("g");
const gCities = root.append("g");
const tooltip = d3.select("#tooltip");
const info = d3.select("#info");

const selState = d3.select("#sel-state");
const selCounty = d3.select("#sel-county");
const selCity = d3.select("#sel-city");

const current = { state: null, county: null, city: null };
let k = 1; // zoom actual

const zoom = d3.zoom()
  .scaleExtent([1, 60])
  .on("zoom", (e) => {
    k = e.transform.k;
    root.attr("transform", e.transform);
    gCities.selectAll("circle").attr("r", (d) => d.r / k);
  });
svg.call(zoom);

Promise.all([
  d3.json("data/counties-10m.json"),
  d3.csv("data/us-cities.csv", d3.autoType),
]).then(([us, citiesRaw]) => init(us, citiesRaw))
  .catch((err) => {
    info.html(`<p style="color:#b91c1c">Error cargando datos. ¿Abriste el mapa con el servidor local (<code>./servir.sh</code>)?<br>${err}</p>`);
  });

function init(us, citiesRaw) {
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

  svg.on("click", () => reset());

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
