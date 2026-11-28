
require('dotenv').config();

// ai_model/aiAdvisor.js

async function callGeminiLLM(apiKey, ruleResult, mlResult) {
  const prompt = `You are a senior Indian Urban Planner advising a Municipal Commissioner.
Analyze this city profile and ML forecast, and return ONLY valid JSON with keys:
"executiveSummary" (2 sentences), "strategicAction" (1 sentence), "tradeOffNote" (1 sentence), "phasedProjects" (array of 3 objects with "phase", "project", "rationale").

DATA:
- Stress Index: ${ruleResult.urgency.stressIndex}/100 (${ruleResult.urgency.riskLevel})
- Composite Score: ${ruleResult.compositeInfrastructureScore}/100
- Key Params: Density=${ruleResult.params.populationDensity}/km2, Growth=${ruleResult.params.populationGrowthRate}%/yr, Congestion=${ruleResult.params.trafficCongestion}%, Transit=${ruleResult.params.publicTransitAccess}/100, AQI=${ruleResult.params.aqi}, Green=${ruleResult.params.greenSpacePct}%, Water=${ruleResult.params.waterSupplyCoverage}%, Sewer=${ruleResult.params.sewerageCoverage}%, Flood=${ruleResult.params.floodRisk}/100
- ML Ridge Forecast: Current=${mlResult.forecast?.current}, 5Yr BAU=${mlResult.forecast?.bau5Yr}, 5Yr With Intervention=${mlResult.forecast?.intervention5Yr}, 10Yr BAU=${mlResult.forecast?.bau10Yr}, 10Yr Intervention=${mlResult.forecast?.intervention10Yr}
- Top ML Sensitivity Levers: ${JSON.stringify(mlResult.sensitivity?.slice(0, 3) || [])}
- Nearest Indian Cities: ${(mlResult.nearestCities || []).map(c => `${c.city_name} (${c.similarityPct}%)`).join(', ')}`;

  const url = 'https://generativelanguage.googleapis.com/v1beta/models/gemini-3.5-flash:generateContent';
  const res = await fetch(url, {
    method: 'POST',
    headers: {
  'Content-Type': 'application/json',
  'x-goog-api-key': apiKey
},
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: {
        responseMimeType: 'application/json',
        temperature: 0.3
      }
    })
  });

  if (!res.ok) {
    const errorBody = await res.text();
    throw new Error(`Gemini API HTTP ${res.status}: ${errorBody}`);
  }

  const json = await res.json();
  const responseText = json?.candidates?.[0]?.content?.parts?.[0]?.text;

  if (!responseText) throw new Error('Empty Gemini response');

  return JSON.parse(responseText);
}

async function generateAIAdvisory(ruleResult, mlResult, customApiKey = null) {

  const apiKey =
    (customApiKey && String(customApiKey).trim()) ||
    process.env.GEMINI_API_KEY;

    
  console.log("Gemini API Key Loaded:", !!apiKey);

  if (apiKey) {
    try {
      const llm = await callGeminiLLM(apiKey, ruleResult, mlResult);

      console.log("Gemini Live LLM Working!");

      return {
        advisor: 'Gemini 2.5 Flash (Live LLM)',
        mode: 'live-llm',
        executiveSummary: llm.executiveSummary,
        strategicAction: llm.strategicAction,
        tradeOffNote: llm.tradeOffNote,
        phasedProjects: llm.phasedProjects || []
      };

    } catch (err) {
      console.error("Gemini API Error:", err);

      const fallback = buildMLSensitivityFallback(ruleResult, mlResult);
      fallback.advisor = `ML-Sensitivity Fallback (Gemini error: ${err.message})`;

      return fallback;
    }
  }

  return buildMLSensitivityFallback(ruleResult, mlResult);
}

function buildMLSensitivityFallback(ruleResult, mlResult) {
  const { urgency, equilibriumDimensions } = ruleResult;

  const entries = Object.entries(equilibriumDimensions)
    .sort((a, b) => a[1] - b[1]);

  const weakest = entries.slice(0, 2)
    .map(([k, v]) => `${k} (${v}/100)`);

  const topLevers = mlResult?.sensitivity || [];
  const topLever = topLevers[0];
  const fc = mlResult?.forecast;

  const executiveSummary =
    `ML Ridge Regression (R²=${mlResult?.r2 ?? '--'}) predicts a ${urgency.riskLevel} Risk trajectory: ` +
    `priority stress moves from ${fc?.current ?? '--'} today to ${fc?.bau10Yr ?? '--'} in 10 years under Business-As-Usual, ` +
    `versus ${fc?.intervention10Yr ?? '--'} with targeted CapEx. Weakest domains: ${weakest.join(' & ')}.`;

  const strategicAction = topLever
    ? `Highest ML-Predicted Impact: ${topLever.project} (${topLever.predictedScoreDelta} pts predicted score shift).`
    : 'Focus on balanced infrastructure upgrades.';

  const tradeOffNote =
    'Mode: ML-Sensitivity Fallback (set GEMINI_API_KEY for live Gemini synthesis).';

  const phasedProjects = topLevers.slice(0, 3).map((lv, idx) => ({
    phase: idx === 0 ? 'Phase 1 (0–2 yrs)' : idx === 1 ? 'Phase 2 (2–5 yrs)' : 'Phase 3 (5–10 yrs)',
    project: lv.project,
    rationale: `${lv.impactLabel} (${lv.predictedScoreDelta} pts predicted priority shift)`
  }));

  return {
    advisor: 'ML-Sensitivity Synthesizer',
    mode: 'ml-sensitivity-fallback',
    executiveSummary,
    strategicAction,
    tradeOffNote,
    phasedProjects
  };
}

module.exports = { generateAIAdvisory };
