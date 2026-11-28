"""
ml_model/predict_sklearn.py
Persistent scikit-learn inference worker (reads JSON lines from stdin, writes JSON lines to stdout).
"""

import json
import os
import sys
import joblib
import numpy as np

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
BUNDLE_PATH = os.path.join(BASE_DIR, 'model_bundle.joblib')

TIER_TO_RISK = {
    'Tier 1: Urgent National Intervention': 'Critical',
    'Tier 2: High Municipal Priority': 'High',
    'Tier 3: Moderate Attention': 'Moderate',
    'Tier 4: Stable / Well-Managed': 'Low',
}


def vectorize(params, feature_keys):
    return np.array([[float(params.get(k, 0.0)) for k in feature_keys]], dtype=float)


def predict_raw(regressor, params, feature_keys):
    x = vectorize(params, feature_keys)
    pred = float(regressor.predict(x)[0])
    return round(max(10.0, min(99.0, pred)), 1)


def forecast_future(regressor, params, feature_keys):
    g = float(params.get('populationGrowthRate', 2.0)) / 100.0

    def project(yrs, with_intervention):
        factor = (1.0 + g) ** yrs
        p = dict(params)
        p['populationDensity'] = min(35000.0, float(params.get('populationDensity', 12500)) * factor)
        if with_intervention:
            p['trafficCongestion'] = max(15.0, float(params.get('trafficCongestion', 48)) - yrs * 1.8)
            p['publicTransitAccess'] = min(98.0, float(params.get('publicTransitAccess', 65)) + yrs * 2.2)
            p['aqi'] = max(40.0, float(params.get('aqi', 135)) * (0.95 ** yrs))
            p['greenSpacePct'] = min(40.0, float(params.get('greenSpacePct', 14.5)) + yrs * 0.6)
            p['sewerageCoverage'] = min(100.0, float(params.get('sewerageCoverage', 72)) + yrs * 2.0)
            p['waterSupplyCoverage'] = min(100.0, float(params.get('waterSupplyCoverage', 82)) + yrs * 1.5)
        else:
            p['trafficCongestion'] = min(95.0, float(params.get('trafficCongestion', 48)) + (factor - 1.0) * 45.0)
            p['aqi'] = min(500.0, float(params.get('aqi', 135)) + (factor - 1.0) * 60.0)
            p['greenSpacePct'] = max(2.0, float(params.get('greenSpacePct', 14.5)) - (factor - 1.0) * 4.0)
            p['waterSupplyCoverage'] = max(20.0, float(params.get('waterSupplyCoverage', 82)) - (factor - 1.0) * 12.0)
        return predict_raw(regressor, p, feature_keys)

    return {
        'current': predict_raw(regressor, params, feature_keys),
        'bau5Yr': project(5, False),
        'bau10Yr': project(10, False),
        'intervention5Yr': project(5, True),
        'intervention10Yr': project(10, True),
    }


def compute_sensitivity(regressor, params, feature_keys):
    base = predict_raw(regressor, params, feature_keys)
    levers = [
        {
            'name': 'Transit & Congestion De-bottlenecking (ITMS + Metro/Bus)',
            'changes': {
                'trafficCongestion': max(20.0, float(params.get('trafficCongestion', 48)) - 15.0),
                'publicTransitAccess': min(95.0, float(params.get('publicTransitAccess', 65)) + 18.0),
            },
        },
        {
            'name': 'Clean Air Action Plan & Urban Greening (NCAP + Miyawaki)',
            'changes': {
                'aqi': max(60.0, float(params.get('aqi', 135)) - 50.0),
                'greenSpacePct': min(35.0, float(params.get('greenSpacePct', 14.5)) + 5.0),
            },
        },
        {
            'name': 'Water & Underground Sewerage Network Expansion',
            'changes': {
                'waterSupplyCoverage': min(100.0, float(params.get('waterSupplyCoverage', 82)) + 12.0),
                'sewerageCoverage': min(100.0, float(params.get('sewerageCoverage', 72)) + 18.0),
            },
        },
        {
            'name': 'Stormwater Sponge-City & Flood Mitigation',
            'changes': {
                'floodRisk': max(10.0, float(params.get('floodRisk', 32)) - 18.0),
            },
        },
        {
            'name': 'Scientific Solid Waste & Circular MRF Upgrade',
            'changes': {
                'wasteManagementCoverage': min(100.0, float(params.get('wasteManagementCoverage', 76)) + 18.0),
            },
        },
    ]

    results = []
    for lv in levers:
        sim_params = dict(params)
        sim_params.update(lv['changes'])
        sim_score = predict_raw(regressor, sim_params, feature_keys)
        delta = round(sim_score - base, 1)
        results.append({
            'project': lv['name'],
            'predictedScoreDelta': delta,
            'impactLabel': 'High ML Impact' if delta < -1.5 else ('Moderate ML Impact' if delta < -0.4 else 'Preventive'),
        })

    results.sort(key=lambda r: r['predictedScoreDelta'])
    return results


