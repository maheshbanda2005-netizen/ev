"""
EV Care & Charge – FastAPI ML inference service
Run: uvicorn main:app --host 127.0.0.1 --port 8000

Endpoints
---------
GET  /health       -> liveness + model availability
GET  /model-info   -> model cards, metrics and disclosure
POST /predict      -> battery SOH estimate, degradation forecast, anomaly score,
                      maintenance recommendation and explainability factors

The bundled models are trained on a physics-inspired SYNTHETIC demonstration
dataset. Outputs are illustrative and never a certified safety diagnosis.
"""
from __future__ import annotations

import json
import math
import os
from datetime import datetime, timezone
from typing import Any, Optional

import joblib
import numpy as np
from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
MODELS_DIR = os.path.join(BASE_DIR, "models")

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

ANOMALY_THRESHOLD = 0.6
DISCLAIMER = (
    "Demo AI estimate. This is not a certified battery safety inspection and must not be used "
    "as the sole basis for safety, repair or warranty decisions."
)
SAFETY_NOTICE = (
    "AI output is advisory only. If a battery shows swelling, smoke, a burning smell, unusual heat or "
    "physical damage, stop charging immediately, keep people away and contact a qualified high-voltage "
    "technician. Never open, dismantle or repair a high-voltage battery yourself."
)

app = FastAPI(
    title="EV Care & Charge AI Engine",
    version="1.0.0",
    description="Battery SOH estimation, degradation projection, anomaly detection and maintenance recommendations.",
)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

_bundles: dict[str, Any] = {}


def load_bundles() -> dict[str, Any]:
    global _bundles
    if _bundles:
        return _bundles
    soh_path = os.path.join(MODELS_DIR, "soh_model.joblib")
    anomaly_path = os.path.join(MODELS_DIR, "anomaly_model.joblib")
    metrics_path = os.path.join(MODELS_DIR, "metrics.json")
    if not (os.path.exists(soh_path) and os.path.exists(anomaly_path) and os.path.exists(metrics_path)):
        raise HTTPException(status_code=503, detail="Model artifacts are missing. Run `npm run train:ai`.")
    with open(metrics_path, "r", encoding="utf-8") as f:
        metrics = json.load(f)
    _bundles = {
        "soh": joblib.load(soh_path),
        "anomaly": joblib.load(anomaly_path),
        "metrics": metrics,
    }
    return _bundles


class HistoryPoint(BaseModel):
    soh: Optional[float] = None
    cycle_count: Optional[int] = None
    temperature: Optional[float] = None
    voltage: Optional[float] = None
    soc: Optional[float] = None
    recorded_at: Optional[str] = None


class PredictRequest(BaseModel):
    battery_id: Optional[str] = None
    chemistry: Optional[str] = None
    capacity_kwh: Optional[float] = Field(default=None, ge=0, le=2000)
    nominal_voltage: Optional[float] = Field(default=None, ge=0, le=1500)
    cycle_count: Optional[int] = Field(default=None, ge=0, le=20000)
    soh_measured: Optional[float] = Field(default=None, ge=0, le=120)
    soc: Optional[float] = Field(default=None, ge=0, le=100)
    voltage: Optional[float] = Field(default=None, ge=0, le=1500)
    current: Optional[float] = Field(default=None, ge=-2000, le=2000)
    temperature: Optional[float] = Field(default=None, ge=-40, le=150)
    cell_voltage_min: Optional[float] = Field(default=None, ge=0, le=10)
    cell_voltage_max: Optional[float] = Field(default=None, ge=0, le=10)
    internal_resistance_mohm: Optional[float] = Field(default=None, ge=0, le=2000)
    avg_dod: Optional[float] = Field(default=None, ge=0, le=1)
    fast_charge_share: Optional[float] = Field(default=None, ge=0, le=1)
    age_months: Optional[float] = Field(default=None, ge=0, le=400)
    history: list[HistoryPoint] = Field(default_factory=list)


def _clip(value: float, low: float, high: float) -> float:
    return float(max(low, min(high, value)))


def _sigmoid(x: float) -> float:
    if x < -60:
        return 0.0
    if x > 60:
        return 1.0
    return 1.0 / (1.0 + math.exp(-x))


