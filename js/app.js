const COLS = {
  country: "Entity",
  year: "Year",
  access: "Access to electricity (% of population)",
  cleanCooking: "Access to clean fuels for cooking",
  renewCap: "Renewable-electricity-generating-capacity-per-capita",
  flows: "Financial flows to developing countries (US $)",
  renewShare: "Renewable energy share in the total final energy consumption (%)",
  fossil: "Electricity from fossil fuels (TWh)",
  nuclear: "Electricity from nuclear (TWh)",
  renewable: "Electricity from renewables (TWh)",
  lowCarbon: "Low-carbon electricity (% electricity)",
  energyPerCap: "Primary energy consumption per capita (kWh/person)",
  energyIntensity: "Energy intensity level of primary energy (MJ/$2017 PPP GDP)",
  co2: "Value_co2_emissions_kt_by_country",
  renewEquivalent: "Renewables (% equivalent primary energy)",
  gdpGrowth: "gdp_growth",
  gdpPerCap: "gdp_per_capita",
  density: "Density\\n(P/Km2)",
  land: "Land Area(Km2)",
  lat: "Latitude",
  lon: "Longitude"
};

const METRICS = {
  access: { label: "Electricity access", col: COLS.access, suffix: "%", goodHigh: true, domain: [0, 50, 100] },
  cleanCooking: { label: "Clean cooking access", col: COLS.cleanCooking, suffix: "%", goodHigh: true, domain: [0, 50, 100] },
  lowCarbon: { label: "Low-carbon electricity", col: COLS.lowCarbon, suffix: "%", goodHigh: true, domain: [0, 50, 100] },
  co2: { label: "CO₂ emissions", col: COLS.co2, suffix: " kt", goodHigh: false, log: true },
  energyIntensity: { label: "Energy intensity", col: COLS.energyIntensity, suffix: " MJ/$", goodHigh: false, domain: [0, 7.5, 15] },
  renewCap: { label: "Renewable capacity / capita", col: COLS.renewCap, suffix: " W/person", goodHigh: true, log: true }
};

const state = {
  data: [],
  byCountry: new Map(),
  selectedYear: 2020,
  selectedMetric: "access",
  selectedCountry: "India",
  rankMetric: "lowCarbonDelta",
  scene: "overview",
  globeRotation: [0, -15, 0],
  worldMap: null,
  compareCountries: ["India", "Germany", "Afghanistan"],
  diagnosisFilter: "All",
  playingYears: false,
  playTimer: null,
  brushedCountries: new Set()
};

const fmt = d3.format(",.1f");
const fmt0 = d3.format(",.0f");
const pct = v => valid(v) ? `${fmt(v)}%` : "n/a";
const compact = d3.format(".2s");
const valid = v => v !== null && v !== undefined && !Number.isNaN(v);
const tooltip = d3.select("#tooltip");
const WORLD_GEOJSON_URL = "https://raw.githubusercontent.com/holtzy/D3-graph-gallery/master/DATA/world.geojson";

const paletteGood = d3.scaleThreshold()
  .domain([20, 40, 60, 80])
  .range(["#8b5cf6", "#ef4444", "#facc15", "#06b6d4", "#22c55e"]);
const paletteRisk = d3.scaleThreshold()
  .domain([20, 40, 60, 80])
  .range(["#22c55e", "#06b6d4", "#facc15", "#f97316", "#ef4444"]);
const paletteRenew = d3.scaleThreshold()
  .domain([20, 40, 60, 80])
  .range(["#8b5cf6", "#2563eb", "#06b6d4", "#22c55e", "#facc15"]);
const paletteAccessCategory = v => !valid(v) ? "#94a3b8" : v < 50 ? "#e11d48" : v < 80 ? "#f97316" : v < 98 ? "#06b6d4" : "#a3e635";
const diagnosisColors = {
  "Green leader": "#6ee7a8",
  "Transition opportunity": "#8de6d6",
  "Access gap": "#ffd166",
  "Efficiency warning": "#f7a072",
  "Carbon-heavy developed": "#ff6b6b",
  "Data insufficient": "#93a4c5"
};

// Fallback land shapes are used only if the real country-boundary GeoJSON cannot be loaded.
const LAND = {
  type: "FeatureCollection",
  features: [
    { type: "Feature", properties: { name: "North America" }, geometry: { type: "Polygon", coordinates: [[[-168, 15], [-150, 58], [-115, 72], [-70, 57], [-52, 25], [-82, 8], [-105, 15], [-130, 23], [-168, 15]]] } },
    { type: "Feature", properties: { name: "South America" }, geometry: { type: "Polygon", coordinates: [[[-82, 12], [-50, 8], [-35, -20], [-53, -56], [-73, -42], [-79, -12], [-82, 12]]] } },
    { type: "Feature", properties: { name: "Eurasia" }, geometry: { type: "Polygon", coordinates: [[[-12, 36], [10, 62], [55, 70], [120, 62], [155, 42], [135, 10], [92, 6], [65, 24], [32, 8], [5, 28], [-12, 36]]] } },
    { type: "Feature", properties: { name: "Africa" }, geometry: { type: "Polygon", coordinates: [[[-18, 34], [18, 35], [42, 12], [34, -32], [18, -35], [-5, -20], [-17, 5], [-18, 34]]] } },
    { type: "Feature", properties: { name: "Australia" }, geometry: { type: "Polygon", coordinates: [[[112, -12], [154, -18], [147, -42], [116, -39], [108, -24], [112, -12]]] } },
    { type: "Feature", properties: { name: "Greenland" }, geometry: { type: "Polygon", coordinates: [[[-52, 60], [-30, 72], [-42, 82], [-68, 78], [-72, 64], [-52, 60]]] } }
  ]
};

function numberish(value) {
  if (value === "" || value === null || value === undefined) return null;
  const n = +String(value).replace(/,/g, "");
  return Number.isFinite(n) ? n : null;
}
function cleanRow(d) {
  const out = { ...d };
  Object.values(COLS).forEach(col => { if (col && col !== COLS.country) out[col] = numberish(d[col]); });
  out[COLS.year] = +d[COLS.year];
  return out;
}

