const DATA_PATH = "data/energy.csv";
const MAP_PATH = "https://unpkg.com/world-atlas@2.0.2/countries-110m.json";

const fields = {
  country: "Entity",
  year: "Year",
  renewableShare: "Renewable energy share in the total final energy consumption (%)",
  fossil: "Electricity from fossil fuels (TWh)",
  nuclear: "Electricity from nuclear (TWh)",
  renewableElec: "Electricity from renewables (TWh)",
  lowCarbon: "Low-carbon electricity (% electricity)",
  primaryEnergy: "Primary energy consumption per capita (kWh/person)",
  energyIntensity: "Energy intensity level of primary energy (MJ/$2017 PPP GDP)",
  co2: "Value_co2_emissions_kt_by_country",
  gdp: "gdp_per_capita",
  electricityAccess: "Access to electricity (% of population)",
  cleanFuel: "Access to clean fuels for cooking",
  financial: "Financial flows to developing countries (US $)",
  density: "Density\n(P/Km2)",
  landArea: "Land Area(Km2)",
  lat: "Latitude",
  lon: "Longitude"
};

let rawData = [];
let currentYear = 2000;
let currentRegion = "All";
let selectedCountry = "Brazil";
let zoomMode = false;
let isPlaying = false;
let timer = null;
let countriesGeo = [];
let trailZoom = null;

const colorScale = d3.scaleSequential(d3.interpolateYlGn).domain([0, 100]);
const regionColors = d3.scaleOrdinal()
  .domain(["Africa", "Americas", "Asia", "Europe", "Oceania", "Other"])
  .range(["#e76f51", "#f4a261", "#66d17a", "#6bb6ff", "#b58cff", "#b7b7b7"]);

const nameFixMap = new Map([
  ["United States of America", "United States"],
  ["Dem. Rep. Congo", "Democratic Republic of the Congo"],
  ["Congo", "Republic of Congo"],
  ["Dominican Rep.", "Dominican Republic"],
  ["Russia", "Russian Federation"],
  ["S. Sudan", "South Sudan"],
  ["Central African Rep.", "Central African Republic"],
  ["Côte d'Ivoire", "Cote d'Ivoire"],
  ["Bosnia and Herz.", "Bosnia and Herzegovina"],
  ["Eq. Guinea", "Equatorial Guinea"],
  ["eSwatini", "Eswatini"],
  ["Solomon Is.", "Solomon Islands"],
  ["W. Sahara", "Western Sahara"]
]);

function numberOrNull(v) {
  const n = +String(v ?? "").replace(/,/g, "");
  return Number.isFinite(n) ? n : null;
}

function fmt(v, digits = 1) {
  if (v === null || v === undefined || Number.isNaN(v)) return "N/A";
  if (Math.abs(v) >= 1_000_000) return d3.format(".2s")(v);
  if (Math.abs(v) >= 1000) return d3.format(",.0f")(v);
  return d3.format(`,.${digits}f`)(v);
}

function inferRegion(d) {
  const lat = numberOrNull(d[fields.lat]);
  const lon = numberOrNull(d[fields.lon]);
  const country = d[fields.country];
  const europe = new Set(["United Kingdom", "France", "Germany", "Italy", "Spain", "Portugal", "Netherlands", "Belgium", "Switzerland", "Austria", "Poland", "Sweden", "Norway", "Finland", "Denmark", "Ireland", "Greece", "Romania", "Ukraine", "Russian Federation", "Czechia", "Hungary"]);
  const oceania = new Set(["Australia", "New Zealand", "Fiji", "Papua New Guinea", "Samoa", "Tonga", "Vanuatu", "Solomon Islands"]);
  if (europe.has(country)) return "Europe";
  if (oceania.has(country)) return "Oceania";
  if (lat === null || lon === null) return "Other";
  if (lon < -25) return "Americas";
  if (lat < -10 && lon > 105) return "Oceania";
  if (lon > -25 && lon < 55 && lat < 37) return "Africa";
  if (lon > -25 && lon < 65 && lat >= 37) return "Europe";
  if (lon >= 55) return "Asia";
  return "Other";
}

function rowFor(country, year = currentYear) {
  return rawData.find(d => d.country === country && d.year === +year);
}