def _safe_mean(values: list[Optional[float]]) -> Optional[float]:
    clean = [float(v) for v in values if v is not None and math.isfinite(float(v))]
    return float(np.mean(clean)) if clean else None


def _build_features(req: PredictRequest) -> tuple[dict[str, float], list[str], float]:
    """Return model features, list of defaulted fields and actual battery age info."""
    history = req.history or []
    hist_temps = [h.temperature for h in history if h.temperature is not None]
    hist_cycles = [h.cycle_count for h in history if h.cycle_count is not None]
    defaulted: list[str] = []

    def pick(value: Optional[float], fallback: float, name: str) -> float:
        if value is None:
            defaulted.append(name)
            return fallback
        return float(value)

    cycle_count = req.cycle_count
    if cycle_count is None and hist_cycles:
        cycle_count = int(max(hist_cycles))
    if cycle_count is None:
        defaulted.append("cycle_count")
        cycle_count = 0

    capacity_kwh = pick(req.capacity_kwh, 4.0, "capacity_kwh")
    nominal_voltage = pick(req.nominal_voltage, 51.2, "nominal_voltage")

    temps_for_avg = [t for t in [req.temperature, *hist_temps] if t is not None]
    avg_temperature_c = float(np.mean(temps_for_avg)) if temps_for_avg else 30.0
    if not temps_for_avg:
        defaulted.append("avg_temperature_c")
    temps_for_max = [t for t in [req.temperature, *hist_temps, avg_temperature_c] if t is not None]
    max_temperature_c = float(max(temps_for_max))

    if req.cell_voltage_min is not None and req.cell_voltage_max is not None:
        cell_imbalance_mv = max(0.0, (req.cell_voltage_max - req.cell_voltage_min) * 1000.0)
    else:
        defaulted.append("cell_imbalance_mv")
        cell_imbalance_mv = 20.0

    internal_resistance = pick(req.internal_resistance_mohm, 45.0, "internal_resistance_mohm")
    avg_dod = pick(req.avg_dod, 0.7, "avg_dod")
    fast_charge_share = pick(req.fast_charge_share, 0.2, "fast_charge_share")
    age_months = pick(req.age_months, max(6.0, min(96.0, cycle_count / 55.0 + 6.0)), "age_months")

    features = {
        "cycle_count": float(cycle_count),
        "avg_temperature_c": _clip(avg_temperature_c, -20, 80),
        "max_temperature_c": _clip(max_temperature_c, -20, 90),
        "avg_dod": _clip(avg_dod, 0.1, 1.0),
        "fast_charge_share": _clip(fast_charge_share, 0.0, 1.0),
        "capacity_kwh": _clip(capacity_kwh, 0.5, 2000),
        "nominal_voltage": _clip(nominal_voltage, 12, 1500),
        "internal_resistance_mohm": _clip(internal_resistance, 1, 2000),
        "cell_imbalance_mv": _clip(cell_imbalance_mv, 0, 1000),
        "age_months": _clip(age_months, 0, 400),
    }
    return features, defaulted, age_months