function completeRowForCountry(country, targetYear = state.selectedYear) {
  const rows = state.byCountry.get(country) || [];
  if (!rows.length) return null;
  const base = rows.find(d => d[COLS.year] === targetYear) || rows.filter(d => d[COLS.year] <= targetYear).at(-1) || rows.at(-1);
  const out = { ...base, __sourceYears: {}, __fallbackCols: new Set() };
  [COLS.co2, COLS.energyIntensity].forEach(col => {
    if (valid(out[col])) {
      out.__sourceYears[col] = out[COLS.year];
    } else {
      const fallback = rows.filter(r => r[COLS.year] <= targetYear && valid(r[col])).at(-1);
      if (fallback) {
        out[col] = fallback[col];
        out.__sourceYears[col] = fallback[COLS.year];
        out.__fallbackCols.add(col);
      }
    }
  });
  return out;
}
function latestForCountry(country) { return completeRowForCountry(country, state.selectedYear); }
function rowsForYear() {
  return Array.from(state.byCountry.keys())
    .map(country => completeRowForCountry(country, state.selectedYear))
    .filter(d => d && valid(d[COLS.lat]) && valid(d[COLS.lon]));
}
function delta(country, col, startYear = 2000, endYear = 2020) {
  const rows = state.byCountry.get(country) || [];
  const a = rows.find(d => d[COLS.year] === startYear);
  const b = rows.find(d => d[COLS.year] === endYear) || rows.at(-1);
  if (!a || !b || !valid(a[col]) || !valid(b[col])) return null;
  return b[col] - a[col];
}
function dataYearNote(d, col) {
  if (!d || !d.__sourceYears || !d.__sourceYears[col]) return "";
  return d.__sourceYears[col] === state.selectedYear ? `${state.selectedYear}` : `${d.__sourceYears[col]} latest available`;
}

function populationValue(d) {
  if (!d) return null;

  // Dataset has no direct Population column.
  // Use estimated population = Density × Land Area.
  // Important: the density column name in the CSV is the literal string "Density\n(P/Km2)".
  if (valid(d[COLS.density]) && valid(d[COLS.land])) {
    const p = d[COLS.density] * d[COLS.land];
    return Number.isFinite(p) && p > 0 ? p : null;
  }

  return null;
}

function countryPopulationValue(country) {
  const rows = state.byCountry.get(country) || [];
  if (!rows.length) return null;
  const usable = rows
    .filter(r => valid(populationValue(r)))
    .sort((a, b) => d3.descending(a[COLS.year], b[COLS.year]));
  return usable.length ? populationValue(usable[0]) : null;
}

function rowPopulationValue(d) {
  if (!d) return null;
  return countryPopulationValue(d[COLS.country]) ?? populationValue(d);
}
function formatPopulation(d) {
  const p = rowPopulationValue(d);
  return valid(p) ? `${compact(p)} people` : "n/a";
}

function populationSizeScale() {
  // Very visible population classes based on estimated population.
  // Because values are estimated from Density × Land Area, we use broad human-readable thresholds.
  return function(pop) {
    if (!Number.isFinite(pop) || pop <= 0) return 4;
    if (pop < 1_000_000) return 5;          // < 1M
    if (pop < 5_000_000) return 8;          // 1M–5M
    if (pop < 20_000_000) return 10;        // 5M–20M
    if (pop < 75_000_000) return 12;        // 20M–75M
    if (pop < 200_000_000) return 14;       // 75M–200M
    if (pop < 600_000_000) return 16;       // 200M–600M
    return 18;                              // > 600M
  };
}

function populationClassName(d) {
  const pop = rowPopulationValue(d);
  if (!Number.isFinite(pop) || pop <= 0) return "pop-size-unknown";
  if (pop < 1_000_000) return "pop-size-1";
  if (pop < 5_000_000) return "pop-size-2";
  if (pop < 20_000_000) return "pop-size-3";
  if (pop < 75_000_000) return "pop-size-4";
  if (pop < 200_000_000) return "pop-size-5";
  if (pop < 600_000_000) return "pop-size-6";
  return "pop-size-7";
}

function globePopulationRadius(d) {
  const s = populationSizeScale();
  const base = s(rowPopulationValue(d));
  return base + (d && d[COLS.country] === state.selectedCountry ? 3 : 0);
}

function globeSortedRows(rows) {
  return rows.slice().sort((a, b) => d3.ascending(rowPopulationValue(a) || 0, rowPopulationValue(b) || 0));
}


function addCompareCountry(country = state.selectedCountry) {
  if (!country || !state.byCountry.has(country)) return;
  if (!state.compareCountries.includes(country)) state.compareCountries.push(country);
  if (state.compareCountries.length > 5) state.compareCountries.shift();
  updateCompareBasket();
  drawTimeline();
}
function updateCompareBasket() {
  const box = d3.select("#compareBasket");
  if (box.empty()) return;
  box.selectAll("span")
    .data(state.compareCountries, d => d)
    .join(
      enter => enter.append("span").text(d => d),
      update => update.text(d => d),
      exit => exit.remove()
    );
}

function updateMainGlobeSmooth() {
  const svg = d3.select("#mainGlobe");
  if (svg.empty() || svg.selectAll("circle.dot").empty()) {
    updateMainGlobe();
    return;
  }

  const rows = rowsForYear();
  const metric = METRICS[state.selectedMetric];
  const rect = svg.node().getBoundingClientRect();
  const w = rect.width || 780, h = rect.height || 560;
  const projection = d3.geoOrthographic()
    .scale(Math.min(w, h) * .43)
    .translate([w / 2, h / 2])
    .rotate(state.globeRotation);

  const scales = metricScale(rows, metric);
  const valueForScale = d => metric.log ? Math.log10((d[metric.col] || 0) + 1) : d[metric.col];
  const popScale = populationSizeScale();

  const popSize = populationSizeScale();

  svg.selectAll("circle.dot")
    .data(globeSortedRows(rows), d => d[COLS.country])
    .join(
      enter => enter.append("circle")
        .attr("class", d => `dot ${populationClassName(d)} ${d[COLS.country] === state.selectedCountry ? "selected-stroke" : ""}`)
        .attr("cx", d => projection([d[COLS.lon], d[COLS.lat]])?.[0])
        .attr("cy", d => projection([d[COLS.lon], d[COLS.lat]])?.[1])
        .attr("r", 0)
        .attr("fill-opacity", .7)
        .attr("stroke", "rgba(255,255,255,.95)")
        .on("mousemove", (event, d) => showTip(event, `<b>${d[COLS.country]}</b><br>${metric.label}: ${formatMetric(d[metric.col], state.selectedMetric)}<br>Estimated population: ${formatPopulation(d)}<br>Population class: ${populationClassName(d).replace("pop-size-", "")}`))
        .on("mouseleave", hideTip)
        .on("click", (_, d) => selectCountry(d[COLS.country])),
      update => update,
      exit => exit.transition().duration(300).attr("r", 0).remove()
    )
    .attr("class", d => `dot ${populationClassName(d)} ${d[COLS.country] === state.selectedCountry ? "selected-stroke" : ""}`)
    .transition()
    .duration(650)
    .ease(d3.easeCubicOut)
    .attr("cx", d => projection([d[COLS.lon], d[COLS.lat]])?.[0])
    .attr("cy", d => projection([d[COLS.lon], d[COLS.lat]])?.[1])
    .attr("r", d => globePopulationRadius(d))
    .attr("fill", d => valid(d[metric.col]) ? colorForMetric(metric, scales.norm(valueForScale(d))) : "#7c879e")
    .attr("fill-opacity", d => d[COLS.country] === state.selectedCountry ? 1 : .92)
    .attr("stroke", d => d[COLS.country] === state.selectedCountry ? "#ffffff" : "rgba(255,255,255,.95)")
    .attr("stroke-width", d => d[COLS.country] === state.selectedCountry ? 2.8 : 1.1)
    .attr("display", d => d3.geoDistance([d[COLS.lon], d[COLS.lat]], [-projection.rotate()[0], -projection.rotate()[1]]) > Math.PI / 2 ? "none" : null);

  updateLegend();
}

