"""GRIP Prompt 2: Ingestion, Schema Validation, PII Redaction, and Normalization."""

from __future__ import annotations

import hashlib
import json
import os
import re
import unicodedata
from pathlib import Path
from typing import Any

import pandas as pd

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "data"

REQUIRED_COLUMNS = {
    "id",
    "text",
    "district",
    "lat",
    "lng",
    "created_at",
    "status",
    "citizen_id",
}

# PII regexes
EMAIL_RE = re.compile(r"\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b")
AADHAAR_RE = re.compile(r"\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b")
PHONE_RE = re.compile(r"(?:\+91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b")
PIN_RE = re.compile(r"\b[1-8]\d{5}\b")

# Honorific + name patterns (Hindi Devanagari + English)
HONORIFIC_NAME_RE = re.compile(
    r"(?:श्रीमती|श्री|सुश्री|शिकायतकर्ता|Smt\.?|Shri\.?|Mr\.?|Mrs\.?|Ms\.?|Caller)\s+"
    r"([A-Za-z\u0900-\u097F]+(?:\s+[A-Za-z\u0900-\u097F]+){0,2})",
    flags=re.UNICODE,
)

COMMON_NAMES = [
    "Ramesh Sharma",
    "Sunita Verma",
    "Anil Patel",
    "Priya Tiwari",
    "Rajesh Dubey",
    "Meena Joshi",
    "Suresh Yadav",
    "Kavita Gupta",
    "मोहन लाल",
    "रेखा देवी",
    "दिनेश कुमार",
    "आशा सिंह",
]
COMMON_NAMES_RE = re.compile(
    r"\b(?:" + "|".join(re.escape(n) for n in COMMON_NAMES) + r")\b",
    flags=re.IGNORECASE | re.UNICODE,
)

HINGLISH_MARKERS = {
    "nahi",
    "paani",
    "pani",
    "gadi",
    "gaadi",
    "kachra",
    "naali",
    "gali",
    "raha",
    "rahi",
    "hai",
    "hain",
    "mein",
    "kar",
    "band",
    "pichle",
    "din",
    "se",
    "bahut",
    "baarish",
    "kharab",
    "ganda",
    "safai",
    "paas",
}

SPELLING_VARIANTS = {
    "pani": "paani",
    "lite": "light",
    "gadi": "gaadi",
    "nali": "naali",
    "kchra": "kachra",
}


def redact_pii(text: str) -> tuple[str, dict[str, int]]:
    counts = {"email": 0, "id": 0, "phone": 0, "pin": 0, "name": 0}
    out = text

    out, n = EMAIL_RE.subn("[EMAIL]", out)
    counts["email"] += n

    out, n = AADHAAR_RE.subn("[ID]", out)
    counts["id"] += n

    out, n = PHONE_RE.subn("[PHONE]", out)
    counts["phone"] += n

    out, n = PIN_RE.subn("[PIN]", out)
    counts["pin"] += n

    def _replace_honorific(match: re.Match[str]) -> str:
        counts["name"] += 1
        prefix = match.group(0)[: match.start(1) - match.start(0)]
        return f"{prefix}[NAME]"

    out = HONORIFIC_NAME_RE.sub(_replace_honorific, out)
    out, n = COMMON_NAMES_RE.subn("[NAME]", out)
    counts["name"] += n

    return out, counts


def detect_language(text: str) -> str:
    if not text:
        return "en"
    dev_chars = sum(1 for ch in text if "\u0900" <= ch <= "\u097f")
    alpha_chars = sum(1 for ch in text if ch.isalpha())
    if alpha_chars > 0 and (dev_chars / alpha_chars) >= 0.25:
        return "hi"
    tokens = set(re.findall(r"[a-z]+", text.lower()))
    if len(tokens & HINGLISH_MARKERS) >= 2:
        return "hinglish"
    return "en"


def normalize_text(text: str) -> str:
    # Devanagari Unicode normalization + whitespace cleanup
    norm = unicodedata.normalize("NFC", text)
    norm = re.sub(r"\s+", " ", norm).strip()
    for src, dst in SPELLING_VARIANTS.items():
        norm = re.sub(rf"\b{re.escape(src)}\b", dst, norm, flags=re.IGNORECASE)
    return norm


def hash_citizen(citizen_id: str, salt: str | None = None) -> str:
    effective_salt = salt or os.getenv("CITIZEN_HASH_SALT", "grip-demo-salt-change-me")
    digest = hashlib.sha256(f"{effective_salt}:{citizen_id}".encode()).hexdigest()
    return digest[:16]


