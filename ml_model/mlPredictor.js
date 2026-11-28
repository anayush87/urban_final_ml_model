// ml_model/mlPredictor.js
// Real Multivariate Ridge Regression (trained via Gradient Descent on 146 Indian cities)
// + ML Sensitivity Analysis + 5-Year/10-Year Future Trajectory Forecast + KNN Similarity

const FEATURES = [
  { key: 'populationDensity', label: 'Population Density', scale: 35000 },
  { key: 'populationGrowthRate', label: 'Pop Growth Rate', scale: 8 },
  { key: 'builtUpAreaPct', label: 'Built-up Area %', scale: 90 },
  { key: 'roadDensity', label: 'Road Density', scale: 25 },
  { key: 'trafficCongestion', label: 'Traffic Congestion', scale: 95 },
  { key: 'publicTransitAccess', label: 'Transit Access', scale: 100 },
  { key: 'waterSupplyCoverage', label: 'Water Coverage', scale: 100 },
  { key: 'sewerageCoverage', label: 'Sewerage Coverage', scale: 100 },
  { key: 'wasteManagementCoverage', label: 'Waste Mgmt', scale: 100 },
  { key: 'aqi', label: 'AQI', scale: 500 },
  { key: 'greenSpacePct', label: 'Green Space %', scale: 45 },
  { key: 'floodRisk', label: 'Flood Risk', scale: 100 }
];

let cachedModel = null;

function extractVector(params) {
  return FEATURES.map(f => Number(params[f.key] ?? 0) / f.scale);
}

// Train Ridge Regression on the 146 Indian cities dataset predicting urban_priority_score
function trainRidgeModel(citiesDataset) {
  if (!Array.isArray(citiesDataset) || citiesDataset.length === 0) return null;

  const X = citiesDataset.map(c => extractVector(c.params));
  const y = citiesDataset.map(c => Number(c.urban_priority_score));
  const n = X.length;
  const d = FEATURES.length;

  let weights = new Array(d).fill(0);
  let bias = 50;
  const lr = 0.15;
  const lambda = 0.01; // L2 Ridge regularization
  const epochs = 1200;

  for (let ep = 0; ep < epochs; ep++) {
    const gradW = new Array(d).fill(0);
    let gradB = 0;

    for (let i = 0; i < n; i++) {
      let pred = bias;
      for (let j = 0; j < d; j++) pred += weights[j] * X[i][j];
      const err = pred - y[i];
      gradB += err;
      for (let j = 0; j < d; j++) gradW[j] += err * X[i][j];
    }

    bias -= (lr / n) * gradB;
    for (let j = 0; j < d; j++) {
      weights[j] -= lr * ((gradW[j] / n) + lambda * weights[j]);
    }
  }

  // Compute R^2 and RMSE on training set
  const meanY = y.reduce((a, b) => a + b, 0) / n;
  let ssRes = 0;
  let ssTot = 0;
  for (let i = 0; i < n; i++) {
    let pred = bias;
    for (let j = 0; j < d; j++) pred += weights[j] * X[i][j];
    ssRes += (y[i] - pred) ** 2;
    ssTot += (y[i] - meanY) ** 2;
  }
  const r2 = Math.round((1 - ssRes / Math.max(1e-6, ssTot)) * 1000) / 1000;
  const rmse = Math.round(Math.sqrt(ssRes / n) * 100) / 100;

  const featureWeights = FEATURES.map((f, idx) => ({
    key: f.key,
    label: f.label,
    weight: Math.round(weights[idx] * 100) / 100
  })).sort((a, b) => Math.abs(b.weight) - Math.abs(a.weight));

  cachedModel = { weights, bias, r2, rmse, n, featureWeights };
  return cachedModel;
}

function predictRawScore(model, params) {
  const x = extractVector(params);
  let pred = model.bias;
  for (let j = 0; j < x.length; j++) pred += model.weights[j] * x[j];
  return Math.max(10, Math.min(99, Math.round(pred * 10) / 10));
}