function updateCountryPanelSmooth() {
  const d = latestForCountry(state.selectedCountry);
  const diag = diagnosisFor(d);
  d3.select("#countryName").text(state.selectedCountry);
  d3.select("#countrySummary").text(diag.why);
  d3.select("#diagnosisBadge")
    .text(`${diag.label} · priority ${diag.priority}/100`)
    .style("border-color", diagnosisColors[diag.label])
    .style("color", diagnosisColors[diag.label]);

  const facts = [
    ["Electricity access", pct(d?.[COLS.access])],
    ["Clean cooking", pct(d?.[COLS.cleanCooking])],
    ["Low-carbon electricity", pct(d?.[COLS.lowCarbon])],
    ["Estimated population", formatPopulation(d)],
    ["Energy intensity", valid(d?.[COLS.energyIntensity]) ? `${fmt(d[COLS.energyIntensity])} (${dataYearNote(d, COLS.energyIntensity)})` : "n/a"],
    ["CO₂ emissions", valid(d?.[COLS.co2]) ? `${compact(d[COLS.co2])} kt (${dataYearNote(d, COLS.co2)})` : "n/a"],
    ["GDP per capita", valid(d?.[COLS.gdpPerCap]) ? `$${fmt0(d[COLS.gdpPerCap])}` : "n/a"]
  ];
  d3.select("#countryFacts").selectAll("div")
    .data(facts)
    .join("div")
    .attr("class", "fact")
    .html(d => `<small>${d[0]}</small><strong>${d[1]}</strong>`);

  drawTimeline();
}

function setYearSmooth(year, fromPlay = false) {
  state.selectedYear = +year;
  d3.select("#yearSlider").property("value", state.selectedYear);
  d3.select("#yearLabel").text(state.selectedYear);

  if (fromPlay) {
    updateKPIs();
    updateMainGlobeSmooth();
    updateCountryPanelSmooth();

    if (state.selectedYear === 2000 || state.selectedYear === 2020 || state.selectedYear % 5 === 0) {
      drawGapScatter();
      drawMovers();
      updateDiagnosisTable();
    }
  } else {
    updateAll();
  }
}
function toggleYearPlay() {
  if (state.playingYears) {
    state.playingYears = false;
    clearInterval(state.playTimer);
    state.playTimer = null;
    updateAll();
    return;
  }
  state.playingYears = true;
  if (state.selectedYear >= 2020) setYearSmooth(2000, true);
  state.playTimer = setInterval(() => {
    if (state.selectedYear >= 2020) {
      toggleYearPlay();
    } else {
      setYearSmooth(state.selectedYear + 1, true);
    }
  }, 1100);
}

function diagnosisFor(d) {
  if (!d) return { label: "Data insufficient", priority: 0, why: "No selected record.", drivers: "No usable country-year record." };
  const access = d[COLS.access], cooking = d[COLS.cleanCooking], low = d[COLS.lowCarbon], intensity = d[COLS.energyIntensity], co2 = d[COLS.co2], gdp = d[COLS.gdpPerCap];
  const electricityGap = valid(access) ? 100 - access : 0;
  const cookingGap = valid(cooking) ? 100 - cooking : 0;
  const accessGap = Math.max(electricityGap, cookingGap);
  const carbonPressure = valid(co2) ? Math.min(100, Math.log10(co2 + 1) * 11) : 0;
  const efficiencyPressure = valid(intensity) ? Math.min(100, intensity * 8) : 0;
  const lowCarbonGap = valid(low) ? 100 - low : 0;
  const dataRisk =
    ((d.__fallbackCols && d.__fallbackCols.has(COLS.co2)) ? 50 : 0) +
    ((d.__fallbackCols && d.__fallbackCols.has(COLS.energyIntensity)) ? 50 : 0);

  let label = "Transition opportunity";
  let why = "Balanced profile: some clean progress exists, but the country still has room for transition intervention.";
  if ((valid(access) && access < 80) || (valid(cooking) && cooking < 60)) {
    label = "Access gap";
    why = "Electricity access is below 80% or clean cooking access is below 60%, so basic energy inclusion is still the main issue.";
  } else if (valid(low) && low >= 65 && valid(intensity) && intensity <= 4.5) {
    label = "Green leader";
    why = "Low-carbon electricity is at least 65% and energy intensity is at or below 4.5, showing cleaner and more efficient energy use.";
  } else if (valid(gdp) && gdp > 12000 && valid(co2) && carbonPressure > 55 && valid(low) && low < 45) {
    label = "Carbon-heavy developed";
    why = "GDP per capita is above $12,000, but CO₂ pressure is high and low-carbon electricity remains below 45%.";
  } else if (valid(intensity) && intensity > 7.5) {
    label = "Efficiency warning";
    why = "Energy intensity is above 7.5, meaning the economy uses a relatively large amount of energy per GDP output.";
  }

  const priority = Math.round(Math.max(0, Math.min(100,
    0.30 * accessGap +
    0.25 * lowCarbonGap +
    0.20 * carbonPressure +
    0.15 * efficiencyPressure +
    0.10 * dataRisk
  )));
  const drivers = `access gap ${fmt(accessGap)}, low-carbon gap ${fmt(lowCarbonGap)}, carbon pressure ${fmt(carbonPressure)}, intensity pressure ${fmt(efficiencyPressure)}, data risk ${fmt(dataRisk)}`;
  return { label, why, priority, drivers };
}

