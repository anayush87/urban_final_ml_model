const PARAM_SCHEMA = [
  { domain: '1. People & Population', key: 'populationDensity', label: 'Population Density', unit: 'cap/km²', min: 1000, max: 35000, step: 100, def: 12500 },
  { domain: '1. People & Population', key: 'populationGrowthRate', label: 'Growth Rate', unit: '%/yr', min: -2.0, max: 8.0, step: 0.1, def: 2.4 },
  { domain: '2. Land & Zoning', key: 'builtUpAreaPct', label: 'Built-up Area', unit: '%', min: 10, max: 90, step: 1, def: 62 },
  { domain: '2. Land & Zoning', key: 'vacantLandPct', label: 'Vacant Land', unit: '%', min: 0, max: 60, step: 1, def: 12 },
  { domain: '2. Land & Zoning', key: 'residentialLandPct', label: 'Residential Land', unit: '%', min: 10, max: 80, step: 1, def: 45 },
  { domain: '2. Land & Zoning', key: 'commercialLandPct', label: 'Commercial Land', unit: '%', min: 2, max: 50, step: 1, def: 18 },
  { domain: '3. Roads & Transit', key: 'roadDensity', label: 'Road Density', unit: 'km/km²', min: 2, max: 25, step: 0.5, def: 11.5 },
  { domain: '3. Roads & Transit', key: 'trafficCongestion', label: 'Traffic Congestion', unit: '% delay', min: 10, max: 95, step: 1, def: 48 },
  { domain: '3. Roads & Transit', key: 'publicTransitAccess', label: 'Transit Access', unit: '/100', min: 10, max: 100, step: 1, def: 65 },
  { domain: '4. Basic Utilities', key: 'waterSupplyCoverage', label: 'Water Supply', unit: '%', min: 20, max: 100, step: 1, def: 82 },
  { domain: '4. Basic Utilities', key: 'sewerageCoverage', label: 'Sewerage', unit: '%', min: 10, max: 100, step: 1, def: 72 },
  { domain: '4. Basic Utilities', key: 'wasteManagementCoverage', label: 'Waste Mgmt', unit: '%', min: 20, max: 100, step: 1, def: 76 },
  { domain: '5. Nature & Air', key: 'aqi', label: 'Air Quality (AQI)', unit: 'AQI', min: 20, max: 500, step: 1, def: 135 },
  { domain: '5. Nature & Air', key: 'greenSpacePct', label: 'Green Space', unit: '%', min: 2, max: 45, step: 0.5, def: 14.5 },
  { domain: '6. Safety & Risks', key: 'floodRisk', label: 'Flood Risk Index', unit: '/100', min: 0, max: 100, step: 1, def: 32 },
  { domain: '7. Schools & Hospitals', key: 'distanceToHospital', label: 'Hospital Dist.', unit: 'km', min: 0.3, max: 15, step: 0.1, def: 2.4 },
  { domain: '7. Schools & Hospitals', key: 'distanceToSchool', label: 'School Dist.', unit: 'km', min: 0.2, max: 6, step: 0.1, def: 0.9 },
  { domain: '8. Money & Costs', key: 'avgMonthlyIncome', label: 'Avg Income', unit: '₹k/mo', min: 15, max: 250, step: 1, def: 68 },
  { domain: '8. Money & Costs', key: 'landMarketValuation', label: 'Land Valuation', unit: '₹k/m²', min: 10, max: 300, step: 1, def: 85 },
  { domain: '8. Money & Costs', key: 'infraCapitalCostIndex', label: 'CapEx Cost Index', unit: '₹Cr/km²', min: 10, max: 200, step: 1, def: 48 }
];

let currentParams = Object.fromEntries(PARAM_SCHEMA.map(p => [p.key, p.def]));
let cityPresets = [];
let radarChart = null;
let lastResult = null;
let compareResult = null;

