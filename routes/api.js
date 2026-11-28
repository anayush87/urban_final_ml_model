// routes/api.js — Express Router connecting data/, engine/, ml_model/, and ai_model/
const express = require('express');
const fs = require('fs');
const path = require('path');

const { assessUrbanPlan } = require('../engine/ruleEngine');
const { predictWithML } = require('../ml_model/mlPredictor');
const { generateAIAdvisory } = require('../ai_model/aiAdvisor');

const router = express.Router();

function loadCitiesData() {
  const presetsPath = path.join(__dirname, '..', 'data', 'indian_cities_presets.json');
  const raw = fs.readFileSync(presetsPath, 'utf-8');
  return JSON.parse(raw);
}

router.get('/health', (_req, res) => {
  res.json({
    status: 'ONLINE',
    service: 'Smart Urban Planning DSS',
    nodes: {
      data: 'data/indian_cities_presets.json (146 cities)',
      engine: 'engine/ruleEngine.js (rule-based)',
      ml_model: 'ml_model/mlPredictor.js (Multivariate Ridge Regression + Forecast + KNN)',
      ai_model: process.env.GEMINI_API_KEY ? 'ai_model/aiAdvisor.js (Gemini 2.5 Flash Live)' : 'ai_model/aiAdvisor.js (ML-Sensitivity / Gemini-ready)'
    },
    timestamp: new Date().toISOString()
  });
});

router.get('/cities', (_req, res) => {
  try {
    res.json(loadCitiesData());
  } catch (err) {
    res.status(500).json({ error: 'Failed to load Indian cities presets', detail: err.message });
  }
});

router.post('/predict', async (req, res) => {
  const body = req.body || {};
  const customApiKey = body._geminiApiKey || null;
  const ruleResult = assessUrbanPlan(body);

  let mlResult = null;
  try {
    const cities = loadCitiesData();
    mlResult = predictWithML(ruleResult.params, cities);
  } catch (err) {
    mlResult = { error: err.message, nearestCities: [] };
  }

  const aiAdvisory = await generateAIAdvisory(ruleResult, mlResult, customApiKey);

  res.json({
    ...ruleResult,
    mlModel: mlResult,
    aiAdvisory
  });
});

module.exports = router;