function yearData() {
  const term = d3.select("#country-search").property("value").trim().toLowerCase();
  return rawData.filter(d => d.year === currentYear)
    .filter(d => currentRegion === "All" || d.region === currentRegion)
    .filter(d => !term || d.country.toLowerCase().includes(term));
}

function tooltip(html, event) {
  const el = d3.select("#tooltip");
  el.html(html).classed("hidden", false);
  const node = el.node();
  let x = event.clientX + 16;
  let y = event.clientY + 16;
  if (x + node.offsetWidth > window.innerWidth) x = event.clientX - node.offsetWidth - 16;
  if (y + node.offsetHeight > window.innerHeight) y = event.clientY - node.offsetHeight - 16;
  el.style("left", x + "px").style("top", y + "px");
}
function hideTooltip() { d3.select("#tooltip").classed("hidden", true); }

Promise.all([d3.csv(DATA_PATH), d3.json(MAP_PATH)]).then(([csv, world]) => {
  rawData = csv.map(d => ({
    ...d,
    country: d[fields.country],
    year: +d[fields.year],
    region: inferRegion(d),
    renewableShare: numberOrNull(d[fields.renewableShare]),
    fossil: numberOrNull(d[fields.fossil]),
    nuclear: numberOrNull(d[fields.nuclear]),
    renewableElec: numberOrNull(d[fields.renewableElec]),
    lowCarbon: numberOrNull(d[fields.lowCarbon]),
    primaryEnergy: numberOrNull(d[fields.primaryEnergy]),
    energyIntensity: numberOrNull(d[fields.energyIntensity]),
    co2: numberOrNull(d[fields.co2]),
    gdp: numberOrNull(d[fields.gdp]),
    electricityAccess: numberOrNull(d[fields.electricityAccess]),
    cleanFuel: numberOrNull(d[fields.cleanFuel]),
    financial: numberOrNull(d[fields.financial]),
    density: numberOrNull(d[fields.density]),
    landArea: numberOrNull(d[fields.landArea]),
    lat: numberOrNull(d[fields.lat]),
    lon: numberOrNull(d[fields.lon])
  }));

  const years = d3.extent(rawData, d => d.year);
  d3.select("#year-slider").attr("min", years[0]).attr("max", years[1]).property("value", years[0]);
  currentYear = years[0];
  d3.select("#year-label").text(currentYear);

  countriesGeo = topojson.feature(world, world.objects.countries).features;
  buildControls();

  drawGlobe();
  drawLegend();
  drawGenerationMix();

  drawTrail();
  drawPieChart();

  drawScatter();
  drawDetail();
});

function buildControls() {
  d3.select("#year-slider").on("input", function() {
    stopPlay();
    currentYear = +this.value;
    updateAll();
  });
  d3.select("#play-button").on("click", function() {
    if (isPlaying) return stopPlay();
    isPlaying = true;
    d3.select(this).text("Pause ❚❚");
    timer = setInterval(() => {
      const slider = d3.select("#year-slider");
      const min = +slider.attr("min"), max = +slider.attr("max");
      currentYear = currentYear >= max ? min : currentYear + 1;
      slider.property("value", currentYear);
      updateAll();
    }, 900);
  });
  d3.select("#region-filter").on("change", function() { currentRegion = this.value; updateAll(); });
  d3.select("#country-search").on("input", updateAll);
  d3.select("#reset-trail-zoom").on("click", () => { trailZoom = null; drawTrail(); });
  d3.select("#close-zoom").on("click", () => {
    zoomMode = false;
    d3.select("#zoom-panel")
    .classed("hidden", true);
    updateAll();
  });
}
function stopPlay() {
  if (timer) clearInterval(timer);
  isPlaying = false;
  d3.select("#play-button").text("Play ▶");
}
function updateAll() {

  d3.select("#year-label")
    .text(currentYear);

  drawGlobe();

  drawGenerationMix();

  drawTrail();

  drawPieChart();

  drawScatter();

  drawDetail();

  if (zoomMode) {

    d3.select("#zoom-panel")
      .classed("hidden", false);

    drawCountryZoom();

  }
}

