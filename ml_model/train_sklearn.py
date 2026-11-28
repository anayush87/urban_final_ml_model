"""
ml_model/train_sklearn.py
Trains real scikit-learn ML models on the 146 Indian cities dataset:
1. Priority / Urban Stress Regressor (GradientBoostingRegressor / Ridge evaluated via 5-fold CV)
2. Risk Tier Classifier (RandomForestClassifier)
3. NearestNeighbors (StandardScaler + Euclidean KNN for city benchmarking)

Saves everything into ml_model/model_bundle.joblib
"""

import json
import os
import joblib
import numpy as np
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import GradientBoostingRegressor, RandomForestClassifier, RandomForestRegressor
from sklearn.linear_model import Ridge
from sklearn.metrics import accuracy_score, mean_squared_error, r2_score
from sklearn.model_selection import KFold, StratifiedKFold, cross_val_score
from sklearn.neighbors import NearestNeighbors
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_PATH = os.path.join(BASE_DIR, '..', 'data', 'indian_cities_presets.json')
BUNDLE_PATH = os.path.join(BASE_DIR, 'model_bundle.joblib')

FEATURE_KEYS = [
    'populationDensity',
    'populationGrowthRate',
    'builtUpAreaPct',
    'vacantLandPct',
    'residentialLandPct',
    'commercialLandPct',
    'roadDensity',
    'trafficCongestion',
    'publicTransitAccess',
    'waterSupplyCoverage',
    'sewerageCoverage',
    'wasteManagementCoverage',
    'aqi',
    'greenSpacePct',
    'floodRisk',
    'distanceToHospital',
    'distanceToSchool',
    'avgMonthlyIncome',
    'landMarketValuation',
    'infraCapitalCostIndex',
]

FEATURE_LABELS = {
    'populationDensity': 'Population Density',
    'populationGrowthRate': 'Pop Growth Rate',
    'builtUpAreaPct': 'Built-up Area %',
    'vacantLandPct': 'Vacant Land %',
    'residentialLandPct': 'Residential Land %',
    'commercialLandPct': 'Commercial Land %',
    'roadDensity': 'Road Density',
    'trafficCongestion': 'Traffic Congestion',
    'publicTransitAccess': 'Transit Access',
    'waterSupplyCoverage': 'Water Coverage',
    'sewerageCoverage': 'Sewerage Coverage',
    'wasteManagementCoverage': 'Waste Mgmt',
    'aqi': 'AQI',
    'greenSpacePct': 'Green Space %',
    'floodRisk': 'Flood Risk',
    'distanceToHospital': 'Hospital Distance',
    'distanceToSchool': 'School Distance',
    'avgMonthlyIncome': 'Avg Monthly Income',
    'landMarketValuation': 'Land Valuation',
    'infraCapitalCostIndex': 'CapEx Cost Index',
}