def _compute_anomaly(req: PredictRequest, bundle: dict[str, Any]) -> dict[str, Any]:
    temperature = float(req.temperature if req.temperature is not None else 30.0)
    if req.cell_voltage_min is not None and req.cell_voltage_max is not None:
        imbalance = max(0.0, (req.cell_voltage_max - req.cell_voltage_min) * 1000.0)
    else:
        imbalance = 0.0

    nominal = float(req.nominal_voltage or req.voltage or 51.2)
    soc = float(req.soc if req.soc is not None else 60.0)
    voltage = float(req.voltage if req.voltage is not None else nominal * (0.90 + 0.12 * soc / 100.0))
    expected_voltage = nominal * (0.90 + 0.12 * soc / 100.0)
    if req.voltage is None:
        voltage_dev = 0.0
    else:
        voltage_dev = abs(voltage - expected_voltage) / max(nominal, 1.0) * 100.0
    abs_current = abs(float(req.current or 0.0))
    ir = float(req.internal_resistance_mohm if req.internal_resistance_mohm is not None else 45.0)

    features = bundle["features"]
    vector = np.array([[temperature, imbalance, voltage_dev, abs_current, ir]], dtype=float)
    scaled = bundle["scaler"].transform(vector)
    raw = float(-bundle["model"].score_samples(scaled)[0])
    cal = bundle["calibration"]
    span = max(cal["p99"] - cal["p50"], 1e-6)
    model_component = _clip((raw - cal["p50"]) / span, 0.0, 1.5) * 0.55

    flags: list[str] = []
    rule_boost = 0.0
    critical = False

    if temperature >= 60:
        critical = True
        flags.append(f"Critical battery temperature ({temperature:.1f} °C; threshold 60 °C)")
        rule_boost += 0.9
    elif temperature >= 55:
        flags.append(f"High battery temperature ({temperature:.1f} °C; threshold 55 °C)")
        rule_boost += 0.45
    elif temperature >= 45:
        flags.append(f"Elevated battery temperature ({temperature:.1f} °C)")
        rule_boost += 0.16

    if imbalance >= 150:
        critical = True
        flags.append(f"Severe cell voltage imbalance ({imbalance:.0f} mV; threshold 150 mV)")
        rule_boost += 0.9
    elif imbalance >= 100:
        flags.append(f"High cell voltage imbalance ({imbalance:.0f} mV; threshold 100 mV)")
        rule_boost += 0.45
    elif imbalance >= 60:
        flags.append(f"Rising cell voltage imbalance ({imbalance:.0f} mV)")
        rule_boost += 0.18

    if voltage_dev > 15:
        critical = True
        flags.append(f"Abnormal pack voltage deviation ({voltage_dev:.1f}% from expected)")
        rule_boost += 0.85
    elif voltage_dev > 9:
        flags.append(f"Pack voltage differs from expected ({voltage_dev:.1f}%)")
        rule_boost += 0.28

    if abs_current > 400:
        flags.append(f"Very high current draw ({abs_current:.0f} A)")
        rule_boost += 0.2

    score = float(_clip(max(model_component + rule_boost, 0.98 if critical else 0.0), 0.0, 1.0))
    is_anomaly = bool(score >= ANOMALY_THRESHOLD)

    return {
        "anomaly_score": round(score, 3),
        "is_anomaly": is_anomaly,
        "anomaly_flags": flags,
        "critical_rule_triggered": critical,
        "model_component": round(model_component, 3),
        "features_used": {
            "temperature_c": round(temperature, 2),
            "cell_imbalance_mv": round(imbalance, 2),
            "voltage_deviation_pct": round(voltage_dev, 2),
            "abs_current_a": round(abs_current, 2),
            "internal_resistance_mohm": round(ir, 2),
        },
    }


def _trend(req: PredictRequest, features: dict[str, float]) -> tuple[float, str, int]:
    """Return degradation rate (% SOH per 100 cycles), its source, and points used."""
    points: list[tuple[float, float]] = []
    for h in req.history or []:
        if h.soh is not None and h.cycle_count is not None:
            points.append((float(h.cycle_count), float(h.soh)))
    if req.soh_measured is not None and req.cycle_count is not None:
        points.append((float(req.cycle_count), float(req.soh_measured)))

    # De-duplicate by cycle count (keep last / newest reported) and require a usable cycle span.
    by_cycle: dict[float, float] = {}
    for cycle, soh in sorted(points, key=lambda p: p[0]):
        by_cycle[cycle] = soh
    cleaned = sorted(by_cycle.items(), key=lambda p: p[0])
    unique_cycles = sorted({c for c, _ in cleaned})
    if len(unique_cycles) >= 3 and (unique_cycles[-1] - unique_cycles[0]) >= 15:
        xs = np.array([c for c, _ in cleaned], dtype=float)
        ys = np.array([s for _, s in cleaned], dtype=float)
        slope, _ = np.polyfit(xs, ys, 1)
        rate = _clip(float(slope) * 100.0, -5.0, 0.25)
        return round(rate, 3), "history_linear_fit", len(cleaned)

    temp_factor = math.exp(0.03 * (features["avg_temperature_c"] - 25.0))
    per_cycle = 0.022 * (0.7 + 0.9 * features["avg_dod"]) * temp_factor * (1 + 0.3 * features["fast_charge_share"])
    return round(-per_cycle * 100.0, 3), "model_prior_from_operating_conditions", 0