function buildForm() {
  const container = document.getElementById('param-form-container');
  const groups = {};
  PARAM_SCHEMA.forEach(p => { (groups[p.domain] = groups[p.domain] || []).push(p); });

  container.innerHTML = Object.entries(groups).map(([dom, items]) => `
    <div class="domain-card">
      <div class="domain-title">${dom}</div>
      <div class="param-grid">
        ${items.map(p => `
          <div class="param-field">
            <label for="in-${p.key}">${p.label} (${p.unit})</label>
            <input id="in-${p.key}" type="number" step="${p.step}" value="${currentParams[p.key]}" data-key="${p.key}" />
            <div id="meta-${p.key}" class="param-meta">Range: ${p.min} – ${p.max}</div>
          </div>
        `).join('')}
      </div>
    </div>
  `).join('');

  container.querySelectorAll('input').forEach(inp => {
    inp.addEventListener('input', () => {
      const key = inp.dataset.key;
      const schema = PARAM_SCHEMA.find(s => s.key === key);
      const val = Number(inp.value);
      const meta = document.getElementById(`meta-${key}`);
      if (inp.value === '' || Number.isNaN(val) || val < schema.min || val > schema.max) {
        inp.classList.add('invalid');
        meta.classList.add('error');
        meta.textContent = `Out of range! Allowed: ${schema.min} – ${schema.max}`;
      } else {
        inp.classList.remove('invalid');
        meta.classList.remove('error');
        meta.textContent = `Range: ${schema.min} – ${schema.max}`;
        currentParams[key] = val;
      }
    });
  });
}

function syncFormInputs() {
  PARAM_SCHEMA.forEach(p => {
    const inp = document.getElementById(`in-${p.key}`);
    const meta = document.getElementById(`meta-${p.key}`);
    if (inp) {
      inp.value = currentParams[p.key];
      inp.classList.remove('invalid');
      meta.classList.remove('error');
      meta.textContent = `Range: ${p.min} – ${p.max}`;
    }
  });
}

async function checkHealth() {
  const pill = document.getElementById('engine-status');
  try {
    const res = await fetch('/api/health');
    const data = await res.json();
    pill.textContent = `API ${data.status} · ${data.engine}`;
    pill.classList.remove('offline');
  } catch {
    pill.textContent = 'OFFLINE FALLBACK';
    pill.classList.add('offline');
  }
}

async function loadPresets() {
  try {
    const res = await fetch('/api/cities');
    cityPresets = await res.json();
    const sel = document.getElementById('city-select');
    const cmp = document.getElementById('compare-select');
    cityPresets.forEach(c => {
      const label = `${c.city_name}, ${c.state} (${c.priority_tier.split(':')[0]} · Score ${c.urban_priority_score})`;
      const o1 = new Option(label, c.city_name);
      const o2 = new Option(label, c.city_name);
      sel.add(o1);
      cmp.add(o2);
    });
  } catch (e) {
    console.warn('Could not load /api/cities:', e);
  }
}

async function evaluateScenario(payload) {
  const keyInput = document.getElementById('gemini-key-input');
  const bodyPayload = keyInput && keyInput.value.trim()
    ? { ...payload, _geminiApiKey: keyInput.value.trim() }
    : payload;
  const res = await fetch('/api/predict', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(bodyPayload)
  });
  return res.json();
}

async function runAssessment() {
  const data = await evaluateScenario(currentParams);
  lastResult = data;

  const cmpName = document.getElementById('compare-select').value;
  if (cmpName) {
    const found = cityPresets.find(c => c.city_name === cmpName);
    compareResult = found ? await evaluateScenario(found.params) : null;
  } else {
    compareResult = null;
  }
  renderDashboard(data, compareResult, cmpName);
}

