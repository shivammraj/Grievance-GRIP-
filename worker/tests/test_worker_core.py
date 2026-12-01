"""Unit and API tests for GRIP worker clustering, hypothesis extraction, and FastAPI endpoints."""

from __future__ import annotations

import io
from pathlib import Path
from unittest.mock import MagicMock, patch

import numpy as np
import pandas as pd
from fastapi.testclient import TestClient

import classify
import cluster
import hypothesize
import ingest
from cluster import UnionFind, _parse_cell, compute_risk_score, load_settings, run_clustering
from hypothesize import call_coarena_llm, extract_signals, generate_hypotheses, template_hypotheses
from ingest import normalize_text, redact_pii
from main import app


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


def test_risk_score_monotonic_and_breakdown_sums_to_total() -> None:
    low_score, low_bd = compute_risk_score(
        total_cnt=5, max_vol=60, reopen_rate=0.05, rac_cnt=0, days_since_last=25.0, duration_days=5
    )
    high_score, high_bd = compute_risk_score(
        total_cnt=55,
        max_vol=60,
        reopen_rate=0.55,
        rac_cnt=25,
        days_since_last=1.0,
        duration_days=160,
    )

    assert high_score > low_score
    for score, bd in [(low_score, low_bd), (high_score, high_bd)]:
        component_sum = round(
            float(bd["volume"])
            + float(bd["reopen_rate"])
            + float(bd["repeat_after_closure"])
            + float(bd["recency"])
            + float(bd["duration"]),
            1,
        )
        assert component_sum == score


def test_extract_signals_and_template_hypotheses_invariants() -> None:
    df = pd.DataFrame(
        [
            {
                "id": f"CMP-{i + 1}",
                "created_at": "2026-11-02T10:00:00Z",  # Monday
                "status": "closed" if i < 4 else "open",
                "closure_remark": "closed" if i < 4 else "",
                "repeat_after_closure": i < 3,
                "reopened_count": 1 if i < 3 else 0,
                "grid_cell_id": "CELL_23.22_77.43" if i < 4 else "CELL_23.23_77.43",
                "text_redacted": "kooda gadi missed ward 12",
            }
            for i in range(6)
        ]
    )
    signals = extract_signals(df, ref_date_str="2026-11-30")
    tags = {s["tag"] for s in signals}
    assert "weekday_gap" in tags
    assert "fail_after_fix" in tags
    assert "generic_closure" in tags

    cluster_meta = {
        "id": "CL-TEST",
        "category": "Garbage",
        "district": "Bhopal",
        "complaint_count": 6,
    }
    hyps = template_hypotheses(cluster_meta, signals, df)
    assert len(hyps) >= 1
    for h in hyps:
        assert h["supporting_count"] <= h["total_count"]
        assert "Shri" not in h["summary_en"]


def test_call_coarena_llm_handles_timeout_gracefully(monkeypatch) -> None:
    monkeypatch.setenv("LLM_API_KEY", "test-fake-key")
    mock_client = MagicMock()
    mock_client.chat.completions.create.side_effect = TimeoutError("LLM timed out")
    with patch("hypothesize.OpenAI", return_value=mock_client):
        res = call_coarena_llm(
            {
                "id": "CL-1",
                "title": "Garbage: missed collection — Ward 12, Bhopal",
                "district": "Bhopal",
                "category": "Garbage",
                "complaint_count": 5,
                "reopen_rate": 0.2,
                "repeat_after_closure_count": 1,
            },
            [],
            [{"id": "CMP-1", "text": "test", "status": "open"}],
        )
    assert res is None


