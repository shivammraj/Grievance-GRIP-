"""GRIP Python Worker — FastAPI service for NLP, ingestion, clustering, and hypotheses."""

from __future__ import annotations

import json
import logging
import os
import time
from collections import defaultdict
from contextlib import asynccontextmanager
from typing import Annotated, Any

import pandas as pd
from dotenv import load_dotenv
from fastapi import FastAPI, File, HTTPException, Request, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

from classify import classify_complaints
from cluster import run_clustering
from constants import (
    MAX_UPLOAD_BYTES,
    RATE_LIMIT_MAX_INGEST_REQUESTS,
    RATE_LIMIT_WINDOW_SECONDS,
)
from hypothesize import generate_hypotheses
from ingest import DATA_DIR, ingest_csv

load_dotenv()

logging.basicConfig(level=logging.INFO, format="%(message)s")
logger = logging.getLogger("grip-worker")

_rate_buckets: dict[str, list[float]] = defaultdict(list)


def _log(level: str, event: str, **fields: Any) -> None:
    payload = json.dumps({"level": level, "service": "grip-worker", "event": event, **fields})
    if level == "error":
        logger.error(payload)
    else:
        logger.info(payload)


def _enforce_rate_limit(request: Request) -> None:
    client_ip = request.client.host if request.client else "local"
    now = time.monotonic()
    recent = [t for t in _rate_buckets[client_ip] if now - t <= RATE_LIMIT_WINDOW_SECONDS]
    if len(recent) >= RATE_LIMIT_MAX_INGEST_REQUESTS:
        raise HTTPException(status_code=429, detail="Rate limit exceeded for worker ingestion.")
    recent.append(now)
    _rate_buckets[client_ip] = recent


def _validate_csv_upload(file: UploadFile, raw: bytes) -> None:
    filename = (file.filename or "").lower()
    if not filename.endswith(".csv"):
        raise HTTPException(status_code=400, detail="Only .csv files are accepted.")
    if file.content_type and file.content_type not in {
        "text/csv",
        "application/csv",
        "application/vnd.ms-excel",
        "text/plain",
        "application/octet-stream",
    }:
        raise HTTPException(status_code=400, detail="Unsupported file content type.")
    if len(raw) == 0:
        raise HTTPException(status_code=400, detail="Uploaded CSV file is empty.")
    if len(raw) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="Uploaded CSV exceeds 10 MB limit.")


class ReclusterRequest(BaseModel):
    """Validated clustering threshold overrides."""

    similarity_threshold: float | None = Field(default=None, ge=0.5, le=0.95)
    duplicate_threshold: float | None = Field(default=None, ge=0.8, le=0.99)
    repeat_window_days: float | None = Field(default=None, ge=7, le=60)
    matching_radius_km: float | None = Field(default=None, ge=0.5, le=3.0)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    _log("info", "worker_startup", data_dir=str(DATA_DIR))
    yield
    _log("info", "worker_shutdown")


app = FastAPI(
    title="GRIP Worker API",
    description="Grievance Root-Cause Intelligence & Repeat-Complaint Prevention NLP Worker",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[os.getenv("WEB_ORIGIN", "http://localhost:3000")],
    allow_credentials=True,
    allow_methods=["GET", "POST", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)


@app.get("/health")
def health() -> dict[str, str]:
    """Liveness and readiness probe endpoint."""
    return {"status": "ok", "service": "grip-worker"}


@app.post("/ingest")
async def ingest_endpoint(
    request: Request,
    file: Annotated[UploadFile | None, File()] = None,
) -> dict[str, Any]:
    """Ingest and de-identify complaints CSV. Never returns raw text or exact coordinates."""
    _enforce_rate_limit(request)
    target_path = DATA_DIR / "complaints.csv"
    if file is not None:
        raw = await file.read()
        _validate_csv_upload(file, raw)
        upload_path = DATA_DIR / "uploaded_complaints.csv"
        upload_path.parent.mkdir(parents=True, exist_ok=True)
        upload_path.write_bytes(raw)
        target_path = upload_path

    if not target_path.exists():
        raise HTTPException(status_code=404, detail="Input CSV not found.")

    try:
        report = ingest_csv(csv_path=target_path)
    except (ValueError, pd.errors.EmptyDataError, pd.errors.ParserError) as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    _log("info", "ingest_complete", total_rows=report.get("total_rows", 0))
    return {k: v for k, v in report.items() if k != "samples"}


@app.post("/recluster")
def recluster_endpoint(overrides: ReclusterRequest | None = None) -> dict[str, Any]:
    """Re-run repeat complaint clustering with validated threshold overrides."""
    payload = overrides.model_dump(exclude_none=True) if overrides else None
    result = run_clustering(settings_overrides=payload)
    _log("info", "recluster_complete", cluster_count=result.get("cluster_count", 0))
    return result


@app.post("/pipeline")
async def full_pipeline(
    request: Request,
    file: Annotated[UploadFile, File(...)],
) -> dict[str, Any]:
    """Run full ingestion, classification, clustering, and hypothesis pipeline."""
    _enforce_rate_limit(request)
    raw = await file.read()
    _validate_csv_upload(file, raw)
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