def _recommendation(risk: str, soh: float, anomaly: dict[str, Any], rate: float) -> tuple[str, str]:
    flags = anomaly["anomaly_flags"]
    flag_text = (" Specific observations: " + "; ".join(flags) + ".") if flags else ""
    if risk == "critical":
        return (
            "urgent",
            "Stop charging and isolate the vehicle. Do not continue regular use of this battery. Arrange an "
            "inspection by a qualified high-voltage EV technician immediately." + flag_text +
            " If there is smoke, fire, swelling or a burning smell, move people away and contact emergency services.",
        )
    if risk == "high":
        return (
            "schedule",
            "Book a qualified battery inspection before further regular use. Avoid fast charging until the pack "
            "has been checked." + flag_text,
        )
    if risk == "moderate":
        return (
            "monitor",
            "Schedule a battery health inspection within the next 2–4 weeks. Monitor temperature and cell balance, "
            "and reduce frequent fast charging." + flag_text,
        )
    return (
        "routine",
        "Battery readings are within the expected range of the demo model. Continue routine checks every 3 months, "
        "keep the pack within its operating temperature range and follow the manufacturer's charging guidance.",
    )


@app.get("/health")
def health() -> dict[str, Any]:
    try:
        bundles = load_bundles()
        return {
            "status": "ok",
            "models_loaded": True,
            "model_version": bundles["metrics"]["model_version"],
            "anomaly_model_version": bundles["metrics"]["anomaly_model_version"],
        }
    except HTTPException:
        return {"status": "degraded", "models_loaded": False}


@app.get("/model-info")
def model_info() -> dict[str, Any]:
    bundles = load_bundles()
    metrics = dict(bundles["metrics"])
    metrics["disclaimer"] = DISCLAIMER
    metrics["safety_notice"] = SAFETY_NOTICE
    metrics["thresholds"] = {
        "anomaly_score": ANOMALY_THRESHOLD,
        "temperature_high_c": 55,
        "temperature_critical_c": 60,
        "imbalance_high_mv": 100,
        "imbalance_critical_mv": 150,
        "end_of_life_soh_pct": 80,
    }
    metrics["model_loaded_at"] = datetime.now(timezone.utc).isoformat()
    return metrics