function drawEarthBase(svg, g, projection, path, w, h, idPrefix = "globe") {
  const defs = svg.append("defs");

  // A calmer, more natural-looking Earth style: deep ocean, muted land, thin country borders.
  const ocean = defs.append("radialGradient")
    .attr("id", `${idPrefix}-ocean`)
    .attr("cx", "32%").attr("cy", "26%").attr("r", "74%");
  ocean.append("stop").attr("offset", "0%").attr("stop-color", "#8fcde5");
  ocean.append("stop").attr("offset", "42%").attr("stop-color", "#1f78a8");
  ocean.append("stop").attr("offset", "78%").attr("stop-color", "#0b3d66");
  ocean.append("stop").attr("offset", "100%").attr("stop-color", "#071b2f");

  const land = defs.append("linearGradient")
    .attr("id", `${idPrefix}-land`)
    .attr("x1", "0%").attr("y1", "0%").attr("x2", "100%").attr("y2", "100%");
  land.append("stop").attr("offset", "0%").attr("stop-color", "#789c55");
  land.append("stop").attr("offset", "55%").attr("stop-color", "#4f7f45");
  land.append("stop").attr("offset", "100%").attr("stop-color", "#315f3e");

  const shadow = defs.append("radialGradient")
    .attr("id", `${idPrefix}-shadow`)
    .attr("cx", "34%").attr("cy", "26%").attr("r", "78%");
  shadow.append("stop").attr("offset", "0%").attr("stop-color", "rgba(255,255,255,.18)");
  shadow.append("stop").attr("offset", "48%").attr("stop-color", "rgba(255,255,255,0)");
  shadow.append("stop").attr("offset", "78%").attr("stop-color", "rgba(3,7,18,.20)");
  shadow.append("stop").attr("offset", "100%").attr("stop-color", "rgba(3,7,18,.62)");

  const world = state.worldMap || LAND;
  g.append("path")
    .datum({ type: "Sphere" })
    .attr("class", "earth-ocean")
    .attr("d", path)
    .attr("fill", `url(#${idPrefix}-ocean)`)
    .attr("stroke", "rgba(220,240,255,.72)")
    .attr("stroke-width", 1.15);

  g.append("path")
    .datum(d3.geoGraticule10())
    .attr("class", "earth-grid")
    .attr("d", path)
    .attr("fill", "none")
    .attr("stroke", "rgba(235,245,255,.09)")
    .attr("stroke-width", .45);

  g.append("g").attr("class", "country-boundaries").selectAll("path")
    .data(world.features || [])
    .join("path")
    .attr("class", "earth-country")
    .attr("d", path)
    .attr("fill", `url(#${idPrefix}-land)`)
    .attr("stroke", "rgba(244,250,244,.42)")
    .attr("stroke-width", .34)
    .attr("opacity", .96);

  g.append("path")
    .datum({ type: "Sphere" })
    .attr("class", "earth-atmosphere")
    .attr("d", path)
    .attr("fill", "none")
    .attr("stroke", "rgba(180,220,255,.50)")
    .attr("stroke-width", 1.7)
    .attr("opacity", .65)
    .attr("pointer-events", "none");

  g.append("path")
    .datum({ type: "Sphere" })
    .attr("class", "earth-night-shadow")
    .attr("d", path)
    .attr("fill", `url(#${idPrefix}-shadow)`)
    .attr("pointer-events", "none");
}

function setupHeroGlobe() {
  const svg = d3.select("#heroGlobe");
  svg.selectAll("*").remove();
  const box = svg.node().getBoundingClientRect();
  const w = box.width || 620, h = box.height || 620;
  svg.attr("viewBox", [-w / 2, -h / 2, w, h]);
  const projection = d3.geoOrthographic().scale(Math.min(w, h) * .42).translate([0, 0]).rotate([0, -18]);
  const path = d3.geoPath(projection);
  const stars = d3.range(120).map(() => [Math.random()*w-w/2, Math.random()*h-h/2, Math.random()*1.8]);
  svg.append("g").selectAll("circle").data(stars).join("circle").attr("cx", d=>d[0]).attr("cy", d=>d[1]).attr("r", d=>d[2]).attr("fill", "rgba(255,255,255,.42)");
  const g = svg.append("g");
  drawEarthBase(svg, g, projection, path, w, h, "hero");
  d3.timer(elapsed => {
    projection.rotate([elapsed * .012, -18]);
    g.selectAll("path").attr("d", path);
  });
  svg.on("click", enterApp);
}