def run_prediction(bundle, params):
    feature_keys = bundle['feature_keys']
    regressor = bundle['regressor']
    classifier = bundle['classifier']
    knn_scaler = bundle['knn_scaler']
    knn_model = bundle['knn_model']
    city_meta = bundle['city_meta']
    metrics = bundle['metrics']

    x = vectorize(params, feature_keys)
    predicted_score = predict_raw(regressor, params, feature_keys)

    predicted_tier = str(classifier.predict(x)[0])
    proba = classifier.predict_proba(x)[0]
    tier_confidence = round(float(np.max(proba)) * 100.0, 1)
    predicted_risk = TIER_TO_RISK.get(predicted_tier, 'Moderate')

    x_scaled = knn_scaler.transform(x)
    distances, indices = knn_model.kneighbors(x_scaled, n_neighbors=3)
    nearest_cities = []
    for dist, idx in zip(distances[0], indices[0]):
        meta = city_meta[int(idx)]
        # Convert standardized Euclidean distance to intuitive similarity percentage
        sim_pct = max(0, min(100, round(100.0 / (1.0 + float(dist) * 0.25))))
        nearest_cities.append({
            'city_name': meta['city_name'],
            'state': meta['state'],
            'priority_tier': meta['priority_tier'],
            'urban_priority_score': meta['urban_priority_score'],
            'similarityPct': sim_pct,
        })

    return {
        'model': f"scikit-learn {bundle['regressor_name']} + RandomForestClassifier (CV R²={metrics['cv_r2']}, RMSE={metrics['train_rmse']}, n={metrics['n_samples']})",
        'modelShort': f"sklearn {bundle['regressor_name']}",
        'predictedPriorityScore': predicted_score,
        'predictedTier': predicted_tier,
        'predictedRiskLevel': predicted_risk,
        'tierConfidencePct': tier_confidence,
        'r2': metrics['train_r2'],
        'cvR2': metrics['cv_r2'],
        'rmse': metrics['train_rmse'],
        'classifierAccuracy': metrics['clf_cv_accuracy'],
        'topDrivers': bundle['top_drivers'][:5],
        'forecast': forecast_future(regressor, params, feature_keys),
        'sensitivity': compute_sensitivity(regressor, params, feature_keys),
        'nearestCities': nearest_cities,
    }


def main():
    bundle = joblib.load(BUNDLE_PATH)

    if len(sys.argv) >= 3 and sys.argv[1] == '--once':
        params = json.loads(sys.argv[2])
        print(json.dumps(run_prediction(bundle, params)))
        return

    # Signal readiness
    print(json.dumps({'status': 'ready'}), flush=True)

    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        req_id = None
        try:
            payload = json.loads(line)
            req_id = payload.get('id')
            params = payload.get('params', payload)
            result = run_prediction(bundle, params)
            print(json.dumps({'id': req_id, 'ok': True, 'result': result}), flush=True)
        except Exception as exc:
            print(json.dumps({'id': req_id, 'ok': False, 'error': str(exc)}), flush=True)


if __name__ == '__main__':
    main()