function drawGlobe() {
  const container = d3.select("#globe-chart");
  container.selectAll("*").remove();
  const box = container.node().getBoundingClientRect();
  const width = box.width;
  const height = box.height;
  const svg = container.append("svg").attr("width", width).attr("height", height);
  const projection = d3.geoNaturalEarth1().fitSize([width, height], {type: "Sphere"});
  const path = d3.geoPath(projection);
  const dataMap = new Map(rawData.filter(d => d.year === currentYear).map(d => [d.country, d]));

  svg.append("path")
    .datum({type: "Sphere"})
    .attr("fill", "rgba(255,255,255,0.035)")
    .attr("stroke", "rgba(255,255,255,0.18)")
    .attr("d", path);

  svg.append("g").selectAll("path")
    .data(countriesGeo)
    .join("path")
    .attr("class", "country")
    .attr("d", path)
    .attr("fill", d => {
      const name = nameFixMap.get(d.properties.name) || d.properties.name;
      const r = dataMap.get(name);
      return r?.renewableShare != null ? colorScale(r.renewableShare) : "#27333a";
    })
    .attr("stroke", "#0a1115")
    .attr("stroke-width", 0.45)
    .classed("selected", d => (nameFixMap.get(d.properties.name) || d.properties.name) === selectedCountry)
    .on("mousemove", function(event, d) {
      const name = nameFixMap.get(d.properties.name) || d.properties.name;
      const r = dataMap.get(name);
      tooltip(`<strong>${name}</strong> (${currentYear})<br/>Renewable share: ${fmt(r?.renewableShare, 2)}%<br/>Low-carbon electricity: ${fmt(r?.lowCarbon, 2)}%`, event);
    })
    .on("mouseout", hideTooltip)
    .on("click", (event, d) => {

      const name =
      nameFixMap.get(d.properties.name)
    || d.properties.name;

      if (dataMap.has(name)) {

      selectedCountry = name;

      zoomMode = true;

      d3.select("#zoom-panel")
        .classed("hidden", false);

      drawCountryZoom();

     document
        .querySelector("#zoom-panel")
        .scrollIntoView({
         behavior: "smooth"
         });
      }
    });
}

function drawLegend() {
  const svg = d3.select("#legend").append("svg").attr("width", "100%").attr("height", 42);
  const defs = svg.append("defs");
  const grad = defs.append("linearGradient").attr("id", "renewable-gradient");
  grad.append("stop").attr("offset", "0%").attr("stop-color", colorScale(0));
  grad.append("stop").attr("offset", "100%").attr("stop-color", colorScale(100));
  svg.append("text").attr("x", 0).attr("y", 12).attr("fill", "#a9b9b0").attr("font-size", 11).text("Renewable energy share");
  svg.append("rect").attr("x", 0).attr("y", 18).attr("width", 230).attr("height", 10).attr("rx", 5).attr("fill", "url(#renewable-gradient)");
  svg.append("text").attr("x", 0).attr("y", 40).attr("fill", "#a9b9b0").attr("font-size", 10).text("0%");
  svg.append("text").attr("x", 230).attr("y", 40).attr("text-anchor", "end").attr("fill", "#a9b9b0").attr("font-size", 10).text("100%");
}