def to_grid_cell(lat: float, lng: float) -> str:
    # 0.01 degree ~ 1.1 km grid cell; raw lat/lng are dropped afterwards
    lat_cell = round(float(lat), 2)
    lng_cell = round(float(lng), 2)
    return f"CELL_{lat_cell:.2f}_{lng_cell:.2f}"


def ingest_csv(
    csv_path: Path | str | None = None,
    output_path: Path | str | None = None,
) -> dict[str, Any]:
    resolved_csv = Path(csv_path) if csv_path is not None else DATA_DIR / "complaints.csv"
    resolved_out = (
        Path(output_path) if output_path is not None else DATA_DIR / "complaints_clean.csv"
    )
    df = pd.read_csv(resolved_csv)

    missing_cols = REQUIRED_COLUMNS - set(df.columns)
    if missing_cols:
        raise ValueError(f"Missing required columns: {sorted(missing_cols)}")

    rejected_rows: list[dict[str, Any]] = []
    clean_rows: list[dict[str, Any]] = []
    redaction_totals = {"email": 0, "id": 0, "phone": 0, "pin": 0, "name": 0}
    samples: list[dict[str, str]] = []

    for idx, row in df.iterrows():
        reason = None
        if pd.isna(row.get("id")) or not str(row.get("text", "")).strip():
            reason = "missing_id_or_text"
        else:
            try:
                lat_val = float(row["lat"])
                lng_val = float(row["lng"])
                if not (-90 <= lat_val <= 90 and -180 <= lng_val <= 180):
                    reason = "invalid_coordinates"
            except (TypeError, ValueError):
                reason = "non_numeric_coordinates"

        if reason:
            rejected_rows.append(
                {"row_index": int(idx), "id": str(row.get("id", "")), "reason": reason}
            )
            continue

        raw_text = str(row["text"])
        redacted, counts = redact_pii(raw_text)
        for k, v in counts.items():
            redaction_totals[k] += v

        normalized = normalize_text(redacted)
        lang = detect_language(normalized)
        grid_cell = to_grid_cell(float(row["lat"]), float(row["lng"]))
        citizen_hash = hash_citizen(str(row["citizen_id"]))

        if len(samples) < 5 and sum(counts.values()) > 0:
            samples.append(
                {"id": str(row["id"]), "before": raw_text, "after": normalized, "language": lang}
            )

        clean_rows.append(
            {
                "id": str(row["id"]),
                "text_redacted": normalized,
                "language": lang,
                "category": str(row["category"]) if pd.notna(row.get("category")) else None,
                "subcategory": (
                    str(row["subcategory"]) if pd.notna(row.get("subcategory")) else None
                ),
                "department": str(row.get("department") or "Urban Administration"),
                "district": str(row["district"]),
                "block": str(row["block"]) if pd.notna(row.get("block")) else "",
                "area_name": str(row["area_name"]) if pd.notna(row.get("area_name")) else "",
                "grid_cell_id": grid_cell,
                "created_at": str(row["created_at"]),
                "closed_at": (
                    str(row["closed_at"])
                    if pd.notna(row.get("closed_at")) and str(row["closed_at"]).strip()
                    else None
                ),
                "status": str(row["status"]),
                "closure_remark": (
                    str(row["closure_remark"]) if pd.notna(row.get("closure_remark")) else ""
                ),
                "reopened_count": (
                    int(row["reopened_count"]) if pd.notna(row.get("reopened_count")) else 0
                ),
                "reopened_at": None,
                "citizen_hash": citizen_hash,
                "is_duplicate": False,
                "duplicate_group_id": None,
                "is_repeat": False,
                "repeat_after_closure": False,
                "prior_complaint_id": None,
                "cluster_id": None,
            }
        )

    clean_df = pd.DataFrame(clean_rows)
    resolved_out.parent.mkdir(parents=True, exist_ok=True)
    clean_df.to_csv(resolved_out, index=False)

    report = {
        "total_rows": len(df),
        "accepted_rows": len(clean_df),
        "rejected_count": len(rejected_rows),
        "rejected_rows": rejected_rows[:50],
        "redaction_counts": redaction_totals,
        "language_counts": (
            clean_df["language"].value_counts().to_dict() if not clean_df.empty else {}
        ),
        "samples": samples,
    }
    (DATA_DIR / "ingest_report.json").write_text(
        json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    return report


if __name__ == "__main__":
    res = ingest_csv()
    print(
        f"Accepted: {res['accepted_rows']} / {res['total_rows']}, Rejected: {res['rejected_count']}"
    )
    print("Redaction counts:", res["redaction_counts"])
    print("Language counts:", res["language_counts"])
    for s in res["samples"]:
        print(f"  [{s['id']}] ({s['language']}) BEFORE: {s['before']}")
        print(f"             AFTER : {s['after']}")
