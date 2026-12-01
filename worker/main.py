"""GRIP Python Worker — FastAPI service for NLP, ingestion, clustering, and hypotheses."""

import os
from typing import Any
from fastapi import FastAPI, HTTPException, UploadFile, File
from fastapi.middleware.cors import CORSMiddleware
from dotenv import load_dotenv

from ingest import DATA_DIR, ingest_csv
from classify import classify_complaints
from cluster import run_clustering
from hypothesize import generate_hypotheses

load_dotenv()

app = FastAPI(
    title="GRIP Worker API",
    description="Grievance Root-Cause Intelligence & Repeat-Complaint Prevention NLP Worker",
    version="0.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[os.getenv("WEB_ORIGIN", "http://localhost:3000")],
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)

MAX_UPLOAD_BYTES = 10 * 1024 * 1024  # 10 MB


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "grip-worker"}


@app.post("/ingest")
async def ingest_endpoint(file: UploadFile | None = File(default=None)) -> dict[str, Any]:
    """Ingest and de-identify complaints CSV. Never returns raw text or exact coordinates."""
    target_path = DATA_DIR / "complaints.csv"
    if file is not None:
        raw = await file.read()
        if len(raw) > MAX_UPLOAD_BYTES:
            raise HTTPException(status_code=413, detail="Uploaded CSV exceeds 10 MB limit.")
        upload_path = DATA_DIR / "uploaded_complaints.csv"
        upload_path.parent.mkdir(parents=True, exist_ok=True)
        upload_path.write_bytes(raw)
        target_path = upload_path

    if not target_path.exists():
        raise HTTPException(status_code=404, detail="Input CSV not found.")

    report = ingest_csv(csv_path=target_path)
    return {k: v for k, v in report.items() if k != "samples"}


@app.post("/recluster")
def recluster_endpoint(overrides: dict[str, Any] | None = None) -> dict[str, Any]:
    return run_clustering(settings_overrides=overrides)


@app.post("/pipeline")
async def full_pipeline(file: UploadFile = File(...)) -> dict[str, Any]:
    raw = await file.read()
    if len(raw) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Uploaded CSV exceeds 10 MB limit.")
    upload_path = DATA_DIR / "uploaded_complaints.csv"
    upload_path.parent.mkdir(parents=True, exist_ok=True)
    upload_path.write_bytes(raw)

    ingest_res = ingest_csv(csv_path=upload_path)
    safe_ingest = {k: v for k, v in ingest_res.items() if k != "samples"}
    classify_res = classify_complaints()
    cluster_res = run_clustering()
    hyp_res = generate_hypotheses(max_llm_clusters=4)
    return {
        "ingest": safe_ingest,
        "classification_f1": classify_res["value"],
        "clustering": cluster_res,
        "hypotheses": hyp_res,
    }
