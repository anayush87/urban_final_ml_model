# Smart Urban Planning Decision Support System (`final project`)

A human-centred, **light-theme** Municipal Decision Support System built with **HTML5, CSS3, Vanilla JS, Chart.js (CDN), HTML5 Canvas**, and a **Node.js 18+ / Express 4** REST API using a transparent, **rule-based assessment engine** backed by **146 Indian cities** from `data/indian_cities_presets.json`.

---

## 📂 Project Structure

```text
final project/
├── package.json                                  # Node.js 18+ / Express 4 dependencies & npm start
├── server.js                                     # Express entrypoint mounting public/ & routes/
├── README.md                                     # Architecture, Workflow & Decision Trees
├── data/                                         # DATA NODE
│   ├── indian_cities_presets.json                # 146 Indian cities mapped to 20 parameters
│   ├── master_indian_smart_cities_comprehensive.csv
│   └── indian_city_ward_zone_planning_dataset.csv
├── engine/                                       # RULE ENGINE NODE
│   └── ruleEngine.js                             # Deterministic 8-domain & Stress Index engine
├── ml_model/                                     # ML MODEL NODE
│   └── mlPredictor.js                            # KNN (k=3) Indian city similarity & score predictor
├── ai_model/                                     # AI ADVISOR NODE
│   └── aiAdvisor.js                              # Executive narrative & CapEx trade-off synthesizer
├── routes/                                       # API ROUTER NODE
│   └── api.js                                    # /api/health, /api/cities, /api/predict
└── public/                                       # LIGHT-THEME FRONTEND NODE
    ├── index.html                                # Dashboard UI (Chart.js + Canvas)
    ├── style.css                                 # Clean light-theme stylesheet
    └── script.js                                 # Form validation, API calls, Radar & Zoning Canvas
```

---

## 🚀 Quick Start

```bash
cd "d:\cap_dataset\final project"
npm install
npm start
```

Open **http://localhost:5000** in your browser.

---

## 🔄 System Workflow

```mermaid
flowchart LR
    A["1. Indian Cities CSV\n(146 Cities · 114 Cols)"] --> B["2. Preset Mapper\n(data/indian_cities_presets.json)"]
    B --> C["3. Light-Theme UI\n(public/index.html + script.js)"]
    C -->|"Select City or Tune 20 Params\n(Inline Range Validation)"| D["4. Express 4 REST API\nPOST /api/predict"]
    D -->|"JSON Response:\nStress, 8 Domains, Benchmarks, Projects"| E["5. Visualisations\nChart.js Radar + HTML5 Canvas Zoning"]
```

---

## 🌳 Decision Tree 1: Why We Chose This Architecture

```mermaid
flowchart TD
    Q1{"Need explainable municipal\npolicy decisions?"}
    Q1 -->|"Yes — planners & engineers\nmust audit every threshold"| A1["Rule-Based Engine\n(Explicit formulas, zero black-box ML)"]
    Q1 -->|"No — opaque prediction ok"| A2["ML / scikit-learn (Rejected)"]

    Q2{"Deployment & runtime\nsimplicity?"}
    A1 --> Q2
    Q2 -->|"Single command (npm start),\nno Python/venv overhead"| B1["Node.js 18+ & Express 4\n(JSON REST API)"]
    Q2 -->|"Multi-service Python + Node"| B2["2-Terminal Microservice (Rejected)"]

    Q3{"Frontend stack for\nfast municipal adoption?"}
    B1 --> Q3
    Q3 -->|"Zero build step, instant load,\nlight-theme readability"| C1["HTML5 + CSS3 + Vanilla JS\n+ Chart.js CDN + Canvas"]
    Q3 -->|"Heavy bundler / complex state"| C2["React/Webpack (Unnecessary here)"]
```

### Key Architectural Justifications
1. **Rule-Based Engine over ML**: Municipal authorities cannot justify capital allocations to citizens or statutory bodies using black-box weights. Explicit thresholds (MoHUA SLB, URDPFI 2014, CPCB NAAQS, WHO, NDMA) make every score auditable.
2. **Node.js 18+ / Express 4 + JSON**: Single-process server (`npm start`) serves both static frontend assets and `GET /api/health`, `GET /api/cities`, `POST /api/predict`.
3. **Vanilla JS + Chart.js (CDN) + HTML5 Canvas**: Zero build tooling required; light-theme UI (`#f4f7fb` / `#ffffff`) ensures high contrast for daytime municipal office use and printed reports.

---

## 🧠 Decision Tree 2: How the Rule-Based Engine Works

```mermaid
flowchart TD
    IN["Input: 20 Parameters\n(JSON body or City Preset)"] --> VAL["Step 1: Validate & Clamp\nto Allowed Ranges"]
    VAL --> DOM["Step 2: Compute 8 Domain Scores (0–100)\nDemographic, Land Use, Transport, Infra,\nEnvironment, Disaster, Services, Economic"]
    DOM --> STR["Step 3: Compute Urban Stress Index (0–100)\n6 Penalty Drivers: AQI>100, Green<15%,\nWater<100%, Sewer<100%, Congestion>35%, Flood>=25"]
    STR --> TIER{"Step 4: Classify Risk Level"}
    TIER -->|"0 – 19"| T1["Low Risk"]
    TIER -->|"20 – 37"| T2["Moderate Risk"]
    TIER -->|"38 – 59"| T3["High Risk"]
    TIER -->|"60 – 100"| T4["Critical Risk"]
    TIER --> BEN["Step 5: 6 Benchmark Checks\n(Pass / Needs Improvement / Significant Gap)"]
    BEN --> PROJ["Step 6: Prioritise 5 Capital Projects\n(Critical / High / Medium / Low)"]
```

---

## 📡 REST API Endpoints

- `GET /api/health` — Returns `{ status: "ONLINE", service: "Smart Urban Planning DSS", engine: "rule-based", timestamp }`.
- `GET /api/cities` — Returns the 146 Indian city presets from `data/indian_cities_presets.json`.
- `POST /api/predict` — Accepts any subset of the 20 parameter keys and returns `params`, `urgency`, `compositeInfrastructureScore`, `equilibriumDimensions`, `benchmarks`, `projects`, and `validationWarnings`.
