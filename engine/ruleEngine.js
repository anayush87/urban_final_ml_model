// engine/ruleEngine.js — Transparent, deterministic rule-based municipal assessment node

const PARAM_RULES = {
  populationDensity:       { label: 'Population Density', unit: 'cap/km²', min: 1000, max: 35000, def: 12500 },
  populationGrowthRate:    { label: 'Population Growth Rate', unit: '%/yr', min: -2.0, max: 8.0, def: 2.4 },
  builtUpAreaPct:          { label: 'Built-up Area', unit: '%', min: 10, max: 90, def: 62 },
  vacantLandPct:           { label: 'Vacant Land', unit: '%', min: 0, max: 60, def: 12 },
  residentialLandPct:      { label: 'Residential Land', unit: '%', min: 10, max: 80, def: 45 },
  commercialLandPct:       { label: 'Commercial Land', unit: '%', min: 2, max: 50, def: 18 },
  roadDensity:             { label: 'Road Density', unit: 'km/km²', min: 2, max: 25, def: 11.5 },
  trafficCongestion:       { label: 'Traffic Congestion', unit: '% delay', min: 10, max: 95, def: 48 },
  publicTransitAccess:     { label: 'Public Transit Accessibility', unit: '/100', min: 10, max: 100, def: 65 },
  waterSupplyCoverage:     { label: 'Water Supply Coverage', unit: '%', min: 20, max: 100, def: 82 },
  sewerageCoverage:        { label: 'Sewerage Coverage', unit: '%', min: 10, max: 100, def: 72 },
  wasteManagementCoverage: { label: 'Waste Management Coverage', unit: '%', min: 20, max: 100, def: 76 },
  aqi:                     { label: 'Air Quality Index (AQI)', unit: 'AQI', min: 20, max: 500, def: 135 },
  greenSpacePct:           { label: 'Green Space', unit: '%', min: 2, max: 45, def: 14.5 },
  floodRisk:               { label: 'Flood Risk Index', unit: '/100', min: 0, max: 100, def: 32 },
  distanceToHospital:      { label: 'Distance to Hospital', unit: 'km', min: 0.3, max: 15, def: 2.4 },
  distanceToSchool:        { label: 'Distance to School', unit: 'km', min: 0.2, max: 6, def: 0.9 },
  avgMonthlyIncome:        { label: 'Average Monthly Household Income', unit: '₹k/mo', min: 15, max: 250, def: 68 },
  landMarketValuation:     { label: 'Land Market Valuation', unit: '₹k/m²', min: 10, max: 300, def: 85 },
  infraCapitalCostIndex:   { label: 'Infrastructure Capital Cost Index', unit: '₹Cr/km²', min: 10, max: 200, def: 48 }
};

const clamp = (v, min, max) => Math.max(min, Math.min(max, v));