@app.post("/predict")
def predict(req: PredictRequest) -> dict[str, Any]:
    bundles = load_bundles()
    soh_bundle = bundles["soh"]
    anomaly_bundle = bundles["anomaly"]

    features, defaulted, age_months = _build_features(req)
    feature_order = soh_bundle["features"]
    vector = np.array([[features[name] for name in feature_order]], dtype=float)

    model = soh_bundle["model"]
    tree_predictions = np.array([tree.predict(vector)[0] for tree in model.estimators_], dtype=float)
    estimate = _clip(float(model.predict(vector)[0]), 50.0, 100.0)
    tree_std = float(np.std(tree_predictions))

    # Confidence reflects ensemble agreement and completeness of inputs (not real-world accuracy).
    data_quality_penalty = min(0.16, 0.025 * len(set(defaulted)))
    metadata_penalty = 0.02 if req.capacity_kwh is None or req.nominal_voltage is None else 0.0
    confidence = _clip(1.0 - tree_std / 5.5 - data_quality_penalty - metadata_penalty, 0.55, 0.95)

    # Explainability: importance-weighted deviation from training distribution.
    means = soh_bundle["feature_means"]
    stds = soh_bundle["feature_stds"]
    importances = soh_bundle["feature_importances"]
    contributions: list[dict[str, Any]] = []
    for name in feature_order:
        importance = float(importances.get(name, 0.0))
        z = (features[name] - float(means[name])) / max(float(stds[name]), 1e-6)
        weight = importance * z
        direction = "increases wear" if weight > 0 else "supports health"
        if name in ("capacity_kwh", "nominal_voltage"):
            direction = "within model context" if abs(z) < 1 else "outside typical training range"
        detail = (
            f"{FEATURE_LABELS.get(name, name)} is {features[name]:.2f}"
            + (" (defaulted – not supplied)" if name in defaulted else "")
            + f"; training average {float(means[name]):.2f}."
        )
        contributions.append(
            {
                "feature": name,
                "label": FEATURE_LABELS.get(name, name),
                "value": round(features[name], 3),
                "importance": round(importance, 4),
                "contribution": round(float(weight), 4),
                "direction": direction,
                "detail": detail,
                "defaulted": name in defaulted,
            }
        )
    contributions.sort(key=lambda c: abs(c["contribution"]), reverse=True)

    anomaly = _compute_anomaly(req, anomaly_bundle)
    rate_per_100, trend_source, trend_points = _trend(req, features)
    predicted_soh_100 = _clip(estimate + rate_per_100, 40.0, 100.0)

    rate_per_cycle = rate_per_100 / 100.0
    if estimate <= 80.0:
        remaining_cycles = 0
    elif rate_per_cycle < -0.0005:
        remaining_cycles = int(_clip((estimate - 80.0) / (-rate_per_cycle), 0, 6000))
    else:
        remaining_cycles = 6000

    soh_measured = _clip(float(req.soh_measured), 0, 100) if req.soh_measured is not None else None
    soh_gap = None if soh_measured is None else round(soh_measured - estimate, 2)

    # Risk classification combines health, anomaly evidence and rate of decline.
    if (
        anomaly["critical_rule_triggered"]
        or estimate < 65
        or (anomaly["is_anomaly"] and anomaly["anomaly_score"] >= 0.85)
    ):
        risk = "critical"
    elif (
        anomaly["is_anomaly"]
        or estimate < 75
        or rate_per_100 <= -5.5
        or remaining_cycles < 150
    ):
        # Thresholds are calibrated against the synthetic training distribution: a well-kept pack
        # typically models at roughly -3 to -4% SOH per 100 cycles, so "high" is reserved for
        # clearly accelerated fade, low estimated SOH or an anomaly.
        risk = "high"
    elif estimate < 85 or anomaly["anomaly_score"] >= 0.42 or rate_per_100 <= -4.0 or remaining_cycles < 300:
        risk = "moderate"
    else:
        risk = "low"

    recommended_priority, recommendation = _recommendation(risk, estimate, anomaly, rate_per_100)

    flags = list(anomaly["anomaly_flags"])
    if soh_measured is not None and abs(soh_gap or 0) >= 6:
        flags.append(
            f"Measured SOH ({soh_measured:.1f}%) differs from AI estimate ({estimate:.1f}%) by {abs(soh_gap or 0):.1f} points"
        )
    if estimate < 80:
        flags.append("Estimated SOH is below the 80% end-of-first-life reference point")
    if rate_per_100 <= -5.5:
        flags.append(f"Rapid modelled degradation ({rate_per_100:.2f}% SOH per 100 cycles)")

    return {
        "model_version": soh_bundle["model_version"],
        "anomaly_model_version": anomaly_bundle["model_version"],
        "data_disclosure": bundles["metrics"]["disclaimer"],
        "safety_notice": SAFETY_NOTICE,
        "synthetic_training_data": True,
        "soh_estimate": round(estimate, 1),
        "soh_measured": None if soh_measured is None else round(soh_measured, 1),
        "soh_gap": soh_gap,
        "soh_confidence": round(confidence, 2),
        "degradation_rate_per_100_cycles": rate_per_100,
        "predicted_soh_next_100_cycles": round(predicted_soh_100, 1),
        "remaining_cycles_to_80": remaining_cycles,
        "trend_source": trend_source,
        "trend_points_used": trend_points,
        "anomaly_score": anomaly["anomaly_score"],
        "is_anomaly": anomaly["is_anomaly"],
        "anomaly_flags": flags,
        "risk_level": risk,
        "maintenance_recommendation": recommendation,
        "recommendation_priority": recommended_priority,
        "explanation": {
            "summary": (
                f"Estimated SOH is {estimate:.1f}% with {int(round(confidence * 100))}% model confidence. "
                f"Modelled degradation is {rate_per_100:.2f}% SOH per 100 cycles. "
                f"Anomaly score {anomaly['anomaly_score']:.2f} (threshold {ANOMALY_THRESHOLD}). "
                f"Risk level: {risk.upper()}."
            ),
            "factors": contributions[:6],
        },
        "anomaly_detail": anomaly,
        "inputs_used": {
            "features": {k: round(v, 3) for k, v in features.items()},
            "defaulted_fields": sorted(set(defaulted)),
            "age_months_used": round(age_months, 1),
            "history_points": len(req.history or []),
        },
        "disclaimer": DISCLAIMER,
    }