function drawScatter() {
  const svg = d3.select("#scatter-chart");
  svg.selectAll("*").remove();
  const box = svg.node().getBoundingClientRect();
  const margin = {top: 14, right: 24, bottom: 52, left: 68};
  const width = box.width - margin.left - margin.right;
  const height = box.height - margin.top - margin.bottom;
  const g = svg.attr("viewBox", `0 0 ${box.width} ${box.height}`).append("g").attr("transform", `translate(${margin.left},${margin.top})`);
  const data = yearData().filter(d =>
  d.primaryEnergy != null &&
  d.gdp != null &&
  d.primaryEnergy > 0 &&
  d.gdp > 0);
  const x = d3.scaleLog().domain(d3.extent(rawData.filter(d => d.primaryEnergy > 0), d => d.primaryEnergy)).range([0, width]).nice();
  const y = d3.scaleLog().domain(d3.extent(rawData.filter(d => d.gdp > 0), d => d.gdp)).range([height, 0]).nice();
  const r = d3.scaleSqrt().domain(d3.extent(rawData.filter(d => d.co2 != null), d => d.co2)).range([4, 18]);

  g.append("g").attr("class", "grid").call(d3.axisLeft(y).tickSize(-width).tickFormat("")).select(".domain").remove();
  g.append("g").attr("class", "axis").attr("transform", `translate(0,${height})`).call(d3.axisBottom(x).ticks(6, ".1s"));
  g.append("g").attr("class", "axis").call(d3.axisLeft(y).ticks(6, ".1s"));
  g.append("text").attr("x", width/2).attr("y", height + 42).attr("fill", "#a9b9b0").attr("text-anchor", "middle").attr("font-size", 12).text("Primary energy consumption per capita (kWh/person)");
  g.append("text").attr("transform", "rotate(-90)").attr("x", -height/2).attr("y", -48).attr("fill", "#a9b9b0").attr("text-anchor", "middle").attr("font-size", 12).text("GDP per capita (US$)");

  g.selectAll("circle")
    .data(data, d => d.country)
    .join("circle")
    .attr("class", d => `dot ${d.country === selectedCountry ? "selected" : ""}`)
    .attr("cx", d => Number.isFinite(x(d.primaryEnergy)) ? x(d.primaryEnergy) : -999)
    .attr("cy", d => Number.isFinite(y(d.gdp)) ? y(d.gdp) : -999)
    .attr("r", d => r(d.co2 ?? 0))
    .attr("fill", d => regionColors(d.region))
    .attr("stroke", "rgba(0,0,0,0.65)")
    .on("mousemove", (event, d) => {
      tooltip(`<strong>${d.country}</strong> (${d.year})<br/>GDP per capita: $${fmt(d.gdp,0)}<br/>Energy per capita: ${fmt(d.primaryEnergy,0)} kWh<br/>CO₂: ${fmt(d.co2,0)} kt<br/>Electricity access: ${fmt(d.electricityAccess,1)}%`, event);
    })
    .on("mouseout", hideTooltip)
    .on("click", (event, d) => { selectedCountry = d.country; updateAll(); });

  const legend = g.append("g").attr("transform", `translate(${width - 115}, 10)`);
  regionColors.domain().forEach((reg, i) => {
    const row = legend.append("g").attr("transform", `translate(0, ${i * 18})`);
    row.append("circle").attr("r", 5).attr("fill", regionColors(reg));
    row.append("text").attr("x", 12).attr("y", 4).attr("fill", "#a9b9b0").attr("font-size", 11).text(reg);
  });
}

function computeTrailData() {
  const grouped = d3.rollups(
    rawData.filter(d =>
      d.gdp != null &&
      d.energyIntensity != null &&
      d.gdp > 0 &&
      d.energyIntensity > 0 &&
      d.region !== "Other"
    ),
    rows => ({
      gdpWeighted: d3.mean(rows, d => d.gdp),
      intensityWeighted: d3.mean(rows, d => d.energyIntensity),
      renewableElec: d3.sum(rows, d => d.renewableElec ?? 0),
      countries: rows.length
    }),
    d => d.region,
    d => d.year
  );

  return grouped
    .map(([region, years]) => ({
      region,
      values: years
        .map(([year, v]) => ({
          region,
          year: +year,
          ...v
        }))
        .filter(d =>
          Number.isFinite(d.gdpWeighted) &&
          Number.isFinite(d.intensityWeighted)
        )
        .sort((a, b) => a.year - b.year)
    }))
    .filter(d => d.values.length > 1);
}