function assessUrbanPlan(rawBody = {}) {
  const params = {};
  const validationWarnings = [];

  for (const [key, rule] of Object.entries(PARAM_RULES)) {
    let val = rawBody[key] !== undefined ? Number(rawBody[key]) : rule.def;
    if (Number.isNaN(val)) {
      validationWarnings.push(`${rule.label} was non-numeric; defaulted to ${rule.def}.`);
      val = rule.def;
    } else if (val < rule.min || val > rule.max) {
      validationWarnings.push(`${rule.label} (${val}) clamped to [${rule.min}, ${rule.max}] ${rule.unit}.`);
      val = clamp(val, rule.min, rule.max);
    }
    params[key] = val;
  }

  // 8 Weighted Domain Scores (0–100)
  const demographic = Math.round(clamp(100 - Math.abs(params.populationDensity - 11000) / 320 - Math.max(0, params.populationGrowthRate - 2.5) * 6, 15, 98));
  const landUse = Math.round(clamp(100 - Math.max(0, params.builtUpAreaPct - 65) * 1.4 - Math.max(0, 10 - params.vacantLandPct) * 1.5, 20, 98));
  const transport = Math.round(clamp((params.publicTransitAccess * 0.45) + ((100 - params.trafficCongestion) * 0.40) + (Math.min(20, params.roadDensity) / 20 * 15), 12, 98));
  const infrastructure = Math.round((params.waterSupplyCoverage * 0.38) + (params.sewerageCoverage * 0.34) + (params.wasteManagementCoverage * 0.28));
  const environment = Math.round(clamp((Math.max(0, 100 - (params.aqi - 50) * 0.25) * 0.55) + (Math.min(30, params.greenSpacePct) / 30 * 100 * 0.45), 10, 98));
  const disaster = Math.round(clamp(100 - params.floodRisk, 5, 100));
  const publicServices = Math.round(clamp(100 - (params.distanceToHospital * 4.2) - (params.distanceToSchool * 5.5), 15, 98));
  const incomeLandRatio = params.avgMonthlyIncome / Math.max(10, params.landMarketValuation);
  const economic = Math.round(clamp(55 + (incomeLandRatio * 28) - (params.infraCapitalCostIndex * 0.15), 20, 96));

  const equilibriumDimensions = { demographic, landUse, transport, infrastructure, environment, disaster, publicServices, economic };
  const compositeInfrastructureScore = Math.round(Object.values(equilibriumDimensions).reduce((a, b) => a + b, 0) / 8);

  // Urban Stress Index (0–100)
  let stress = 0;
  const drivers = [];
  if (params.aqi > 100) {
    stress += Math.min(22, (params.aqi - 100) * 0.1);
    drivers.push(`air quality (${params.aqi} AQI)`);
  }
  if (params.greenSpacePct < 15) {
    stress += Math.min(18, (15 - params.greenSpacePct) * 1.5);
    drivers.push(`low green cover (${params.greenSpacePct}%)`);
  }
  if (params.waterSupplyCoverage < 100) stress += Math.min(16, (100 - params.waterSupplyCoverage) * 0.45);
  if (params.sewerageCoverage < 100) {
    stress += Math.min(16, (100 - params.sewerageCoverage) * 0.35);
    if (params.sewerageCoverage < 75) drivers.push(`sewerage gap (${100 - params.sewerageCoverage}%)`);
  }
  if (params.trafficCongestion > 35) {
    stress += Math.min(16, (params.trafficCongestion - 35) * 0.4);
    drivers.push(`traffic congestion (${params.trafficCongestion}% delay)`);
  }
  if (params.floodRisk >= 25) {
    stress += Math.min(14, (params.floodRisk - 25) * 0.25);
    if (params.floodRisk >= 40) drivers.push(`flood exposure (${params.floodRisk}/100)`);
  }
  const stressIndex = Math.round(clamp(stress, 0, 100));

  let riskLevel = 'Low';
  if (stressIndex >= 60) riskLevel = 'Critical';
  else if (stressIndex >= 38) riskLevel = 'High';
  else if (stressIndex >= 20) riskLevel = 'Moderate';

  const explanation = drivers.length
    ? `${riskLevel} pressure driven by ${drivers.slice(0, 3).join(', ')}.`
    : 'All core urban stress indicators are within acceptable municipal thresholds.';

  const benchmarks = [
    { name: 'Water Supply Coverage', reference: 'MoHUA SLB (135 lpcd)', target: '100%', current: `${params.waterSupplyCoverage}%`, status: params.waterSupplyCoverage >= 98 ? 'Pass' : params.waterSupplyCoverage >= 80 ? 'Needs Improvement' : 'Significant Gap' },
    { name: 'Sewerage Coverage', reference: 'MoHUA SLB', target: '100%', current: `${params.sewerageCoverage}%`, status: params.sewerageCoverage >= 95 ? 'Pass' : params.sewerageCoverage >= 70 ? 'Needs Improvement' : 'Significant Gap' },
    { name: 'Air Quality Index (AQI)', reference: 'CPCB NAAQS & WHO', target: '≤ 100', current: `${params.aqi}`, status: params.aqi <= 100 ? 'Pass' : params.aqi <= 200 ? 'Needs Improvement' : 'Significant Gap' },
    { name: 'Green Space', reference: 'URDPFI 2014 & WHO', target: '≥ 15%', current: `${params.greenSpacePct}%`, status: params.greenSpacePct >= 15 ? 'Pass' : params.greenSpacePct >= 9 ? 'Needs Improvement' : 'Significant Gap' },
    { name: 'Traffic Congestion', reference: 'Project Threshold', target: '≤ 35%', current: `${params.trafficCongestion}%`, status: params.trafficCongestion <= 35 ? 'Pass' : params.trafficCongestion <= 50 ? 'Needs Improvement' : 'Significant Gap' },
    { name: 'Flood Risk Index', reference: 'NDMA Guidelines', target: '< 25', current: `${params.floodRisk}`, status: params.floodRisk < 25 ? 'Pass' : params.floodRisk < 45 ? 'Needs Improvement' : 'Significant Gap' }
  ];

  const projects = [
    { name: 'NCAP Clean Air & Urban Green Buffer', priority: params.aqi > 200 || params.greenSpacePct < 8 ? 'Critical' : params.aqi > 100 || params.greenSpacePct < 15 ? 'High' : 'Low', impact: `Targets AQI (${params.aqi}) and expands green space from ${params.greenSpacePct}% toward 15%.` },
    { name: 'ITMS Signal Sync & Public Transit Expansion', priority: params.trafficCongestion > 50 || params.publicTransitAccess < 45 ? 'Critical' : params.trafficCongestion > 35 ? 'High' : 'Medium', impact: `Cuts ${params.trafficCongestion}% congestion delay and raises transit access (${params.publicTransitAccess}/100).` },
    { name: 'Universal Potable Water & Underground Sewerage', priority: params.waterSupplyCoverage < 75 || params.sewerageCoverage < 55 ? 'Critical' : params.waterSupplyCoverage < 95 || params.sewerageCoverage < 85 ? 'High' : 'Low', impact: `Eliminates ${100 - params.waterSupplyCoverage}% water and ${100 - params.sewerageCoverage}% sewerage deficits.` },
    { name: 'Stormwater Drainage & Sponge-City Retention', priority: params.floodRisk >= 50 ? 'Critical' : params.floodRisk >= 25 ? 'High' : 'Low', impact: `Reduces flood risk index (${params.floodRisk}/100) per NDMA guidelines.` },
    { name: 'Circular Solid Waste Processing & MRF', priority: params.wasteManagementCoverage < 65 ? 'High' : 'Medium', impact: `Lifts scientific waste processing from ${params.wasteManagementCoverage}% toward 100%.` }
  ];

  return {
    params,
    urgency: { riskLevel, stressIndex, explanation },
    compositeInfrastructureScore,
    equilibriumDimensions,
    benchmarks,
    projects,
    validationWarnings
  };
}

module.exports = { PARAM_RULES, assessUrbanPlan };
