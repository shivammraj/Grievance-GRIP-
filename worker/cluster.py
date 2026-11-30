"""GRIP Prompt 4: Near-Duplicate Detection, Repeat Links, Connected-Component Clustering & Risk Scoring."""

from __future__ import annotations

import json
import os
from collections import defaultdict
from datetime import datetime
from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd

ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "data"

DEFAULT_SETTINGS = {
    "similarity_threshold": 0.75,
    "duplicate_threshold": 0.92,
    "repeat_window_days": 30,
    "matching_radius_km": 1.0,
}


def load_settings(overrides: dict[str, Any] | None = None) -> dict[str, float]:
    settings = dict(DEFAULT_SETTINGS)
    # Try reading from Supabase settings table if configured
    url = os.getenv("NEXT_PUBLIC_SUPABASE_URL") or os.getenv("SUPABASE_URL")
    key = os.getenv("SUPABASE_SERVICE_ROLE_KEY") or os.getenv("NEXT_PUBLIC_SUPABASE_ANON_KEY")
    if url and key and "your-supabase" not in key:
        try:
            from supabase import create_client

            sb = create_client(url, key)
            res = sb.table("settings").select("key,value").execute()
            for row in res.data or []:
                if row["key"] in settings:
                    settings[row["key"]] = float(row["value"])
        except Exception:
            pass
    if overrides:
        for k, v in overrides.items():
            if k in settings and v is not None:
                settings[k] = float(v)
    return settings


def _parse_cell(cell_id: str) -> tuple[int, int]:
    # Format: CELL_23.22_77.43 -> (2322, 7743)
    parts = cell_id.split("_")
    return round(float(parts[1]) * 100), round(float(parts[2]) * 100)


class UnionFind:
    def __init__(self, n: int) -> None:
        self.parent = list(range(n))

    def find(self, x: int) -> int:
        while self.parent[x] != x:
            self.parent[x] = self.parent[self.parent[x]]
            x = self.parent[x]
        return x

    def union(self, a: int, b: int) -> None:
        ra, rb = self.find(a), self.find(b)
        if ra != rb:
            self.parent[rb] = ra


