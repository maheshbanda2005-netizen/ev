"""
EV Care & Charge – AI engine training pipeline
================================================
Trains two models on a *physics-inspired synthetic demonstration dataset*:

1. Battery SOH estimator        -> RandomForestRegressor
2. Sensor anomaly detector      -> IsolationForest + deterministic safety rules

IMPORTANT DISCLOSURE
--------------------
The dataset is generated from a transparent degradation formula. It is useful for
demonstrating the end-to-end ML workflow, but it is NOT real-world validated and
must never be used as a certified battery safety diagnosis. To retrain with real
data, replace `generate_soh_dataset` with a loader for a labelled dataset such as
NASA PCoE / NREL battery ageing data and keep the same feature columns.
"""
from __future__ import annotations

import json
import os
from datetime import datetime, timezone

import joblib
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest, RandomForestRegressor
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
MODELS_DIR = os.path.join(BASE_DIR, "models")
DATASETS_DIR = os.path.join(BASE_DIR, "datasets")
MODEL_VERSION = "evcare-soh-rf-v1.0-synthetic"
ANOMALY_VERSION = "evcare-anomaly-if-v1.0-synthetic"

SOH_FEATURES = [
    "cycle_count",
    "avg_temperature_c",
    "max_temperature_c",
    "avg_dod",
    "fast_charge_share",
    "capacity_kwh",
    "nominal_voltage",
    "internal_resistance_mohm",
    "cell_imbalance_mv",
    "age_months",
]

ANOMALY_FEATURES = [
    "temperature_c",
    "cell_imbalance_mv",
    "voltage_deviation_pct",
    "abs_current_a",
    "internal_resistance_mohm",
]

FEATURE_LABELS = {
    "cycle_count": "Cycle count",
    "avg_temperature_c": "Average operating temperature",
    "max_temperature_c": "Peak temperature",
    "avg_dod": "Depth of discharge",
    "fast_charge_share": "Fast-charging share",
    "capacity_kwh": "Pack capacity",
    "nominal_voltage": "Nominal voltage",
    "internal_resistance_mohm": "Internal resistance",
    "cell_imbalance_mv": "Cell voltage imbalance",
    "age_months": "Battery age",
    "temperature_c": "Temperature",
    "voltage_deviation_pct": "Voltage deviation",
    "abs_current_a": "Current magnitude",
}


def generate_soh_dataset(n_samples: int = 9000, seed: int = 42) -> pd.DataFrame:
    """Physics-inspired synthetic degradation data (illustrative only)."""
    rng = np.random.default_rng(seed)

    cycle_count = rng.integers(0, 2600, n_samples)
    avg_temperature_c = np.clip(rng.normal(29, 6.5, n_samples), 12, 50)
    max_temperature_c = np.clip(
        avg_temperature_c + rng.gamma(2.5, 5.0, n_samples), avg_temperature_c, 70
    )
    avg_dod = np.clip(rng.normal(0.78, 0.14, n_samples), 0.3, 1.0)
    fast_charge_share = np.clip(rng.beta(1.6, 4.5, n_samples), 0.0, 1.0)
    capacity_kwh = np.clip(rng.choice([2.5, 3.5, 4.0, 8.0, 30.0, 40.5, 50.0, 75.0], n_samples), 1.5, 120)
    nominal_voltage = np.clip(rng.choice([48.0, 51.2, 60.0, 96.0, 318.0, 350.0, 400.0], n_samples), 40, 800)
    internal_resistance_mohm = np.clip(
        25 + cycle_count * 0.018 + np.clip(avg_temperature_c - 25, 0, None) * 1.1 + rng.normal(0, 6, n_samples),
        12,
        160,
    )
    cell_imbalance_mv = np.clip(
        rng.gamma(2.0, 8.0, n_samples) + np.clip(cycle_count / 300, 0, 12) + np.clip(avg_temperature_c - 32, 0, 20),
        3,
        120,
    )
    age_months = np.clip(cycle_count / rng.uniform(35, 110, n_samples) + rng.uniform(0, 8, n_samples), 1, 96)

    # Transparent illustrative degradation model (values in percentage points).
    temp_factor = np.exp(0.03 * (avg_temperature_c - 25))
    cycle_fade = 0.022 * cycle_count * (0.7 + 0.9 * avg_dod) * temp_factor * (1 + 0.3 * fast_charge_share)
    calendar_fade = 0.05 * age_months * np.exp(0.02 * (avg_temperature_c - 25))
    peak_temp_penalty = 0.04 * np.clip(max_temperature_c - 50, 0, None) ** 1.5
    imbalance_penalty = 0.008 * np.clip(cell_imbalance_mv - 45, 0, None)
    noise = rng.normal(0, 0.7, n_samples)

    soh = 100 - cycle_fade - calendar_fade - peak_temp_penalty - imbalance_penalty + noise
    soh = np.clip(soh, 52, 100)

    df = pd.DataFrame(
        {
            "cycle_count": cycle_count,
            "avg_temperature_c": avg_temperature_c.round(2),
            "max_temperature_c": max_temperature_c.round(2),
            "avg_dod": avg_dod.round(3),
            "fast_charge_share": fast_charge_share.round(3),
            "capacity_kwh": capacity_kwh,
            "nominal_voltage": nominal_voltage,
            "internal_resistance_mohm": internal_resistance_mohm.round(2),
            "cell_imbalance_mv": cell_imbalance_mv.round(2),
            "age_months": age_months.round(1),
            "soh_pct": soh.round(2),
        }
    )
    return df


