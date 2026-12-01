"""Shared GRIP worker constants for thresholds, windows, risk weights, and guardrails."""

from __future__ import annotations

FIXED_DEMO_REF_DATE = "2026-11-30"
CONFIDENCE_CUTOFF = 0.60
EMBEDDING_MODEL_NAME = "paraphrase-multilingual-MiniLM-L12-v2"

DEFAULT_THRESHOLDS: dict[str, float] = {
    "similarity_threshold": 0.75,
    "duplicate_threshold": 0.92,
    "repeat_window_days": 30.0,
    "matching_radius_km": 1.0,
}

# Transparent risk scoring component weights (total max = 100.0)
RISK_WEIGHTS: dict[str, float] = {
    "volume_max": 30.0,
    "reopen_rate_max": 25.0,
    "repeat_after_closure_max": 20.0,
    "recency_max": 15.0,
    "duration_max": 10.0,
}

GENERIC_CLOSURE_REMARKS = frozenset({"closed", "disposed", "निस्तारित", "resolved", "done", ""})

RAIN_DATES = frozenset(
    {
        "2026-07-03",
        "2026-07-04",
        "2026-07-31",
        "2026-08-01",
        "2026-08-27",
        "2026-09-21",
        "2026-09-22",
        "2026-10-17",
        "2026-11-10",
        "2026-11-11",
        "2026-11-22",
    }
)

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB
RATE_LIMIT_WINDOW_SECONDS = 60
RATE_LIMIT_MAX_INGEST_REQUESTS = 20
