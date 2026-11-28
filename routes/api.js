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
    engine: 'scikit-learn ML',
    nodes: {
      data: 'data/indian_cities_presets.json (146 cities)',
      engine: 'engine/ruleEngine.js (parameter validation & statutory benchmarks)',
      ml_model: 'ml_model/predict_sklearn.py (scikit-learn Ridge + RandomForestClassifier + NearestNeighbors)',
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
    mlResult = await predictWithML(ruleResult.params);
  } catch (err) {
    mlResult = { error: err.message, nearestCities: [] };
  }

  // Replace rule-based urgency with real scikit-learn ML predictions when available
  const urgency = (mlResult && !mlResult.error && mlResult.predictedPriorityScore != null)
    ? {
        riskLevel: mlResult.predictedRiskLevel || ruleResult.urgency.riskLevel,
        stressIndex: Math.round(mlResult.predictedPriorityScore),
        explanation: `scikit-learn (${mlResult.modelShort}) predicts ${mlResult.predictedTier} (${mlResult.tierConfidencePct}% confidence), driven by ${(mlResult.topDrivers || []).slice(0, 3).map(d => d.label).join(', ')}.`
      }
    : ruleResult.urgency;

  const combinedResult = {
    ...ruleResult,
    urgency
  };

  const aiAdvisory = await generateAIAdvisory(combinedResult, mlResult, customApiKey);

  res.json({
    ...combinedResult,
    mlModel: mlResult,
    aiAdvisory
  });
});

module.exports = router;