function drawTrail() {
  const svg = d3.select("#trail-chart");
  svg.selectAll("*").remove();
  const box = svg.node().getBoundingClientRect();
  const margin = {top: 18, right: 132, bottom: 58, left: 76};
  const width = box.width - margin.left - margin.right;
  const height = box.height - margin.top - margin.bottom;
  const g = svg.attr("viewBox", `0 0 ${box.width} ${box.height}`).append("g").attr("transform", `translate(${margin.left},${margin.top})`);
  const trails = computeTrailData();
  const all = trails.flatMap(d => d.values);
  if (!all.length) return;

  const xDomain = trailZoom?.x ?? d3.extent(all, d => d.gdpWeighted);
  const yDomain = trailZoom?.y ?? d3.extent(all, d => d.intensityWeighted);
  const x = d3.scaleLinear().domain(xDomain).nice().range([0, width]);
  const y = d3.scaleLinear().domain(yDomain).nice().range([height, 0]);
  const size = d3.scaleSqrt().domain(d3.extent(all, d => d.renewableElec)).range([4, 13]);

  g.append("g").attr("class", "grid").call(d3.axisLeft(y).tickSize(-width).tickFormat("")).select(".domain").remove();
  g.append("g").attr("class", "grid").attr("transform", `translate(0,${height})`).call(d3.axisBottom(x).tickSize(-height).tickFormat("")).select(".domain").remove();
  g.append("g").attr("class", "axis").attr("transform", `translate(0,${height})`).call(d3.axisBottom(x).ticks(6, ",.0f"));
  g.append("g").attr("class", "axis").call(d3.axisLeft(y).ticks(6, ".2f"));
  g.append("text").attr("x", width / 2).attr("y", height + 42).attr("fill", "#a9b9b0").attr("text-anchor", "middle").attr("font-size", 12).text("Weighted GDP per capita (US$)");
  g.append("text").attr("transform", "rotate(-90)").attr("x", -height / 2).attr("y", -52).attr("fill", "#a9b9b0").attr("text-anchor", "middle").attr("font-size", 12).text("Weighted energy intensity (MJ/$2017 PPP GDP)");

  const line = d3.line()
    .defined(d => x(d.gdpWeighted) >= -80 && x(d.gdpWeighted) <= width + 80 && y(d.intensityWeighted) >= -80 && y(d.intensityWeighted) <= height + 80)
    .x(d => x(d.gdpWeighted))
    .y(d => y(d.intensityWeighted))
    .curve(d3.curveCatmullRom.alpha(0.5));

  g.selectAll("path.trail-line")
    .data(trails, d => d.region)
    .join("path")
    .attr("class", d => `trail-line ${currentRegion !== "All" && d.region !== currentRegion ? "dimmed" : ""}`)
    .attr("d", d => line(d.values))
    .attr("stroke", d => regionColors(d.region));

  g.selectAll("circle.trail-point")
    .data(all.filter(d => x(d.gdpWeighted) >= 0 && x(d.gdpWeighted) <= width && y(d.intensityWeighted) >= 0 && y(d.intensityWeighted) <= height), d => d.region + d.year)
    .join("circle")
    .attr("class", d => `trail-point ${d.year === currentYear ? "trail-current" : ""}`)
    .attr("cx", d => x(d.gdpWeighted))
    .attr("cy", d => y(d.intensityWeighted))
    .attr("r", d => d.year === currentYear ? size(d.renewableElec) + 2 : 3.5)
    .attr("fill", d => regionColors(d.region))
    .attr("opacity", d => currentRegion === "All" || d.region === currentRegion ? 0.88 : 0.22)
    .on("mousemove", (event, d) => {
      tooltip(`<strong>${d.region}</strong> (${d.year})<br/>Weighted GDP per capita: $${fmt(d.gdpWeighted,0)}<br/>Weighted energy intensity: ${fmt(d.intensityWeighted,2)} MJ/$<br/>Renewable electricity: ${fmt(d.renewableElec,1)} TWh<br/>Countries included: ${d.countries}`, event);
    })
    .on("mouseout", hideTooltip)
    .on("click", (event, d) => { currentRegion = d.region; d3.select("#region-filter").property("value", d.region); updateAll(); });

  trails.forEach(t => {
    const last = t.values[t.values.length - 1];
    if (x(last.gdpWeighted) < 0 || x(last.gdpWeighted) > width || y(last.intensityWeighted) < 0 || y(last.intensityWeighted) > height) return;
    g.append("text")
      .attr("class", "trail-label")
      .attr("x", x(last.gdpWeighted) + 8)
      .attr("y", y(last.intensityWeighted) + 4)
      .attr("fill", regionColors(t.region))
      .text(t.region);
  });

  const brush = d3.brush()
    .extent([[0, 0], [width, height]])
    .on("end", ({selection}) => {
      if (!selection) return;
      const [[x0, y0], [x1, y1]] = selection;
      if (Math.abs(x1 - x0) < 12 || Math.abs(y1 - y0) < 12) return;
      trailZoom = {x: [x.invert(x0), x.invert(x1)], y: [y.invert(y1), y.invert(y0)]};
      drawTrail();
    });
  g.append("g").attr("class", "brush").call(brush);

  const explanation = trailZoom ? "Zoomed view · click Reset Trail Zoom to return" : "Brush-drag to zoom into pivot points";
  g.append("text").attr("x", width).attr("y", 12).attr("text-anchor", "end").attr("fill", "#d8b26e").attr("font-size", 12).text(explanation);
}