function enterApp() {
  d3.select("#landing").classed("hidden", true);
  d3.select("#app").classed("hidden", false);
  window.dispatchEvent(new Event("resize"));
  updateScene(state.scene || "overview", false);
  updateAll();
}
function showLanding() {
  d3.select("#app").classed("hidden", true);
  d3.select("#landing").classed("hidden", false);
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function updateKPIs() {
  const rows = rowsForYear();
  const median = col => d3.median(rows, d => d[col]);
  d3.select("#kpiAccess").text(pct(median(COLS.access)));
  d3.select("#kpiLowCarbon").text(pct(median(COLS.lowCarbon)));
  d3.select("#kpiIntensity").text(valid(median(COLS.energyIntensity)) ? `${fmt(median(COLS.energyIntensity))}` : "n/a");
  d3.select("#kpiFullAccess").text(rows.filter(d => d[COLS.access] >= 99).length);
}

function metricScale(rows, metric) {
  const valueOf = d => metric.log ? Math.log10((d[metric.col] || 0) + 1) : d[metric.col];
  const rowValues = rows.map(valueOf).filter(valid);

  // Size can stay relative within the selected year.
  const sizeExtent = d3.extent(rowValues);
  const size = d3.scaleSqrt()
    .domain(sizeExtent[0] === sizeExtent[1] ? [0, sizeExtent[1] || 1] : sizeExtent)
    .range([4.2, 9.4])
    .clamp(true);

  // Color uses stable cross-year domains, not per-year rescaling.
  // This makes autoplay visibly change when a country's actual value changes.
  let colorDomain;
  if (metric.col === COLS.access || metric.col === COLS.cleanCooking || metric.col === COLS.lowCarbon) {
    colorDomain = [0, 100];
  } else if (metric.col === COLS.energyIntensity) {
    colorDomain = [0, 15];
  } else if (metric.col === COLS.co2 || metric.col === COLS.renewCap) {
    const allValues = state.data
      .map(d => metric.log ? Math.log10((d[metric.col] || 0) + 1) : d[metric.col])
      .filter(valid);
    const e = d3.extent(allValues);
    colorDomain = e[0] === e[1] ? [0, e[1] || 1] : e;
  } else {
    const e = d3.extent(rowValues);
    colorDomain = e[0] === e[1] ? [0, e[1] || 1] : e;
  }

  const norm = d3.scaleLinear().domain(colorDomain).range([0, 100]).clamp(true);
  return { size, norm };
}
function colorForMetric(metric, normalized) {
  if (!valid(normalized)) return "#64748b";
  if (metric.col === COLS.renewCap) return paletteRenew(normalized);
  return metric.goodHigh ? paletteGood(normalized) : paletteRisk(normalized);
}

function updateMainGlobe() {
  const svg = d3.select("#mainGlobe");
  svg.selectAll("*").remove();
  const rect = svg.node().getBoundingClientRect();
  const w = rect.width || 780, h = rect.height || 560;
  svg.attr("viewBox", [0, 0, w, h]);
  const projection = d3.geoOrthographic().scale(Math.min(w, h) * .43).translate([w / 2, h / 2]).rotate(state.globeRotation);
  const path = d3.geoPath(projection);
  const g = svg.append("g");
  drawEarthBase(svg, g, projection, path, w, h, "main");
  const rows = rowsForYear();
  const metric = METRICS[state.selectedMetric];
  const scales = metricScale(rows, metric);
  const valueForScale = d => metric.log ? Math.log10((d[metric.col] || 0) + 1) : d[metric.col];
  const dots = g.append("g").selectAll("circle").data(globeSortedRows(rows), d => d[COLS.country]).join("circle")
    .attr("class", d => `dot ${populationClassName(d)} ${d[COLS.country] === state.selectedCountry ? "selected-stroke" : ""}`)
    .attr("r", d => globePopulationRadius(d))
    .attr("fill", d => valid(d[metric.col]) ? colorForMetric(metric, scales.norm(valueForScale(d))) : "#7c879e")
    .attr("fill-opacity", d => d[COLS.country] === state.selectedCountry ? 1 : .92)
    .attr("stroke", d => d[COLS.country] === state.selectedCountry ? "#ffffff" : "rgba(255,255,255,.60)")
    .attr("stroke-width", d => d[COLS.country] === state.selectedCountry ? 2.6 : 1.05)
    .on("mousemove", (event, d) => showTip(event, `<b>${d[COLS.country]}</b><br>${metric.label}: ${formatMetric(d[metric.col], state.selectedMetric)}${metric.col === COLS.co2 || metric.col === COLS.energyIntensity ? `<br>Data year: ${dataYearNote(d, metric.col)}` : ""}<br>Low-carbon electricity: ${pct(d[COLS.lowCarbon])}<br>CO₂: ${valid(d[COLS.co2]) ? compact(d[COLS.co2]) + " kt" : "n/a"}`))
    .on("mouseleave", hideTip)
    .on("click", (_, d) => selectCountry(d[COLS.country]));
  function redraw() {
    g.selectAll("path").attr("d", path);
    dots
      .attr("cx", d => projection([d[COLS.lon], d[COLS.lat]])?.[0])
      .attr("cy", d => projection([d[COLS.lon], d[COLS.lat]])?.[1])
      .attr("display", d => d3.geoDistance([d[COLS.lon], d[COLS.lat]], [-projection.rotate()[0], -projection.rotate()[1]]) > Math.PI / 2 ? "none" : null);
  }
  redraw();
  const drag = d3.drag().on("drag", (event) => {
    const r = projection.rotate();
    state.globeRotation = [r[0] + event.dx * .35, Math.max(-70, Math.min(70, r[1] - event.dy * .35)), 0];
    projection.rotate(state.globeRotation); redraw();
  });
  svg.call(drag);
  updateLegend();
}

function updateLegend() {
  const metric = METRICS[state.selectedMetric];
  const ramp = metric.col === COLS.renewCap
    ? "linear-gradient(90deg,#8b5cf6 0 20%,#2563eb 20% 40%,#06b6d4 40% 60%,#22c55e 60% 80%,#facc15 80% 100%)"
    : metric.goodHigh
      ? "linear-gradient(90deg,#8b5cf6 0 20%,#ef4444 20% 40%,#facc15 40% 60%,#06b6d4 60% 80%,#22c55e 80% 100%)"
      : "linear-gradient(90deg,#22c55e 0 20%,#06b6d4 20% 40%,#facc15 40% 60%,#f97316 60% 80%,#ef4444 80% 100%)";
  d3.select("#metricLegend").html(`<span>lower value</span><span class="legend-ramp"></span><span>higher value</span><span class="legend-note">color = selected metric bands · size = population class from data from data</span>`);
  d3.select(".legend-ramp")
    .style("display", "inline-block")
    .style("width", "128px")
    .style("height", "14px")
    .style("border-radius", "99px")
    .style("border", "1px solid rgba(255,255,255,.50)")
    .style("background", ramp);
  const missingNote = (metric.col === COLS.co2 || metric.col === COLS.energyIntensity) ? " Missing selected-year values use the latest available prior value and are labeled in tooltips." : "";
  d3.select("#globeSubtitle").text(`Now showing ${metric.label} in ${state.selectedYear}. Dot color uses fixed bands; dot size uses clear population classes.${missingNote}`);
}

function updateCountryPanel() {
  const d = latestForCountry(state.selectedCountry);
  const diag = diagnosisFor(d);
  d3.select("#countryName").text(`${state.selectedCountry} · ${state.selectedYear}`);
  d3.select("#countrySummary").text(diag.why);
  d3.select("#diagnosisBadge").text(`${diag.label} · priority ${diag.priority}/100`).style("border-color", diagnosisColors[diag.label]).style("color", diagnosisColors[diag.label]);
  const facts = [
    ["Electricity access", pct(d?.[COLS.access])],
    ["Clean cooking", pct(d?.[COLS.cleanCooking])],
    ["Low-carbon electricity", pct(d?.[COLS.lowCarbon])],
    ["Energy intensity", valid(d?.[COLS.energyIntensity]) ? `${fmt(d[COLS.energyIntensity])} (${dataYearNote(d, COLS.energyIntensity)})` : "n/a"],
    ["CO₂ emissions", valid(d?.[COLS.co2]) ? `${compact(d[COLS.co2])} kt (${dataYearNote(d, COLS.co2)})` : "n/a"],
    ["GDP per capita", valid(d?.[COLS.gdpPerCap]) ? `$${fmt0(d[COLS.gdpPerCap])}` : "n/a"]
  ];
  d3.select("#countryFacts").selectAll("div").data(facts).join("div").attr("class", "fact").html(d => `<small>${d[0]}</small><strong>${d[1]}</strong>`);
  drawTimeline();
  drawMixChart();
}

function drawTimeline() {
  const svg = d3.select("#countryTimeline");
  svg.selectAll("*").remove();

  const countries = state.compareCountries && state.compareCountries.length ? state.compareCountries : [state.selectedCountry];
  const box = svg.node().getBoundingClientRect(), w = box.width || 360, h = box.height || 190;
  const m = { top: 22, right: 28, bottom: 32, left: 42 };
  svg.attr("viewBox", [0,0,w,h]);

  const series = countries.map(country => ({
    country,
    rows: (state.byCountry.get(country) || []).filter(d => valid(d[COLS.lowCarbon]) || valid(d[COLS.access]))
  })).filter(d => d.rows.length);

  if (!series.length) {
    svg.append("text").attr("x", w/2).attr("y", h/2).attr("text-anchor", "middle").attr("fill", "#93a4c5").text("Add countries to compare.");
    return;
  }

  const x = d3.scaleLinear().domain(d3.extent(state.data, d => d[COLS.year])).range([m.left, w-m.right]);
  const y = d3.scaleLinear().domain([0,100]).range([h-m.bottom, m.top]);
  const color = d3.scaleOrdinal().domain(countries).range(["#00d5ff", "#facc15", "#6ee7a8", "#ff6b6b", "#b197fc"]);

  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${h-m.bottom})`).call(d3.axisBottom(x).ticks(5).tickFormat(d3.format("d")));
  svg.append("g").attr("class", "axis").attr("transform", `translate(${m.left},0)`).call(d3.axisLeft(y).ticks(4));

  const line = d3.line()
    .defined(d => valid(d[COLS.lowCarbon]))
    .x(d => x(d[COLS.year]))
    .y(d => y(d[COLS.lowCarbon]))
    .curve(d3.curveMonotoneX);

  series.forEach(s => {
    const path = svg.append("path")
      .datum(s.rows)
      .attr("fill","none")
      .attr("stroke", color(s.country))
      .attr("stroke-width", s.country === state.selectedCountry ? 3.5 : 2.2)
      .attr("opacity", s.country === state.selectedCountry ? 1 : .78)
      .attr("d", line)
      .on("mousemove", (event) => showTip(event, `<b>${s.country}</b><br>Low-carbon electricity pathway`))
      .on("mouseleave", hideTip);

    const len = path.node()?.getTotalLength?.() || 0;
    path.attr("stroke-dasharray", `${len} ${len}`)
      .attr("stroke-dashoffset", len)
      .transition().duration(650).ease(d3.easeCubicOut).attr("stroke-dashoffset", 0);

    const current = s.rows.filter(d => d[COLS.year] <= state.selectedYear && valid(d[COLS.lowCarbon])).at(-1);
    if (current) {
      svg.append("circle")
        .attr("cx", x(current[COLS.year]))
        .attr("cy", y(current[COLS.lowCarbon]))
        .attr("r", s.country === state.selectedCountry ? 5 : 4)
        .attr("fill", color(s.country));
      svg.append("text")
        .attr("x", x(current[COLS.year]) + 6)
        .attr("y", y(current[COLS.lowCarbon]) + 4)
        .attr("fill", color(s.country))
        .attr("font-size", 10)
        .attr("font-weight", 800)
        .text(s.country);
    }
  });

  svg.append("line")
    .attr("x1", x(state.selectedYear)).attr("x2", x(state.selectedYear))
    .attr("y1", m.top).attr("y2", h-m.bottom)
    .attr("stroke", "rgba(255,255,255,.88)")
    .attr("stroke-dasharray", "4 4");

  svg.append("text").attr("x", m.left).attr("y", 14).attr("fill", "#b9c8e8").attr("font-size", 11)
    .text("Compare low-carbon electricity (%), 2000–2020");
}

function drawMixChart() {
  const svg = d3.select("#mixChart"); svg.selectAll("*").remove();
  const d = latestForCountry(state.selectedCountry);
  const box = svg.node().getBoundingClientRect(), w = box.width || 360, h = box.height || 190;
  const m = { top: 25, right: 20, bottom: 40, left: 48 };
  svg.attr("viewBox", [0,0,w,h]);
  const data = [
    { key: "Fossil", value: d?.[COLS.fossil] || 0, color: "#ef4444" },
    { key: "Nuclear", value: d?.[COLS.nuclear] || 0, color: "#a855f7" },
    { key: "Renewable", value: d?.[COLS.renewable] || 0, color: "#22d3ee" }
  ];
  const x = d3.scaleBand().domain(data.map(d=>d.key)).range([m.left,w-m.right]).padding(.28);
  const y = d3.scaleLinear().domain([0, d3.max(data,d=>d.value) || 1]).nice().range([h-m.bottom,m.top]);
  svg.append("g").attr("class", "axis").attr("transform", `translate(0,${h-m.bottom})`).call(d3.axisBottom(x));
  svg.append("g").attr("class", "axis").attr("transform", `translate(${m.left},0)`).call(d3.axisLeft(y).ticks(4));
  svg.selectAll("rect").data(data).join("rect").attr("x",d=>x(d.key)).attr("y",d=>y(d.value)).attr("width",x.bandwidth()).attr("height",d=>y(0)-y(d.value)).attr("rx",8).attr("fill",d=>d.color).attr("opacity",.92);
  svg.append("text").attr("x", m.left).attr("y", 14).attr("fill", "#b9c8e8").attr("font-size", 11).text("Electricity generation mix (TWh)");
}

function drawGapScatter() {
  const svg = d3.select("#gapScatter");
  svg.selectAll("*").remove();
  const rows = rowsForYear().filter(d => valid(d[COLS.access]) && valid(d[COLS.cleanCooking]) && valid(d[COLS.gdpPerCap]));
  const box = svg.node().getBoundingClientRect(), w = box.width || 550, h = box.height || 420;
  const m = { top: 25, right: 28, bottom: 55, left: 55 };
  svg.attr("viewBox", [0,0,w,h]);

  const x = d3.scaleLog().domain([100, d3.max(rows, d => d[COLS.gdpPerCap]) || 100000]).range([m.left, w-m.right]).clamp(true);
  const y = d3.scaleLinear().domain([0,100]).range([h-m.bottom,m.top]);
  const size = d3.scaleSqrt().domain(d3.extent(rows, d => d[COLS.co2]).map(v => v || 1)).range([4,19]);

  svg.append("g").attr("class","grid").attr("transform",`translate(0,${h-m.bottom})`).call(d3.axisBottom(x).ticks(5).tickSize(-(h-m.top-m.bottom)).tickFormat(""));
  svg.append("g").attr("class","grid").attr("transform",`translate(${m.left},0)`).call(d3.axisLeft(y).ticks(5).tickSize(-(w-m.left-m.right)).tickFormat(""));
  svg.append("g").attr("class","axis").attr("transform",`translate(0,${h-m.bottom})`).call(d3.axisBottom(x).ticks(5, "~s"));
  svg.append("g").attr("class","axis").attr("transform",`translate(${m.left},0)`).call(d3.axisLeft(y).ticks(5));

  const medianGdp = d3.median(rows, d => d[COLS.gdpPerCap]);
  const medianCooking = d3.median(rows, d => d[COLS.cleanCooking]);
  if (valid(medianGdp) && valid(medianCooking)) {
    svg.append("line").attr("class","reference-line").attr("x1",x(medianGdp)).attr("x2",x(medianGdp)).attr("y1",m.top).attr("y2",h-m.bottom);
    svg.append("line").attr("class","reference-line").attr("x1",m.left).attr("x2",w-m.right).attr("y1",y(medianCooking)).attr("y2",y(medianCooking));
  }

  svg.append("text").attr("x",w/2).attr("y",h-12).attr("text-anchor","middle").attr("fill","#b9c8e8").attr("font-size",12).text("GDP per capita, log scale");
  svg.append("text").attr("transform","rotate(-90)").attr("x",-h/2).attr("y",15).attr("text-anchor","middle").attr("fill","#b9c8e8").attr("font-size",12).text("Clean cooking access (%)");

  const points = svg.append("g").attr("class", "points").selectAll("circle").data(globeSortedRows(rows), d => d[COLS.country]).join("circle")
    .attr("class", d => `dot ${populationClassName(d)} ${d[COLS.country] === state.selectedCountry ? "selected-stroke" : ""}`)
    .attr("cx", d => x(Math.max(100, d[COLS.gdpPerCap])))
    .attr("cy", d => y(d[COLS.cleanCooking]))
    .attr("r", 0)
    .attr("fill", d => paletteAccessCategory(d[COLS.access]))
    .attr("opacity", d => state.brushedCountries.size && !state.brushedCountries.has(d[COLS.country]) ? .18 : .86)
    .attr("stroke", "rgba(4,10,25,.8)")
    .attr("stroke-width", .7)
    .on("mousemove", (event,d) => showTip(event, `<b>${d[COLS.country]}</b><br>GDP/capita: $${fmt0(d[COLS.gdpPerCap])}<br>Clean cooking: ${pct(d[COLS.cleanCooking])}<br>Electricity access: ${pct(d[COLS.access])}<br>CO₂ size uses: ${dataYearNote(d, COLS.co2)}`))
    .on("mouseleave", hideTip)
    .on("click", (_,d)=>selectCountry(d[COLS.country]));

  points.transition().duration(500).attr("r", d => valid(d[COLS.co2]) ? size(d[COLS.co2]) : 4);

  const brush = d3.brush()
    .extent([[m.left, m.top], [w-m.right, h-m.bottom]])
    .on("end", ({selection}) => {
      state.brushedCountries.clear();
      if (selection) {
        const [[x0,y0],[x1,y1]] = selection;
        rows.forEach(d => {
          const px = x(Math.max(100, d[COLS.gdpPerCap]));
          const py = y(d[COLS.cleanCooking]);
          if (x0 <= px && px <= x1 && y0 <= py && py <= y1) state.brushedCountries.add(d[COLS.country]);
        });
      }
      const selected = rows.filter(d => state.brushedCountries.has(d[COLS.country]));
      if (selected.length) {
        const avg = col => d3.mean(selected, d => d[col]);
        d3.select("#brushSummary").html(`<b>${selected.length} countries selected.</b> Avg electricity access: ${pct(avg(COLS.access))}; avg clean cooking: ${pct(avg(COLS.cleanCooking))}; avg low-carbon electricity: ${pct(avg(COLS.lowCarbon))}.`);
      } else {
        d3.select("#brushSummary").text("Brush the scatterplot to summarize a group of countries.");
      }
      drawGapScatter();
    });

  svg.append("g").attr("class", "brush").call(brush);
}

function drawMovers() {
  const svg = d3.select("#moverChart"); svg.selectAll("*").remove();
  const metricToCol = { lowCarbonDelta: COLS.lowCarbon, accessDelta: COLS.access, renewableDelta: COLS.renewable };
  const label = { lowCarbonDelta: "Low-carbon electricity gain, percentage points", accessDelta: "Electricity access gain, percentage points", renewableDelta: "Renewable electricity generation gain, TWh" };
  const countries = Array.from(state.byCountry.keys());
  const data = countries.map(country => ({ country, value: delta(country, metricToCol[state.rankMetric]) })).filter(d => valid(d.value)).sort((a,b)=>d3.descending(a.value,b.value)).slice(0,12);
  const box = svg.node().getBoundingClientRect(), w = box.width || 550, h = box.height || 420;
  const m = { top: 22, right: 42, bottom: 40, left: 135 };
  svg.attr("viewBox", [0,0,w,h]);
  const x = d3.scaleLinear().domain([0, d3.max(data,d=>d.value) || 1]).nice().range([m.left,w-m.right]);
  const y = d3.scaleBand().domain(data.map(d=>d.country)).range([m.top,h-m.bottom]).padding(.22);
  svg.append("g").attr("class","axis").attr("transform",`translate(0,${h-m.bottom})`).call(d3.axisBottom(x).ticks(5));
  svg.append("g").attr("class","axis").attr("transform",`translate(${m.left},0)`).call(d3.axisLeft(y));
  svg.selectAll("rect").data(data).join("rect").attr("x",m.left).attr("y",d=>y(d.country)).attr("height",y.bandwidth()).attr("width",d=>x(d.value)-m.left).attr("rx",7).attr("fill",d=>d.country===state.selectedCountry?"#ffffff":"#06b6d4").attr("opacity",.88).on("click",(_,d)=>selectCountry(d.country));
  svg.selectAll(".bar-label").data(data).join("text").attr("class","bar-label").attr("x",d=>Math.min(w-m.right, x(d.value)+6)).attr("y",d=>y(d.country)+y.bandwidth()/2+4).attr("fill","#e8f0ff").attr("font-size",11).text(d=>fmt(d.value));
  svg.append("text").attr("x",m.left).attr("y",14).attr("fill","#b9c8e8").attr("font-size",12).text(label[state.rankMetric]);
}

function updateDiagnosisTable() {
  const rows = rowsForYear()
    .map(d => ({ row: d, ...diagnosisFor(d) }))
    .filter(d => state.diagnosisFilter === "All" || d.label === state.diagnosisFilter)
    .sort((a,b)=>d3.descending(a.priority,b.priority))
    .slice(0,36);

  const tr = d3.select("#diagnosisTable tbody")
    .selectAll("tr")
    .data(rows, d => d.row[COLS.country])
    .join("tr")
    .on("click", (_,d)=>selectCountry(d.row[COLS.country]));

  tr.html((d,i) => `<td>${i+1}</td><td><strong>${d.row[COLS.country]}</strong></td><td><span style="color:${diagnosisColors[d.label]};font-weight:800">${d.label}</span></td><td>${d.why}<br><small style="color:#93a4c5">Priority drivers: ${d.drivers}. CO₂ ${dataYearNote(d.row, COLS.co2) || "n/a"}; intensity ${dataYearNote(d.row, COLS.energyIntensity) || "n/a"}.</small></td><td><strong>${d.priority}/100</strong></td>`);

  const top = rows[0];
  if (top) {
    d3.select("#finalInsight").text(`In ${state.selectedYear}, ${top.row[COLS.country]} ranks highest under the current diagnosis filter (${top.priority}/100). Classification: ${top.label}. Reason: ${top.why}`);
  } else {
    d3.select("#finalInsight").text("No countries match the current diagnosis filter.");
  }
}

function formatMetric(value, metricKey) {
  if (!valid(value)) return "n/a";
  if (metricKey === "co2") return `${compact(value)} kt`;
  if (metricKey === "energyIntensity") return `${fmt(value)} MJ/$`;
  if (metricKey === "renewCap") return `${fmt(value)} W/person`;
  return `${fmt(value)}%`;
}
function showTip(event, html) { tooltip.classed("hidden", false).html(html).style("left", `${event.clientX + 14}px`).style("top", `${event.clientY + 14}px`); }
function hideTip() { tooltip.classed("hidden", true); }
function selectCountry(country) { state.selectedCountry = country; d3.select("#countrySearch").property("value", country); updateAll(); }

function updateScene(scene, shouldScroll = true) {
  state.scene = scene;
  d3.selectAll(".story-step").classed("active", function() { return this.dataset.scene === scene; });
  const titles = {
    overview: "Global Energy Transition Cockpit",
    gap: "Energy Access Gap Explorer",
    transition: "Transition Movers and Laggards",
    diagnosis: "Final Country Diagnosis"
  };
  d3.select("#sceneTitle").text(titles[scene]);
  if (!shouldScroll) return;
  if (scene === "overview") window.scrollTo({ top: document.querySelector("#app").offsetTop, behavior: "smooth" });
  if (scene === "gap") document.querySelector("#gapScatter").scrollIntoView({ behavior: "smooth", block: "center" });
  if (scene === "transition") document.querySelector("#moverChart").scrollIntoView({ behavior: "smooth", block: "center" });
  if (scene === "diagnosis") document.querySelector("#diagnosisTable").scrollIntoView({ behavior: "smooth", block: "center" });
}

function updateAll() {
  updateKPIs();
  updateCompareBasket();
  updateMainGlobe();
  updateCountryPanel();
  drawGapScatter();
  drawMovers();
  updateDiagnosisTable();
}
function bindUI() {
  d3.select("#enterBtn").on("click", enterApp);
  d3.select("#backCoverBtn").on("click", showLanding);
  d3.select("#yearSlider").on("input", function() { setYearSmooth(this.value); });
  d3.select("#metricSelect").on("change", function() { state.selectedMetric = this.value; updateMainGlobe(); });
  d3.select("#countrySearch").on("change", function() { if (state.byCountry.has(this.value)) selectCountry(this.value); });
  d3.selectAll(".story-step").on("click", function() { updateScene(this.dataset.scene); });
  d3.selectAll(".chip").on("click", function() { d3.selectAll(".chip").classed("active", false); d3.select(this).classed("active", true); state.rankMetric = this.dataset.rank; drawMovers(); });
  d3.select("#addCompareBtn").on("click", () => addCompareCountry(state.selectedCountry));
  d3.select("#clearCompareBtn").on("click", () => { state.compareCountries = []; updateCompareBasket(); drawTimeline(); });
  d3.selectAll(".filter-chip").on("click", function() {
    d3.selectAll(".filter-chip").classed("active", false);
    d3.select(this).classed("active", true);
    state.diagnosisFilter = this.dataset.filter;
    updateDiagnosisTable();
  });
  d3.select("#backCoverBtn").on("click", () => {
    d3.select("#landing").classed("hidden", false);
    d3.select("#app").classed("hidden", true);
    window.scrollTo({ top: 0, behavior: "smooth" });
  });
  d3.select("#exportBtn").on("click", async () => {
    const txt = d3.select("#finalInsight").text();
    try { await navigator.clipboard.writeText(txt); d3.select("#exportBtn").text("Copied!"); setTimeout(()=>d3.select("#exportBtn").text("Copy insight sentence"), 1200); }
    catch { alert(txt); }
  });
  d3.select(window).on("resize", () => { if (!d3.select("#app").classed("hidden")) updateAll(); });
  d3.select("body").on("mousemove", (event) => { d3.select("#cursorGlow").style("left", event.clientX + "px").style("top", event.clientY + "px"); });
}

async function init() {
  bindUI();
  try {
    state.worldMap = await d3.json(WORLD_GEOJSON_URL);
  } catch (e) {
    console.warn("Country-boundary GeoJSON could not be loaded; using fallback land shapes.", e);
    state.worldMap = LAND;
  }
  setupHeroGlobe();
  const raw = await d3.csv("data/energy.csv", cleanRow);
  state.data = raw.filter(d => valid(d[COLS.year]));
  state.byCountry = d3.group(state.data.sort((a,b)=>d3.ascending(a[COLS.year], b[COLS.year])), d => d[COLS.country]);
  d3.select("#countryList").selectAll("option").data(Array.from(state.byCountry.keys()).sort()).join("option").attr("value", d=>d);
  if (!state.byCountry.has(state.selectedCountry)) state.selectedCountry = Array.from(state.byCountry.keys())[0];
  d3.select("#countrySearch").property("value", state.selectedCountry);
}

init().catch(err => {
  console.error(err);
  d3.select("body").append("pre").style("color", "white").text("Failed to load energy.csv. Please run with a local server, e.g. python -m http.server 8000");
});