def run_clustering(
    complaints_path: Path = DATA_DIR / "complaints_classified.csv",
    embeddings_path: Path = DATA_DIR / "embeddings.npy",
    settings_overrides: dict[str, Any] | None = None,
    ref_date_str: str = "2026-11-30",
) -> dict[str, Any]:
    settings = load_settings(settings_overrides)
    sim_thresh = settings["similarity_threshold"]
    dup_thresh = settings["duplicate_threshold"]
    repeat_window_days = settings["repeat_window_days"]
    cell_step_radius = 0 if settings["matching_radius_km"] <= 1.0 else int(round(settings["matching_radius_km"]))

    df = pd.read_csv(complaints_path)
    emb = np.load(embeddings_path)
    n = len(df)
    ref_date = pd.Timestamp(ref_date_str, tz="UTC")

    created_ts = pd.to_datetime(df["created_at"], format="ISO8601", utc=True)
    closed_ts = pd.to_datetime(df["closed_at"], format="ISO8601", utc=True, errors="coerce")
    cells = [_parse_cell(c) for c in df["grid_cell_id"].astype(str)]
    cats = df["category"].astype(str).tolist()
    subcats = df["subcategory"].astype(str).tolist()

    dup_uf = UnionFind(n)
    rep_uf = UnionFind(n)

    is_duplicate = [False] * n
    is_repeat = [False] * n
    repeat_after_closure = [False] * n
    prior_complaint_id: list[str | None] = [None] * n

    # Group indices by category for fast pairwise comparison
    cat_indices: dict[str, list[int]] = defaultdict(list)
    for idx, cat in enumerate(cats):
        cat_indices[cat].append(idx)

    for cat, idxs in cat_indices.items():
        # Sort chronologically within category
        idxs.sort(key=lambda i: created_ts.iloc[i])
        m = len(idxs)
        if m < 2:
            continue
        sub_emb = emb[idxs]
        sim_mat = sub_emb @ sub_emb.T  # already L2-normalized

        for a_pos in range(m):
            i = idxs[a_pos]
            ti = created_ts.iloc[i]
            ci_lat, ci_lng = cells[i]
            # Look forward within repeat_window_days
            for b_pos in range(a_pos + 1, m):
                j = idxs[b_pos]
                tj = created_ts.iloc[j]
                dt_days = (tj - ti).total_seconds() / 86400.0
                if dt_days > repeat_window_days:
                    break
                cj_lat, cj_lng = cells[j]
                if abs(ci_lat - cj_lat) > cell_step_radius or abs(ci_lng - cj_lng) > cell_step_radius:
                    continue

                sim = float(sim_mat[a_pos, b_pos])
                same_subcat = subcats[i] == subcats[j]
                if sim >= dup_thresh and dt_days <= 2.0:
                    dup_uf.union(i, j)
                    is_duplicate[j] = True

                if sim >= sim_thresh or (same_subcat and sim >= 0.30):
                    rep_uf.union(i, j)
                    is_repeat[j] = True
                    ci_closed = closed_ts.iloc[i]
                    if pd.notna(ci_closed) and tj > ci_closed and (tj - ci_closed).total_seconds() / 86400.0 <= 30.0:
                        repeat_after_closure[j] = True
                        if prior_complaint_id[j] is None:
                            prior_complaint_id[j] = str(df.iloc[i]["id"])

    # Assign duplicate_group_id
    dup_groups: dict[int, list[int]] = defaultdict(list)
    for i in range(n):
        dup_groups[dup_uf.find(i)].append(i)
    dup_group_id: list[str | None] = [None] * n
    dg_counter = 1
    for root, members in dup_groups.items():
        if len(members) > 1:
            gid = f"DUP-{dg_counter:04d}"
            dg_counter += 1
            for m_idx in members:
                dup_group_id[m_idx] = gid

    # Connected components over repeat links, minimum size 5
    rep_groups: dict[int, list[int]] = defaultdict(list)
    for i in range(n):
        rep_groups[rep_uf.find(i)].append(i)

    valid_clusters = [members for members in rep_groups.values() if len(members) >= 5]
    # Sort by size desc for deterministic IDs
    valid_clusters.sort(key=lambda m: (-len(m), str(df.iloc[m[0]]["district"])))

    cluster_ids: list[str | None] = [None] * n
    clusters_out: list[dict[str, Any]] = []

    max_vol = max((len(m) for m in valid_clusters), default=1)

    for idx_c, members in enumerate(valid_clusters, start=1):
        cid = f"CL-{idx_c:03d}"
        for m_idx in members:
            cluster_ids[m_idx] = cid

        sub = df.iloc[members]
        total_cnt = len(members)
        # Unique count: distinct duplicate_group_id + ungrouped complaints
        seen_dups = set()
        unique_cnt = 0
        for m_idx in members:
            gid = dup_group_id[m_idx]
            if gid is None:
                unique_cnt += 1
            elif gid not in seen_dups:
                seen_dups.add(gid)
                unique_cnt += 1

        reopened_cnt = int((sub["reopened_count"] > 0).sum())
        rac_cnt = sum(1 for m_idx in members if repeat_after_closure[m_idx])
        reopen_rate = round(reopened_cnt / total_cnt, 4)

        t_min = created_ts.iloc[members].min()
        t_max = created_ts.iloc[members].max()
        duration_days = max(1, int((t_max - t_min).total_seconds() // 86400))
        days_since_last = max(0.0, (ref_date - t_max).total_seconds() / 86400.0)

        # Transparent risk score (0-100) with explicit breakdown
        w_vol = round(min(1.0, total_cnt / max(max_vol, 1)) * 30.0, 2)
        w_reopen = round(min(1.0, reopen_rate / 0.6) * 25.0, 2)
        w_rac = round(min(1.0, (rac_cnt / total_cnt) / 0.5) * 20.0, 2)
        w_recency = round(max(0.0, 1.0 - days_since_last / 30.0) * 15.0, 2)
        w_dur = round(min(1.0, duration_days / 180.0) * 10.0, 2)
        risk_score = round(w_vol + w_reopen + w_rac + w_recency + w_dur, 1)

        top_cat = str(sub["category"].mode().iloc[0])
        top_sub = str(sub["subcategory"].mode().iloc[0])
        top_dist = str(sub["district"].mode().iloc[0])
        top_area = str(sub["area_name"].mode().iloc[0])

        clusters_out.append(
            {
                "id": cid,
                "title": f"{top_cat}: {top_sub} — {top_area}, {top_dist}",
                "category": top_cat,
                "department": "Urban Administration",
                "district": top_dist,
                "grid_cell_ids": sorted(sub["grid_cell_id"].unique().tolist()),
                "complaint_count": total_cnt,
                "unique_count": unique_cnt,
                "reopened_count": reopened_cnt,
                "repeat_after_closure_count": rac_cnt,
                "reopen_rate": reopen_rate,
                "first_seen": t_min.isoformat(),
                "last_seen": t_max.isoformat(),
                "risk_score": risk_score,
                "risk_breakdown": {
                    "volume": w_vol,
                    "reopen_rate": w_reopen,
                    "repeat_after_closure": w_rac,
                    "recency": w_recency,
                    "duration": w_dur,
                    "duration_days": duration_days,
                },
                "status": "emerging" if duration_days <= 7 and days_since_last <= 5 else "active",
            }
        )

    df["is_duplicate"] = is_duplicate
    df["duplicate_group_id"] = dup_group_id
    df["is_repeat"] = is_repeat
    df["repeat_after_closure"] = repeat_after_closure
    df["prior_complaint_id"] = prior_complaint_id
    df["cluster_id"] = cluster_ids
    df.to_csv(DATA_DIR / "complaints_clustered.csv", index=False)

    (DATA_DIR / "clusters.json").write_text(
        json.dumps(clusters_out, indent=2, ensure_ascii=False), encoding="utf-8"
    )

    # Validate against ground_truth.csv
    gt_path = DATA_DIR / "ground_truth.csv"
    validation: dict[str, Any] = {}
    if gt_path.exists():
        gt = pd.read_csv(gt_path)
        merged = df[["id", "cluster_id"]].merge(gt, left_on="id", right_on="complaint_id")
        patterns = [p for p in merged["pattern_id"].unique() if p != "NOISE"]
        recovered = []
        for p in patterns:
            sub_p = merged[merged["pattern_id"] == p]
            in_clusters = sub_p["cluster_id"].notna().sum()
            if in_clusters >= 5:
                recovered.append(p)
        noise_clustered = int(merged[merged["is_noise"]]["cluster_id"].notna().sum())
        noise_total = int(merged["is_noise"].sum())
        validation = {
            "total_patterns": len(patterns),
            "recovered_patterns": len(recovered),
            "recovered_list": sorted(recovered),
            "noise_clustered": noise_clustered,
            "noise_total": noise_total,
            "noise_clustered_pct": round(100.0 * noise_clustered / max(noise_total, 1), 2),
        }

    return {
        "cluster_count": len(clusters_out),
        "settings_used": settings,
        "validation": validation,
    }


if __name__ == "__main__":
    res = run_clustering()
    print(f"Clusters formed: {res['cluster_count']}")
    print("Validation against ground_truth.csv:", json.dumps(res["validation"], indent=2))