function renderDashboard(data, cmpData, cmpName) {
  const warn = document.getElementById('warning-banner');
  if (data.validationWarnings && data.validationWarnings.length > 0) {
    warn.textContent = 'Validation Notice: ' + data.validationWarnings.join(' | ');
    warn.classList.remove('hidden');
  } else {
    warn.classList.add('hidden');
  }

  document.getElementById('kpi-stress').textContent = data.urgency.stressIndex;
  const riskBadge = document.getElementById('kpi-risk-badge');
  riskBadge.textContent = `${data.urgency.riskLevel} Risk`;
  riskBadge.className = `badge badge-${data.urgency.riskLevel}`;

  document.getElementById('kpi-composite').textContent = data.compositeInfrastructureScore;
  const passCount = data.benchmarks.filter(b => b.status === 'Pass').length;
  document.getElementById('kpi-benchmarks').textContent = `${passCount}/${data.benchmarks.length}`;

  const critCount = data.projects.filter(p => p.priority === 'Critical').length;
  document.getElementById('kpi-critical-projects').textContent = critCount;

  const deltaEl = document.getElementById('kpi-whatif-delta');
  if (cmpData) {
    const diff = data.urgency.stressIndex - cmpData.urgency.stressIndex;
    deltaEl.textContent = `vs ${cmpName}: ${diff > 0 ? '+' : ''}${diff} stress pts`;
  } else {
    deltaEl.textContent = `${data.projects.filter(p => p.priority === 'High').length} High priority projects`;
  }

  document.getElementById('urgency-explanation').textContent = data.urgency.explanation;
  const insights = [];
  if (data.params.aqi > 150) insights.push(`Air Quality Index (${data.params.aqi}) exceeds safe CPCB/WHO thresholds.`);
  if (data.params.trafficCongestion > 40) insights.push(`Peak traffic congestion (${data.params.trafficCongestion}% delay) is above the 35% threshold.`);
  if (data.params.greenSpacePct < 15) insights.push(`Green space (${data.params.greenSpacePct}%) trails the 15% URDPFI 2014 norm.`);
  if (data.params.sewerageCoverage < 80) insights.push(`Underground sewerage covers ${data.params.sewerageCoverage}% of the city.`);
  if (insights.length === 0) insights.push('All monitored municipal indicators are operating within healthy thresholds.');
  document.getElementById('insights-list').innerHTML = insights.map(i => `<li>${i}</li>`).join('');

  // Benchmarks
  document.getElementById('benchmarks-list').innerHTML = data.benchmarks.map(b => {
    const cls = b.status.replace(/\s+/g, '');
    return `<div class="list-item">
      <div>
        <div class="list-item-title">${b.name}</div>
        <div class="list-item-sub">${b.reference} · Target: ${b.target} · Current: <strong>${b.current}</strong></div>
      </div>
      <span class="badge badge-${cls}">${b.status}</span>
    </div>`;
  }).join('');

  // Projects
  document.getElementById('projects-list').innerHTML = data.projects.map(p => `
    <div class="list-item">
      <div>
        <div class="list-item-title">${p.name}</div>
        <div class="list-item-sub">${p.impact}</div>
      </div>
      <span class="badge badge-${p.priority}">${p.priority}</span>
    </div>
  `).join('');

  // ML Model Node
  if (data.mlModel) {
    document.getElementById('ml-score-pill').textContent = `sklearn ML: ${data.mlModel.predictedPriorityScore ?? '--'}/100 (CV R²=${data.mlModel.cvR2 ?? data.mlModel.r2 ?? '--'})`;
    const fc = data.mlModel.forecast;
    document.getElementById('ml-forecast-box').innerHTML = fc ? `
      <div class="list-item">
        <div>
          <div class="list-item-title">5-Yr &amp; 10-Yr Future Trajectory</div>
          <div class="list-item-sub">BAU: ${fc.current} → <strong>${fc.bau5Yr}</strong> (5y) → <strong>${fc.bau10Yr}</strong> (10y)</div>
          <div class="list-item-sub">With CapEx: ${fc.current} → <strong>${fc.intervention5Yr}</strong> (5y) → <strong>${fc.intervention10Yr}</strong> (10y)</div>
        </div>
        <span class="badge badge-Pass">${Math.round((fc.intervention10Yr - fc.bau10Yr) * 10) / 10} pts</span>
      </div>
    ` : '';
    document.getElementById('ml-nearest-list').innerHTML = (data.mlModel.nearestCities || []).map(c => `
      <div class="list-item">
        <div>
          <div class="list-item-title">${c.city_name}, ${c.state}</div>
          <div class="list-item-sub">${c.priority_tier} · Priority Score: ${c.urban_priority_score}</div>
        </div>
        <span class="badge badge-Moderate">${c.similarityPct}% match</span>
      </div>
    `).join('');
  }

  // AI Advisor Node
  if (data.aiAdvisory) {
    document.getElementById('ai-mode-pill').textContent = data.aiAdvisory.advisor || 'aiAdvisor.js';
    document.getElementById('ai-summary').textContent = data.aiAdvisory.executiveSummary;
    document.getElementById('ai-action').textContent = data.aiAdvisory.strategicAction;
    document.getElementById('ai-phased-list').innerHTML = (data.aiAdvisory.phasedProjects || []).map(ph => `
      <div class="list-item">
        <div>
          <div class="list-item-title">${ph.phase}: ${ph.project}</div>
          <div class="list-item-sub">${ph.rationale}</div>
        </div>
      </div>
    `).join('');
    document.getElementById('ai-tradeoff').textContent = data.aiAdvisory.tradeOffNote;
  }

  renderRadarChart(data.equilibriumDimensions, cmpData?.equilibriumDimensions, cmpName);
  drawZoningCanvas(data.params);
}