def test_generate_hypotheses_with_llm_and_fallback(tmp_path: Path, monkeypatch) -> None:
    import json

    monkeypatch.setattr(hypothesize, "DATA_DIR", tmp_path)
    clusters_data = [
        {
            "id": "CL-001",
            "title": "Garbage: missed collection — Ward 12, Bhopal",
            "category": "Garbage",
            "district": "Bhopal",
            "complaint_count": 5,
            "reopen_rate": 0.4,
            "repeat_after_closure_count": 2,
        }
    ]
    (tmp_path / "clusters.json").write_text(json.dumps(clusters_data), encoding="utf-8")
    pd.DataFrame(
        [
            {
                "id": f"CMP-{i + 1}",
                "cluster_id": "CL-001",
                "created_at": "2026-11-02T10:00:00Z",
                "status": "closed" if i < 3 else "open",
                "closure_remark": "closed" if i < 3 else "",
                "repeat_after_closure": i < 2,
                "reopened_count": 1 if i < 2 else 0,
                "grid_cell_id": "CELL_23.22_77.43",
                "text_redacted": "kooda nahi utha",
            }
            for i in range(5)
        ]
    ).to_csv(tmp_path / "complaints_clustered.csv", index=False)

    fake_llm = {
        "title": "Alternate-day route coverage gap in Ward 12",
        "summary_en": "AI hypothesis: route gap in Ward 12.",
        "summary_hi": "वार्ड 12 में कचरा मार्ग अंतराल।",
        "verify_checklist": ["check tipper GPS log"],
    }
    with patch("hypothesize.call_coarena_llm", return_value=fake_llm):
        summary = generate_hypotheses(max_llm_clusters=1)
    assert summary["clusters_processed"] == 1
    assert summary["llm_enhanced_clusters"] == 1
    assert (tmp_path / "hypotheses.json").exists()


def test_redact_pii_and_normalize_text_edge_cases() -> None:
    cleaned, counts = redact_pii("Email test.user@example.com or Aadhaar 1234 5678 9012")
    assert "[EMAIL]" in cleaned
    assert "[ID]" in cleaned
    assert "test.user@example.com" not in cleaned
    assert "1234 5678 9012" not in cleaned
    assert sum(counts.values()) >= 2

    assert normalize_text("  Kooda   nahi   utha  ") == "Kooda nahi utha"
    assert normalize_text("") == ""


def test_end_to_end_clustering_on_synthetic_batch(tmp_path: Path, monkeypatch) -> None:
    monkeypatch.setattr(cluster, "DATA_DIR", tmp_path)

    rows = []
    for i in range(6):
        rows.append(
            {
                "id": f"CMP-{i + 1}",
                "text_redacted": "kooda gadi not coming in ward 12",
                "language": "hinglish",
                "category": "Garbage",
                "subcategory": "missed collection",
                "department": "Urban Administration",
                "district": "Bhopal",
                "block": "Bhopal Urban",
                "area_name": "Ward 12",
                "grid_cell_id": "CELL_23.22_77.43",
                "created_at": f"2026-11-0{i + 1}T10:00:00Z",
                "closed_at": f"2026-11-0{i + 1}T14:00:00Z" if i < 3 else "",
                "status": "closed" if i < 3 else "open",
                "closure_remark": "closed" if i < 3 else "",
                "reopened_count": 1 if i < 2 else 0,
                "citizen_hash": f"hash_{i % 4}",
            }
        )
    # Add one unrelated noise row in a different district/category
    rows.append(
        {
            "id": "CMP-NOISE",
            "text_redacted": "street light pole broken",
            "language": "en",
            "category": "Streetlight",
            "subcategory": "not working",
            "department": "Urban Administration",
            "district": "Indore",
            "block": "Indore Urban",
            "area_name": "Ward 3",
            "grid_cell_id": "CELL_22.71_75.85",
            "created_at": "2026-11-05T10:00:00Z",
            "closed_at": "",
            "status": "open",
            "closure_remark": "",
            "reopened_count": 0,
            "citizen_hash": "hash_noise",
        }
    )

    csv_path = tmp_path / "complaints_classified.csv"
    pd.DataFrame(rows).to_csv(csv_path, index=False)

    vec = np.ones((7, 384), dtype=np.float32)
    vec /= np.linalg.norm(vec, axis=1, keepdims=True)
    emb_path = tmp_path / "embeddings.npy"
    np.save(emb_path, vec)

    res = run_clustering(
        complaints_path=csv_path,
        embeddings_path=emb_path,
        settings_overrides={"similarity_threshold": 0.75, "repeat_window_days": 30},
    )
    assert res["cluster_count"] == 1
    clustered_df = pd.read_csv(tmp_path / "complaints_clustered.csv")
    noise_row = clustered_df[clustered_df["id"] == "CMP-NOISE"].iloc[0]
    assert pd.isna(noise_row["cluster_id"])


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
                "id": f"CMP-{idx + 1}",
                "text_redacted": f"{txt} zone {idx % 3}",
                "category": cat,
                "subcategory": sub,
            }
        )

    in_path = tmp_path / "complaints_clean.csv"
    out_path = tmp_path / "complaints_classified.csv"
    pd.DataFrame(rows).to_csv(in_path, index=False)

    metrics = classify.classify_complaints(input_path=in_path, output_path=out_path)
    assert metrics["value"] >= 0.9
    assert out_path.exists()
    assert (tmp_path / "model_metrics.json").exists()


