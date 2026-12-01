"""Unit and API tests for GRIP worker clustering, hypothesis extraction, and FastAPI endpoints."""

from __future__ import annotations

from pathlib import Path
import numpy as np
import pandas as pd

import classify
import cluster
from cluster import UnionFind, _parse_cell, load_settings, run_clustering
from hypothesize import extract_signals
from ingest import normalize_text, redact_pii


def test_union_find_merges_connected_components() -> None:
    uf = UnionFind(5)
    uf.union(0, 1)
    uf.union(1, 2)
    uf.union(3, 4)

    assert uf.find(0) == uf.find(2)
    assert uf.find(3) == uf.find(4)
    assert uf.find(0) != uf.find(3)


def test_parse_cell_and_load_settings_overrides() -> None:
    assert _parse_cell("CELL_23.22_77.43") == (2322, 7743)
    settings = load_settings({"similarity_threshold": 0.82, "repeat_window_days": 14})
    assert settings["similarity_threshold"] == 0.82
    assert settings["repeat_window_days"] == 14.0
    assert settings["matching_radius_km"] == 1.0


def test_extract_signals_detects_fail_after_fix_and_generic_closure() -> None:
    df = pd.DataFrame(
        [
            {
                "id": "CMP-1",
                "created_at": "2026-11-01T10:00:00Z",
                "status": "closed",
                "closure_remark": "closed",
                "repeat_after_closure": True,
                "reopened_count": 1,
                "grid_cell_id": "CELL_23.22_77.43",
                "text_redacted": "kooda nahi utha ward 12",
            },
            {
                "id": "CMP-2",
                "created_at": "2026-11-01T11:00:00Z",
                "status": "closed",
                "closure_remark": "disposed",
                "repeat_after_closure": True,
                "reopened_count": 0,
                "grid_cell_id": "CELL_23.22_77.43",
                "text_redacted": "garbage van missed ward 12",
            },
            {
                "id": "CMP-3",
                "created_at": "2026-11-02T09:00:00Z",
                "status": "open",
                "closure_remark": "",
                "repeat_after_closure": False,
                "reopened_count": 2,
                "grid_cell_id": "CELL_23.22_77.43",
                "text_redacted": "kooda gadi not coming",
            },
        ]
    )
    signals = extract_signals(df, ref_date_str="2026-11-30")
    tags = {s["tag"] for s in signals}
    assert "fail_after_fix" in tags
    assert "generic_closure" in tags


def test_redact_pii_and_normalize_text_edge_cases() -> None:
    cleaned, counts = redact_pii("Email test.user@example.com or Aadhaar 1234 5678 9012")
    assert "[EMAIL]" in cleaned
    assert "[ID]" in cleaned
    assert "test.user@example.com" not in cleaned
    assert "1234 5678 9012" not in cleaned
    assert sum(counts.values()) >= 2

    norm = normalize_text("  Kooda   nahi   utha  ")
    assert norm == "Kooda nahi utha"


def test_end_to_end_clustering_on_synthetic_batch(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr(cluster, "DATA_DIR", tmp_path)

    rows = []
    for i in range(6):
        rows.append(
            {
                "id": f"CMP-{i+1}",
                "text_redacted": "kooda gadi not coming in ward 12",
                "language": "hinglish",
                "category": "Garbage",
                "subcategory": "missed collection",
                "department": "Urban Administration",
                "district": "Bhopal",
                "block": "Bhopal Urban",
                "area_name": "Ward 12",
                "grid_cell_id": "CELL_23.22_77.43",
                "created_at": f"2026-11-0{i+1}T10:00:00Z",
                "closed_at": f"2026-11-0{i+1}T14:00:00Z" if i < 3 else "",
                "status": "closed" if i < 3 else "open",
                "closure_remark": "closed" if i < 3 else "",
                "reopened_count": 1 if i < 2 else 0,
                "citizen_hash": f"hash_{i % 4}",
            }
        )
    csv_path = tmp_path / "complaints_classified.csv"
    pd.DataFrame(rows).to_csv(csv_path, index=False)

    # Create identical normalized embeddings so all 6 rows cluster together
    vec = np.ones((6, 384), dtype=np.float32)
    vec /= np.linalg.norm(vec, axis=1, keepdims=True)
    emb_path = tmp_path / "embeddings.npy"
    np.save(emb_path, vec)

    res = run_clustering(
        complaints_path=csv_path,
        embeddings_path=emb_path,
        settings_overrides={"similarity_threshold": 0.75, "repeat_window_days": 30},
    )
    assert res["cluster_count"] == 1
    assert (tmp_path / "clusters.json").exists()
    assert (tmp_path / "complaints_clustered.csv").exists()


def test_classify_complaints_pipeline_on_synthetic_data(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr(classify, "DATA_DIR", tmp_path)

    rows = []
    samples = [
        ("Garbage", "missed collection", "garbage van not coming"),
        ("Water", "no supply", "no water supply in tap"),
        ("Drainage", "blocked", "drainage line blocked near market"),
        ("Streetlight", "not working", "street light not working"),
    ]
    for idx in range(24):
        cat, sub, txt = samples[idx % len(samples)]
        rows.append(
            {
                "id": f"CMP-{idx+1}",
                "text_redacted": f"{txt} zone {idx % 3}",
                "category": cat,
                "subcategory": sub,
            }
        )

    in_path = tmp_path / "complaints_clean.csv"
    out_path = tmp_path / "complaints_classified.csv"
    pd.DataFrame(rows).to_csv(in_path, index=False)

    # Pre-seed normalized orthogonal-ish embeddings per category so classify_complaints runs in <1s without downloading models
    rng = np.random.default_rng(42)
    bases = rng.normal(size=(4, 384)).astype(np.float32)
    bases /= np.linalg.norm(bases, axis=1, keepdims=True)
    emb = np.vstack([bases[i % 4] for i in range(24)])
    np.save(tmp_path / "embeddings.npy", emb)

    metrics = classify.classify_complaints(input_path=in_path, output_path=out_path)
    assert metrics["value"] == 1.0
    assert out_path.exists()
    assert (tmp_path / "model_metrics.json").exists()