function drawDetail() {
  const d = rowFor(selectedCountry, currentYear) || yearData()[0];
  if (!d) return;
  selectedCountry = d.country;
  d3.select("#selected-country-label").text(`${d.country} · ${currentYear}`);
  const cards = [
    ["GDP per capita", `$${fmt(d.gdp, 0)}`],
    ["Renewable share", `${fmt(d.renewableShare, 1)}%`],
    ["Low-carbon electricity", `${fmt(d.lowCarbon, 1)}%`],
    ["CO₂ emissions", `${fmt(d.co2, 0)} kt`]
  ];
  d3.select("#summary-cards").selectAll(".summary-card")
    .data(cards)
    .join("div")
    .attr("class", "summary-card")
    .html(c => `<small>${c[0]}</small><strong>${c[1]}</strong>`);

  drawBullet(d);
}

function drawBullet(d) {
  const svg = d3.select("#bullet-chart");
  svg.selectAll("*").remove();
  const box = svg.node().getBoundingClientRect();
  const margin = {top: 18, right: 55, bottom: 18, left: 175};
  const width = box.width - margin.left - margin.right;
  const g = svg.attr("viewBox", `0 0 ${box.width} ${box.height}`).append("g").attr("transform", `translate(${margin.left},${margin.top})`);
  const metrics = [
    {label: "Energy intensity", key: "energyIntensity", unit: "MJ/$", inverse: true},
    {label: "CO₂ emissions", key: "co2", unit: "kt", inverse: false},
    {label: "Financial flows", key: "financial", unit: "US$", inverse: false}
  ];
  const yearRows = rawData.filter(r => r.year === currentYear);
  const rows = metrics.map(m => {
    const values = yearRows.map(r => r[m.key]).filter(v => v != null);
    const min = d3.min(values) ?? 0;
    const max = d3.max(values) ?? 1;
    const avg = d3.mean(values) ?? 0;
    const value = d[m.key];
    const score = value == null || max === min ? null : (value - min) / (max - min) * 100;
    const avgScore = max === min ? 0 : (avg - min) / (max - min) * 100;
    return {...m, value, avg, score, avgScore};
  });
  const x = d3.scaleLinear().domain([0, 100]).range([0, width]);
  const y = d3.scaleBand().domain(rows.map(r => r.label)).range([0, 170]).padding(0.35);

  g.append("g").selectAll("rect.bg")
    .data(rows)
    .join("rect")
    .attr("x", 0).attr("y", r => y(r.label)).attr("width", width).attr("height", y.bandwidth())
    .attr("fill", "rgba(255,255,255,0.10)").attr("rx", 6);

  g.append("g").selectAll("rect.val")
    .data(rows)
    .join("rect")
    .attr("x", 0).attr("y", r => y(r.label)).attr("width", r => r.score == null ? 0 : x(r.score)).attr("height", y.bandwidth())
    .attr("fill", r => r.inverse ? "#6bb6ff" : "#66d17a").attr("rx", 6);

  g.append("g").selectAll("line.avg")
    .data(rows)
    .join("line")
    .attr("x1", r => x(r.avgScore)).attr("x2", r => x(r.avgScore)).attr("y1", r => y(r.label) - 5).attr("y2", r => y(r.label) + y.bandwidth() + 5)
    .attr("stroke", "#ffd166").attr("stroke-width", 2);

  g.append("g").selectAll("text.lab")
    .data(rows)
    .join("text")
    .attr("x", -14).attr("y", r => y(r.label) + y.bandwidth()/2 + 4).attr("text-anchor", "end")
    .attr("fill", "#eef6f0").attr("font-size", 13).text(r => r.label);

  g.append("g").selectAll("text.val")
    .data(rows)
    .join("text")
    .attr("x", width + 10).attr("y", r => y(r.label) + y.bandwidth()/2 + 4)
    .attr("fill", "#a9b9b0").attr("font-size", 12)
    .text(r => `${fmt(r.value, 1)} ${r.unit}`);

  g.append("g").attr("class", "axis").attr("transform", `translate(0, 178)`).call(d3.axisBottom(x).ticks(5).tickFormat(d => d + "%"));
  g.append("text").attr("x", width).attr("y", 8).attr("text-anchor", "end").attr("fill", "#ffd166").attr("font-size", 11).text("yellow line = global average");
}

