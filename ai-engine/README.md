# AI Engine — EV Care & Charge

FastAPI inference service that powers the four AI battery components:

1. **SOH estimation** (state of health, %)
2. **Degradation prediction** (rate per 100 cycles, remaining useful life)
3. **Anomaly detection** (Isolation Forest + deterministic safety rules)
4. **Maintenance recommendation** (priority + plain-language next step)

> **Demo models.** They are trained on a synthetic, physics-inspired dataset, not on real customer batteries. Outputs are decision support and **not** a certified battery safety inspection.

## Layout

```
ai-engine/
├── main.py                   FastAPI app (inference + model card)
├── start.mjs                 Launcher used by `npm run dev:ai`
├── find-python.mjs           Locates .tools/python or a system Python
├── train.mjs                 Node wrapper around the training script
├── requirements.txt
├── training/
│   └── train_models.py       Synthetic data generation + training + metrics
├── datasets/
│   └── demo_synthetic_battery_data.csv
└── models/
    ├── soh_model.joblib
    ├── anomaly_model.joblib
    └── metrics.json
```

## Run

```powershell
# from the repository root
npm run dev:ai            # starts uvicorn on 127.0.0.1:8000
npm run train:ai          # regenerates the synthetic dataset and retrains
```

Or directly:

```powershell
.tools\python\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000
# from ai-engine/
```

If the artifacts are missing, the API returns HTTP 503 with a message to run `npm run train:ai`.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| `GET` | `/health` | Liveness + whether models are loaded |
| `GET` | `/model-info` | Model cards, metrics, thresholds, dataset disclosure |
| `POST` | `/predict` | Full analysis for one battery reading |

Example request body:

```json
{
  "chemistry": "LFP",
  "capacity_kwh": 40.5,
  "nominal_voltage": 318,
  "cycle_count": 412,
  "soh_measured": 89.4,
  "soc": 67,
  "voltage": 331.2,
  "current": -38.5,
  "temperature": 33.8,
  "cell_voltage_min": 3.182,
  "cell_voltage_max": 3.196,
  "internal_resistance_mohm": 42.3,
  "avg_dod": 0.62,
  "fast_charge_share": 0.24,
  "age_months": 30
}
```

The response includes `soh_estimate`, `soh_confidence`, `degradation_rate_per_100_cycles`, `predicted_soh_next_100_cycles`, `remaining_cycles_to_80`, `anomaly_score`, `is_anomaly`, `anomaly_flags`, `risk_level`, `maintenance_recommendation`, `recommendation_priority`, an `explanation` (summary + top contributing factors), both model versions and the disclaimer.

## Models

| Component | Algorithm | Features |
| --- | --- | --- |
| SOH regressor | `RandomForestRegressor` | cycle_count, avg/max temperature, avg_dod, fast_charge_share, capacity_kwh, nominal_voltage, internal_resistance_mohm, cell_imbalance_mv, age_months |
| Anomaly detector | `IsolationForest` + rule layer | temperature, cell imbalance mV, voltage deviation %, abs current, internal resistance |

Deterministic rules force an anomaly (and often critical risk) regardless of the statistical score:

- temperature ≥ 55 °C flagged, ≥ 60 °C critical
- cell imbalance ≥ 100 mV flagged, ≥ 150 mV critical
- pack voltage deviation > 9 % flagged, > 15 % critical

Risk levels combine estimated SOH, anomaly evidence, degradation rate and remaining cycles.

## Metrics (synthetic held-out test set)

| Metric | Value |
| --- | --- |
| SOH MAE | 0.654 % |
| SOH RMSE | 1.186 % |
| SOH R² | 0.9939 |
| Test samples | 1,800 |
| Training rows | 9,000 |

These numbers show the pipeline works on its own synthetic data. They say **nothing** about real-world accuracy. For any real deployment, retrain on labelled ageing data (for example NASA PCoE or NREL datasets) and validate against known outcomes.

## Model versions

- SOH: `evcare-soh-rf-v1.0-synthetic`
- Anomaly: `evcare-anomaly-if-v1.0-synthetic`
- Node fallback (when Python is offline): `evcare-soh-fallback-v1.0`, engine label `node_fallback`

Every prediction stored by the backend keeps the model version and the reading source so results remain traceable.