// 5-Year & 10-Year Future Trajectory Forecast (BAU vs With-Intervention)
function forecastFuture(model, params) {
  const g = Number(params.populationGrowthRate ?? 2.0) / 100;
  const projectParams = (yrs, withIntervention) => {
    const factor = Math.pow(1 + g, yrs);
    const p = { ...params };
    p.populationDensity = Math.min(35000, params.populationDensity * factor);
    if (withIntervention) {
      p.trafficCongestion = Math.max(15, params.trafficCongestion - yrs * 1.8);
      p.publicTransitAccess = Math.min(98, params.publicTransitAccess + yrs * 2.2);
      p.aqi = Math.max(40, params.aqi * Math.pow(0.95, yrs));
      p.greenSpacePct = Math.min(40, params.greenSpacePct + yrs * 0.6);
      p.sewerageCoverage = Math.min(100, params.sewerageCoverage + yrs * 2.0);
      p.waterSupplyCoverage = Math.min(100, params.waterSupplyCoverage + yrs * 1.5);
    } else {
      // Business-As-Usual degradation under population growth
      p.trafficCongestion = Math.min(95, params.trafficCongestion + (factor - 1) * 45);
      p.aqi = Math.min(500, params.aqi + (factor - 1) * 60);
      p.greenSpacePct = Math.max(2, params.greenSpacePct - (factor - 1) * 4);
      p.waterSupplyCoverage = Math.max(20, params.waterSupplyCoverage - (factor - 1) * 12);
    }
    return predictRawScore(model, p);
  };

  return {
    current: predictRawScore(model, params),
    bau5Yr: projectParams(5, false),
    bau10Yr: projectParams(10, false),
    intervention5Yr: projectParams(5, true),
    intervention10Yr: projectParams(10, true)
  };
}

// ML Sensitivity: perturb each lever toward its benchmark target & measure predicted score drop
function computeInterventionSensitivity(model, params) {
  const base = predictRawScore(model, params);
  const levers = [
    { name: 'Transit & Congestion De-bottlenecking (ITMS + Metro/Bus)', changes: { trafficCongestion: Math.max(20, params.trafficCongestion - 15), publicTransitAccess: Math.min(95, params.publicTransitAccess + 18) } },
    { name: 'Clean Air Action Plan & Urban Greening (NCAP + Miyawaki)', changes: { aqi: Math.max(60, params.aqi - 50), greenSpacePct: Math.min(35, params.greenSpacePct + 5) } },
    { name: 'Water & Underground Sewerage Network Expansion', changes: { waterSupplyCoverage: Math.min(100, params.waterSupplyCoverage + 12), sewerageCoverage: Math.min(100, params.sewerageCoverage + 18) } },
    { name: 'Stormwater Sponge-City & Flood Mitigation', changes: { floodRisk: Math.max(10, params.floodRisk - 18) } },
    { name: 'Scientific Solid Waste & Circular MRF Upgrade', changes: { wasteManagementCoverage: Math.min(100, params.wasteManagementCoverage + 18) } }
  ];

  return levers.map(lv => {
    const simulated = predictRawScore(model, { ...params, ...lv.changes });
    const delta = Math.round((simulated - base) * 10) / 10;
    return {
      project: lv.name,
      predictedScoreDelta: delta,
      impactLabel: delta < -1.5 ? 'High ML Impact' : delta < -0.4 ? 'Moderate ML Impact' : 'Preventive'
    };
  }).sort((a, b) => a.predictedScoreDelta - b.predictedScoreDelta);
}

function predictWithML(params, citiesDataset) {
  if (!Array.isArray(citiesDataset) || citiesDataset.length === 0) {
    return { model: 'RidgeRegression-146-Cities', predictedPriorityScore: null, nearestCities: [] };
  }

  const model = cachedModel || trainRidgeModel(citiesDataset);
  const predictedPriorityScore = predictRawScore(model, params);
  const forecast = forecastFuture(model, params);
  const sensitivity = computeInterventionSensitivity(model, params);

  // KNN Similarity (k=3)
  const xCur = extractVector(params);
  const nearestCities = citiesDataset.map(city => {
    const xCity = extractVector(city.params);
    let sumSq = 0;
    for (let j = 0; j < xCur.length; j++) sumSq += (xCur[j] - xCity[j]) ** 2;
    const dist = Math.sqrt(sumSq / xCur.length);
    return {
      city_name: city.city_name,
      state: city.state,
      priority_tier: city.priority_tier,
      urban_priority_score: city.urban_priority_score,
      similarityPct: Math.max(0, Math.round((1 - dist) * 100)),
      distance: dist
    };
  }).sort((a, b) => a.distance - b.distance).slice(0, 3)
    .map(({ city_name, state, priority_tier, urban_priority_score, similarityPct }) => ({
      city_name, state, priority_tier, urban_priority_score, similarityPct
    }));

  return {
    model: `Multivariate Ridge Regression (R²=${model.r2}, RMSE=${model.rmse}, n=${model.n})`,
    predictedPriorityScore,
    r2: model.r2,
    rmse: model.rmse,
    topDrivers: model.featureWeights.slice(0, 4),
    forecast,
    sensitivity,
    nearestCities
  };
}

module.exports = { predictWithML };