def generate_normal_operation_dataset(n_samples: int = 5000, seed: int = 7) -> pd.DataFrame:
    """Normal operating envelope for unsupervised anomaly detection."""
    rng = np.random.default_rng(seed)
    temperature_c = np.clip(rng.normal(32, 6, n_samples), 16, 54)
    cell_imbalance_mv = np.clip(np.abs(rng.normal(18, 11, n_samples)), 0, 82)
    voltage_deviation_pct = np.clip(np.abs(rng.normal(0, 3.2, n_samples)), 0, 11)
    abs_current_a = np.clip(rng.gamma(2.5, 22, n_samples), 0, 260)
    internal_resistance_mohm = np.clip(rng.normal(48, 14, n_samples), 15, 110)
    return pd.DataFrame(
        {
            "temperature_c": temperature_c.round(2),
            "cell_imbalance_mv": cell_imbalance_mv.round(2),
            "voltage_deviation_pct": voltage_deviation_pct.round(2),
            "abs_current_a": abs_current_a.round(2),
            "internal_resistance_mohm": internal_resistance_mohm.round(2),
        }
    )


def train() -> dict:
    os.makedirs(MODELS_DIR, exist_ok=True)
    os.makedirs(DATASETS_DIR, exist_ok=True)

    # ---------- SOH estimator ----------
    df = generate_soh_dataset()
    sample_path = os.path.join(DATASETS_DIR, "demo_synthetic_battery_data.csv")
    df.to_csv(sample_path, index=False)

    X = df[SOH_FEATURES]
    y = df["soh_pct"]
    X_train, X_test, y_train, y_test = train_test_split(X, y, test_size=0.2, random_state=42)

    rf = RandomForestRegressor(
        n_estimators=260,
        max_depth=16,
        min_samples_leaf=3,
        max_features=0.85,
        random_state=42,
        n_jobs=1,
    )
    rf.fit(X_train, y_train)
    preds = rf.predict(X_test)

    mae = float(mean_absolute_error(y_test, preds))
    rmse = float(np.sqrt(mean_squared_error(y_test, preds)))
    r2 = float(r2_score(y_test, preds))

    # ---------- Anomaly detector ----------
    normal = generate_normal_operation_dataset()
    scaler = StandardScaler().fit(normal[ANOMALY_FEATURES])
    scaled = scaler.transform(normal[ANOMALY_FEATURES])
    iso = IsolationForest(
        n_estimators=220,
        contamination=0.035,
        random_state=42,
        n_jobs=1,
    ).fit(scaled)
    raw_scores = -iso.score_samples(scaled)
    calibration = {
        "p50": float(np.percentile(raw_scores, 50)),
        "p95": float(np.percentile(raw_scores, 95)),
        "p99": float(np.percentile(raw_scores, 99)),
    }

    soh_bundle = {
        "model": rf,
        "features": SOH_FEATURES,
        "feature_means": X_train.mean().to_dict(),
        "feature_stds": X_train.std().replace(0, 1).to_dict(),
        "feature_importances": dict(zip(SOH_FEATURES, [float(v) for v in rf.feature_importances_])),
        "model_version": MODEL_VERSION,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "training_rows": int(len(df)),
    }
    anomaly_bundle = {
        "model": iso,
        "scaler": scaler,
        "features": ANOMALY_FEATURES,
        "calibration": calibration,
        "model_version": ANOMALY_VERSION,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "training_rows": int(len(normal)),
    }
    joblib.dump(soh_bundle, os.path.join(MODELS_DIR, "soh_model.joblib"))
    joblib.dump(anomaly_bundle, os.path.join(MODELS_DIR, "anomaly_model.joblib"))

    metrics = {
        "model_version": MODEL_VERSION,
        "anomaly_model_version": ANOMALY_VERSION,
        "trained_at": datetime.now(timezone.utc).isoformat(),
        "soh_model": {
            "algorithm": "RandomForestRegressor",
            "target": "State of Health (%)",
            "features": SOH_FEATURES,
            "feature_importances": soh_bundle["feature_importances"],
            "metrics": {
                "test_mae_pct": round(mae, 3),
                "test_rmse_pct": round(rmse, 3),
                "test_r2": round(r2, 4),
                "test_samples": int(len(y_test)),
            },
            "training_rows": int(len(df)),
        },
        "anomaly_model": {
            "algorithm": "IsolationForest + deterministic safety rules",
            "features": ANOMALY_FEATURES,
            "contamination": 0.035,
            "training_rows": int(len(normal)),
        },
        "dataset": {
            "name": "Physics-inspired synthetic battery degradation demo dataset",
            "source": "Generated by ai-engine/training/train_models.py",
            "is_synthetic": True,
            "rows": int(len(df)),
            "description": (
                "Synthetic readings produced from a transparent degradation formula. "
                "For real deployments, retrain on labelled battery ageing data (e.g. NASA PCoE, NREL) "
                "and validate against known outcomes."
            ),
        },
        "disclaimer": (
            "Demo AI models. Estimates are illustrative, not a certified battery safety inspection, "
            "and must not be used as the sole basis for safety or warranty decisions."
        ),
    }
    with open(os.path.join(MODELS_DIR, "metrics.json"), "w", encoding="utf-8") as f:
        json.dump(metrics, f, indent=2)

    print("Training complete")
    print(f"  SOH model : MAE={mae:.3f}%  RMSE={rmse:.3f}%  R2={r2:.4f}  rows={len(df)}")
    print(f"  Anomaly   : calibrated p50={calibration['p50']:.4f} p99={calibration['p99']:.4f} rows={len(normal)}")
    print(f"  Artifacts : {MODELS_DIR}")
    return metrics


if __name__ == "__main__":
    train()