function drawGenerationMix() {
  const svg = d3.select("#generation-mix-chart");

  if (svg.empty()) return;

  svg.selectAll("*").remove();

  const box = svg.node().getBoundingClientRect();
  const width = box.width;
  const height = box.height;

  svg.attr("viewBox", `0 0 ${width} ${height}`);

  const margin = { top: 20, right: 20, bottom: 40, left: 60 };
  const innerW = width - margin.left - margin.right;
  const innerH = height - margin.top - margin.bottom;

  const g = svg.append("g")
    .attr("transform", `translate(${margin.left},${margin.top})`);

  const years = d3.groups(rawData, d => d.year)
    .map(([year, rows]) => ({
      year: +year,
      fossil: d3.sum(rows, d => d.fossil || 0),
      nuclear: d3.sum(rows, d => d.nuclear || 0),
      renewable: d3.sum(rows, d => d.renewableElec || 0)
    }))
    .sort((a, b) => a.year - b.year);

  const stack = d3.stack()
    .keys(["fossil", "nuclear", "renewable"]);

  const series = stack(years);

  const x = d3.scaleLinear()
    .domain(d3.extent(years, d => d.year))
    .range([0, innerW]);

  const y = d3.scaleLinear()
    .domain([0, d3.max(series[series.length - 1], d => d[1])])
    .nice()
    .range([innerH, 0]);

  const color = d3.scaleOrdinal()
    .domain(["fossil", "nuclear", "renewable"])
    .range(["#777", "#4f83ff", "#66d17a"]);

  const area = d3.area()
    .x(d => x(d.data.year))
    .y0(d => y(d[0]))
    .y1(d => y(d[1]));

  g.selectAll("path.area")
    .data(series)
    .join("path")
    .attr("fill", d => color(d.key))
    .attr("opacity", 0.8)
    .attr("d", area);

  g.append("g")
    .attr("transform", `translate(0,${innerH})`)
    .call(d3.axisBottom(x).tickFormat(d3.format("d")));

  g.append("g")
    .call(d3.axisLeft(y));

  const legend = g.append("g")
    .attr("transform", `translate(${innerW - 120},10)`);

  ["fossil", "nuclear", "renewable"].forEach((k, i) => {
    legend.append("rect")
      .attr("x", 0)
      .attr("y", i * 18)
      .attr("width", 12)
      .attr("height", 12)
      .attr("fill", color(k));

    legend.append("text")
      .attr("x", 18)
      .attr("y", i * 18 + 10)
      .attr("fill", "white")
      .style("font-size", "11px")
      .text(k);
  });
}

function drawPieChart() {
  const svg = d3.select("#pie-chart");

  if (svg.empty()) return;

  svg.selectAll("*").remove();

  const box = svg.node().getBoundingClientRect();
  const width = box.width;
  const height = box.height;

  svg.attr("viewBox", `0 0 ${width} ${height}`);

  const radius = Math.min(width, height) / 3;

  const regionRows = rawData.filter(d =>
    d.year === currentYear &&
    (currentRegion === "All" || d.region === currentRegion)
  );

  const pieData = [
    {
      label: "Fossil",
      value: d3.sum(regionRows, d => d.fossil || 0)
    },
    {
      label: "Nuclear",
      value: d3.sum(regionRows, d => d.nuclear || 0)
    },
    {
      label: "Renewable",
      value: d3.sum(regionRows, d => d.renewableElec || 0)
    }
  ];

  const color = d3.scaleOrdinal()
    .domain(["Fossil", "Nuclear", "Renewable"])
    .range(["#777", "#4f83ff", "#66d17a"]);

  const g = svg.append("g")
    .attr("transform", `translate(${width / 2},${height / 2})`);

  const pie = d3.pie()
    .value(d => d.value);

  const arc = d3.arc()
    .innerRadius(0)
    .outerRadius(radius);

  g.selectAll("path")
    .data(pie(pieData))
    .join("path")
    .attr("d", arc)
    .attr("fill", d => color(d.data.label))
    .attr("stroke", "#111");

  g.selectAll("text")
    .data(pie(pieData))
    .join("text")
    .attr("transform", d => `translate(${arc.centroid(d)})`)
    .attr("text-anchor", "middle")
    .attr("fill", "white")
    .style("font-size", "10px")
    .text(d => d.data.label);
}