def test_fastapi_endpoints_validation_and_privacy(tmp_path: Path, monkeypatch) -> None:
    import main as worker_main

    monkeypatch.setattr(worker_main, "DATA_DIR", tmp_path)
    monkeypatch.setattr(ingest, "DATA_DIR", tmp_path)
    client = TestClient(app)

    health = client.get("/health")
    assert health.status_code == 200
    assert health.json()["status"] == "ok"

    bad_recluster = client.post("/recluster", json={"similarity_threshold": 0.05})
    assert bad_recluster.status_code == 422

    bad_ext = client.post(
        "/ingest",
        files={"file": ("evil.txt", b"hello", "text/plain")},
    )
    assert bad_ext.status_code == 400

    empty_csv = client.post(
        "/ingest",
        files={"file": ("empty.csv", b"", "text/csv")},
    )
    assert empty_csv.status_code == 400

    bad_cols_csv = client.post(
        "/ingest",
        files={"file": ("bad_cols.csv", b"foo,bar\n1,2\n", "text/csv")},
    )
    assert bad_cols_csv.status_code == 400

    oversize = client.post(
        "/ingest",
        files={"file": ("big.csv", io.BytesIO(b"a" * (10 * 1024 * 1024 + 10)), "text/csv")},
    )
    assert oversize.status_code == 413

    # Valid CSV upload (plus 1 invalid coordinate row): verifies PII redaction & rejection handling
    sample_csv = (
        b"id,text,category,subcategory,department,district,block,area_name,lat,lng,"
        b"created_at,closed_at,status,closure_remark,reopened_count,citizen_id\n"
        b"CMP-T1,Shri Ramesh 9876543210 garbage issue,Garbage,missed collection,"
        b"Urban Administration,Bhopal,Bhopal Urban,Ward 12,23.2599,77.4126,"
        b"2026-11-10T10:00:00Z,,open,,0,CIT-9999\n"
        b"CMP-BAD,Invalid coord row,Water,no supply,"
        b"Urban Administration,Bhopal,Bhopal Urban,Ward 12,999.0,77.4126,"
        b"2026-11-10T10:00:00Z,,open,,0,CIT-8888\n"
    )

    ok_resp = client.post(
        "/ingest",
        files={"file": ("sample.csv", sample_csv, "text/csv")},
    )
    assert ok_resp.status_code == 200
    body = ok_resp.json()
    assert body["accepted_rows"] == 1
    assert body["rejected_count"] == 1
    assert "samples" not in body
    assert "9876543210" not in str(body)
    assert "CIT-9999" not in str(body)

    # Test /recluster and /pipeline endpoints with mocked pipeline stages
    with patch("main.run_clustering", return_value={"cluster_count": 1, "settings_used": {}}):
        re_resp = client.post("/recluster", json={"similarity_threshold": 0.78})
    assert re_resp.status_code == 200
    assert re_resp.json()["cluster_count"] == 1

    with (
        patch("main.ingest_csv", return_value={"total_rows": 1, "accepted_rows": 1, "samples": []}),
        patch("main.classify_complaints", return_value={"value": 1.0}),
        patch("main.run_clustering", return_value={"cluster_count": 1}),
        patch("main.generate_hypotheses", return_value={"hypotheses_generated": 2}),
    ):
        pipe_resp = client.post(
            "/pipeline",
            files={"file": ("pipe.csv", sample_csv, "text/csv")},
        )
    assert pipe_resp.status_code == 200
    assert pipe_resp.json()["classification_f1"] == 1.0