def main():
    with open(DATA_PATH, 'r', encoding='utf-8') as f:
        cities = json.load(f)

    X = np.array([[float(c['params'][k]) for k in FEATURE_KEYS] for c in cities], dtype=float)
    y_score = np.array([float(c['urban_priority_score']) for c in cities], dtype=float)
    y_tier = np.array([str(c['priority_tier']) for c in cities])

    # Evaluate candidate regressors with 5-fold cross-validation
    candidates = {
        'Ridge': Pipeline([('scaler', StandardScaler()), ('reg', Ridge(alpha=1.0))]),
        'RandomForestRegressor': Pipeline([
            ('scaler', StandardScaler()),
            ('reg', RandomForestRegressor(n_estimators=200, max_depth=8, random_state=42))
        ]),
        'GradientBoostingRegressor': Pipeline([
            ('scaler', StandardScaler()),
            ('reg', GradientBoostingRegressor(n_estimators=150, max_depth=3, learning_rate=0.06, random_state=42))
        ]),
    }

    best_name = None
    best_cv_r2 = -999.0
    best_pipeline = None

    print('--- 5-Fold Cross-Validation Results ---')
    kf = KFold(n_splits=5, shuffle=True, random_state=42)
    for name, pipe in candidates.items():
        cv_scores = cross_val_score(pipe, X, y_score, cv=kf, scoring='r2')
        mean_cv = float(np.mean(cv_scores))
        print(f'{name:28s} | CV R2 = {mean_cv:.4f}')
        if mean_cv > best_cv_r2:
            best_cv_r2 = mean_cv
            best_name = name
            best_pipeline = pipe

    # Fit best regressor on full dataset
    best_pipeline.fit(X, y_score)
    preds = best_pipeline.predict(X)
    train_r2 = float(r2_score(y_score, preds))
    train_rmse = float(np.sqrt(mean_squared_error(y_score, preds)))

    # Extract feature importances / coefficients
    reg_step = best_pipeline.named_steps['reg']
    if hasattr(reg_step, 'feature_importances_'):
        importances = reg_step.feature_importances_
    elif hasattr(reg_step, 'coef_'):
        raw_coef = np.abs(reg_step.coef_)
        importances = raw_coef / np.maximum(1e-9, np.sum(raw_coef))
    else:
        importances = np.ones(len(FEATURE_KEYS)) / len(FEATURE_KEYS)

    feature_drivers = sorted(
        [
            {
                'key': k,
                'label': FEATURE_LABELS[k],
                'weight': round(float(importances[idx]) * 100, 2),
            }
            for idx, k in enumerate(FEATURE_KEYS)
        ],
        key=lambda d: abs(d['weight']),
        reverse=True,
    )

    # Fit Risk Tier Classifier
    clf_pipeline = Pipeline([
        ('scaler', StandardScaler()),
        ('clf', RandomForestClassifier(n_estimators=200, max_depth=8, random_state=42))
    ])
    skf = StratifiedKFold(n_splits=4, shuffle=True, random_state=42)
    clf_cv_acc = float(np.mean(cross_val_score(clf_pipeline, X, y_tier, cv=skf, scoring='accuracy')))
    clf_pipeline.fit(X, y_tier)
    clf_train_acc = float(accuracy_score(y_tier, clf_pipeline.predict(X)))

    # Fit NearestNeighbors for city similarity
    knn_scaler = StandardScaler()
    X_scaled = knn_scaler.fit_transform(X)
    knn_model = NearestNeighbors(n_neighbors=min(5, len(cities)), metric='euclidean')
    knn_model.fit(X_scaled)

    city_meta = [
        {
            'city_name': c['city_name'],
            'state': c['state'],
            'priority_tier': c['priority_tier'],
            'urban_priority_score': float(c['urban_priority_score']),
        }
        for c in cities
    ]

    bundle = {
        'feature_keys': FEATURE_KEYS,
        'feature_labels': FEATURE_LABELS,
        'regressor_name': best_name,
        'regressor': best_pipeline,
        'classifier': clf_pipeline,
        'knn_scaler': knn_scaler,
        'knn_model': knn_model,
        'city_meta': city_meta,
        'metrics': {
            'n_samples': len(cities),
            'n_features': len(FEATURE_KEYS),
            'cv_r2': round(best_cv_r2, 3),
            'train_r2': round(train_r2, 3),
            'train_rmse': round(train_rmse, 2),
            'clf_cv_accuracy': round(clf_cv_acc, 3),
            'clf_train_accuracy': round(clf_train_acc, 3),
        },
        'top_drivers': feature_drivers,
    }

    joblib.dump(bundle, BUNDLE_PATH)
    print(f'\nSaved scikit-learn bundle to: {BUNDLE_PATH}')
    print(f'Selected Regressor: {best_name} | Train R2={train_r2:.3f}, CV R2={best_cv_r2:.3f}, RMSE={train_rmse:.2f}')
    print(f'Classifier: RandomForestClassifier | CV Acc={clf_cv_acc:.3f}, Train Acc={clf_train_acc:.3f}')


if __name__ == '__main__':
    main()