function renderRadarChart(dims, cmpDims, cmpName) {
  const ctx = document.getElementById('radar-chart').getContext('2d');
  const labels = ['Demographic', 'Land Use', 'Transport', 'Infrastructure', 'Environment', 'Disaster', 'Public Services', 'Economic'];
  const values = [dims.demographic, dims.landUse, dims.transport, dims.infrastructure, dims.environment, dims.disaster, dims.publicServices, dims.economic];

  const datasets = [{
    label: 'Current Assessment',
    data: values,
    backgroundColor: 'rgba(37, 99, 235, 0.18)',
    borderColor: '#2563eb',
    pointBackgroundColor: '#2563eb',
    borderWidth: 2
  }];

  if (cmpDims) {
    datasets.push({
      label: cmpName || 'Comparison',
      data: [cmpDims.demographic, cmpDims.landUse, cmpDims.transport, cmpDims.infrastructure, cmpDims.environment, cmpDims.disaster, cmpDims.publicServices, cmpDims.economic],
      backgroundColor: 'rgba(21, 128, 61, 0.14)',
      borderColor: '#15803d',
      pointBackgroundColor: '#15803d',
      borderDash: [4, 3],
      borderWidth: 2
    });
  }

  if (radarChart) radarChart.destroy();
  radarChart = new Chart(ctx, {
    type: 'radar',
    data: { labels, datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      scales: { r: { min: 0, max: 100, ticks: { stepSize: 25, backdropColor: 'transparent' } } },
      plugins: { legend: { position: 'bottom', labels: { boxWidth: 12, font: { size: 11 } } } }
    }
  });

  const minKey = labels[values.indexOf(Math.min(...values))];
  const maxKey = labels[values.indexOf(Math.max(...values))];
  document.getElementById('radar-narrative').textContent = `Strongest domain: ${maxKey} (${Math.max(...values)}/100). Weakest domain requiring attention: ${minKey} (${Math.min(...values)}/100).`;
}

function drawZoningCanvas(p) {
  const cvs = document.getElementById('zoning-canvas');
  const ctx = cvs.getContext('2d');
  const w = cvs.width, h = cvs.height;
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 0, w, h);

  const total = Math.max(1, p.residentialLandPct + p.commercialLandPct + p.greenSpacePct + p.vacantLandPct);
  const zones = [
    { label: `Residential ${p.residentialLandPct}%`, pct: p.residentialLandPct / total, fill: '#dbeafe', stroke: '#2563eb' },
    { label: `Commercial ${p.commercialLandPct}%`, pct: p.commercialLandPct / total, fill: '#fef3c7', stroke: '#d97706' },
    { label: `Green ${p.greenSpacePct}%`, pct: p.greenSpacePct / total, fill: '#dcfce7', stroke: '#15803d' },
    { label: `Vacant ${p.vacantLandPct}%`, pct: p.vacantLandPct / total, fill: '#e2e8f0', stroke: '#475569' }
  ];

  let x = 14;
  const usableW = w - 28;
  const boxH = h - 60;
  zones.forEach(z => {
    const zw = Math.max(36, z.pct * usableW);
    ctx.fillStyle = z.fill;
    ctx.fillRect(x, 16, zw - 6, boxH);
    ctx.strokeStyle = z.stroke;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(x, 16, zw - 6, boxH);
    ctx.fillStyle = '#0f172a';
    ctx.font = 'bold 10px sans-serif';
    ctx.fillText(z.label, x + 6, 34, zw - 14);
    x += zw;
  });

  // Transit spine
  ctx.strokeStyle = '#0f172a';
  ctx.setLineDash([6, 4]);
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(14, 16 + boxH / 2);
  ctx.lineTo(w - 14, 16 + boxH / 2);
  ctx.stroke();
  ctx.setLineDash([]);

  ctx.fillStyle = '#475569';
  ctx.font = '11px sans-serif';
  ctx.fillText(`Transit Spine · Road Density: ${p.roadDensity} km/km² · Built-up: ${p.builtUpAreaPct}%`, 14, h - 14);
}

document.getElementById('city-select').addEventListener('change', (e) => {
  const name = e.target.value;
  if (!name) {
    currentParams = Object.fromEntries(PARAM_SCHEMA.map(p => [p.key, p.def]));
  } else {
    const found = cityPresets.find(c => c.city_name === name);
    if (found) currentParams = { ...found.params };
  }
  syncFormInputs();
  runAssessment();
});

document.getElementById('compare-select').addEventListener('change', runAssessment);
document.getElementById('btn-evaluate').addEventListener('click', runAssessment);
document.getElementById('btn-reset').addEventListener('click', () => {
  document.getElementById('city-select').value = '';
  document.getElementById('compare-select').value = '';
  currentParams = Object.fromEntries(PARAM_SCHEMA.map(p => [p.key, p.def]));
  syncFormInputs();
  runAssessment();
});

buildForm();
checkHealth();
loadPresets().then(runAssessment);
