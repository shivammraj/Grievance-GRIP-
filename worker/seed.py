"""GRIP Seed Script — loads processed complaints, clusters, hypotheses, and interventions into Supabase."""

from __future__ import annotations

import os
from pathlib import Path
from dotenv import load_dotenv
from supabase import create_client

load_dotenv()

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "data"


def get_supabase():
    url = os.getenv("NEXT_PUBLIC_SUPABASE_URL") or os.getenv("SUPABASE_URL")
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY") or os.getenv("NEXT_PUBLIC_SUPABASE_ANON_KEY")
    if not url or not key or "your-supabase" in key:
        raise RuntimeError(
            "Supabase credentials missing. Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env."
        )
    return create_client(url, key)


def seed_all() -> None:
    import json
    import pandas as pd

    sb = get_supabase()
    clean_path = DATA_DIR / "complaints_clean.csv"
    if not clean_path.exists():
        raise FileNotFoundError("Run ingest.py first to produce complaints_clean.csv (never seed raw PII).")

    df = pd.read_csv(clean_path)
    cols = [
        "id", "text_redacted", "language", "category", "subcategory",
        "department", "district", "block", "area_name", "grid_cell_id",
        "created_at", "closed_at", "status", "closure_remark", "reopened_count",
        "reopened_at", "citizen_hash", "is_duplicate", "duplicate_group_id",
        "is_repeat", "repeat_after_closure", "prior_complaint_id", "cluster_id",
    ]
    rows = df[[c for c in cols if c in df.columns]].where(pd.notnull(df), None).to_dict(orient="records")
    for i in range(0, len(rows), 500):
        sb.table("complaints").upsert(rows[i : i + 500]).execute()
    print(f"Seeded {len(rows)} redacted complaints.")

    for fname, table in [
        ("clusters.json", "clusters"),
        ("hypotheses.json", "hypotheses"),
        ("interventions_seed.json", "interventions"),
    ]:
        fpath = DATA_DIR / fname
        if fpath.exists():
            data = json.loads(fpath.read_text(encoding="utf-8"))
            if data:
                sb.table(table).upsert(data).execute()
                print(f"Seeded {len(data)} rows into {table}.")


if __name__ == "__main__":
    seed_all()
