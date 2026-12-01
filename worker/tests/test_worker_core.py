"""Unit and API tests for GRIP worker clustering, hypothesis extraction, and FastAPI endpoints."""

from __future__ import annotations

import pandas as pd

from cluster import UnionFind, _parse_cell, load_settings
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