function drawCountryZoom() {
  const d = rowFor(selectedCountry, currentYear);
  if (!d) return;

  d3.select("#zoom-title").text(`Country Zoom-in · ${selectedCountry} · ${currentYear}`);

  const cards = [
    ["GDP per capita", `$${fmt(d.gdp, 0)}`],
    ["Renewable share", `${fmt(d.renewableShare, 1)}%`],
    ["Low-carbon electricity", `${fmt(d.lowCarbon, 1)}%`],
    ["CO₂ emissions", `${fmt(d.co2, 0)} kt`]
  ];

  d3.select("#zoom-summary")
    .selectAll(".summary-card")
    .data(cards)
    .join("div")
    .attr("class", "summary-card")
    .html(c => `<small>${c[0]}</small><strong>${c[1]}</strong>`);

  drawCountryMix(d);
  drawCountryTrend();
}

function drawCountryMix(d) {
  const svg = d3.select("#country-mix-chart");
  svg.selectAll("*").remove();

  const box = svg.node().getBoundingClientRect();
  const width = box.width;
  const height = box.height;

  svg.attr("viewBox", `0 0 ${width} ${height}`);

  const data = [
    { label: "Fossil", value: d.fossil || 0 },
    { label: "Nuclear", value: d.nuclear || 0 },
    { label: "Renewable", value: d.renewableElec || 0 }
  ];

  const total = d3.sum(data, d => d.value);

  if (total === 0) {
    svg.append("text")
      .attr("x", 20)
      .attr("y", 40)
      .attr("fill", "#a9b9b0")
      .text("No electricity mix data available");
    return;
  }

  const x = d3.scaleLinear()
    .domain([0, total])
    .range([0, width - 140]);

  const g = svg.append("g")
    .attr("transform", "translate(90,60)");

  let start = 0;

  const colors = {
    Fossil: "#777",
    Nuclear: "#4f83ff",
    Renewable: "#66d17a"
  };

  data.forEach(item => {
    g.append("rect")
      .attr("x", x(start))
      .attr("y", 0)
      .attr("width", x(item.value))
      .attr("height", 38)
      .attr("fill", colors[item.label]);

    g.append("text")
      .attr("x", x(start) + 6)
      .attr("y", 25)
      .attr("fill", "white")
      .style("font-size", "11px")
      .text(item.label);

    start += item.value;
  });

  svg.append("text")
    .attr("x", 18)
    .attr("y", 84)
    .attr("fill", "#a9b9b0")
    .style("font-size", "13px")
    .text("Energy Mix");
}

function drawCountryTrend() {
  const svg = d3.select("#country-trend-chart");
  svg.selectAll("*").remove();

  const box = svg.node().getBoundingClientRect();
  const width = box.width;
  const height = box.height;

  svg.attr("viewBox", `0 0 ${width} ${height}`);

  const margin = { top: 18, right: 30, bottom: 34, left: 54 };
  const innerW = width - margin.left - margin.right;
  const innerH = height - margin.top - margin.bottom;

  const data = rawData
    .filter(d => d.country === selectedCountry && d.renewableShare != null)
    .sort((a, b) => a.year - b.year);

  if (data.length === 0) {
    svg.append("text")
      .attr("x", 20)
      .attr("y", 40)
      .attr("fill", "#a9b9b0")
      .text("No renewable trend data available");
    return;
  }

  const x = d3.scaleLinear()
    .domain(d3.extent(data, d => d.year))
    .range([0, innerW]);

  const y = d3.scaleLinear()
    .domain([0, d3.max(data, d => d.renewableShare)])
    .nice()
    .range([innerH, 0]);

  const g = svg.append("g")
    .attr("transform", `translate(${margin.left},${margin.top})`);

  g.append("g")
    .attr("transform", `translate(0,${innerH})`)
    .call(d3.axisBottom(x).tickFormat(d3.format("d")));

  g.append("g")
    .call(d3.axisLeft(y));

  const line = d3.line()
    .x(d => x(d.year))
    .y(d => y(d.renewableShare));

  g.append("path")
    .datum(data)
    .attr("fill", "none")
    .attr("stroke", "#66d17a")
    .attr("stroke-width", 2.5)
    .attr("d", line);

  g.append("text")
    .attr("x", innerW)
    .attr("y", 10)
    .attr("text-anchor", "end")
    .attr("fill", "#a9b9b0")
    .style("font-size", "12px")
    .text("Renewable share trend");
}

window.addEventListener("resize", () => updateAll());
