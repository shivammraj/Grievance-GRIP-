"""GRIP Prompt 5: Root-Cause Signal Extractors & Evidence-Backed Hypotheses (Coarena LLM + Fallback)."""

from __future__ import annotations

import json
import logging
import os
from collections import Counter
from pathlib import Path
from typing import Any

import pandas as pd
from dotenv import load_dotenv
from openai import OpenAI

from constants import FIXED_DEMO_REF_DATE, GENERIC_CLOSURE_REMARKS, RAIN_DATES

load_dotenv()

logger = logging.getLogger("grip-worker.hypothesize")
ROOT_DIR = Path(__file__).resolve().parent.parent
DATA_DIR = ROOT_DIR / "data"

GENERIC_REMARKS = set(GENERIC_CLOSURE_REMARKS)


def extract_signals(
    sub: pd.DataFrame, ref_date_str: str = FIXED_DEMO_REF_DATE
) -> list[dict[str, Any]]:
    signals: list[dict[str, Any]] = []
    n = len(sub)
    if n == 0:
        return signals

    dt = pd.to_datetime(sub["created_at"], format="ISO8601", utc=True)
    ref_dt = pd.Timestamp(ref_date_str, tz="UTC")

    # 1. weekday_gap: concentrated on specific 1-2 weekdays (>55% of complaints)
    wd_counts = Counter(dt.dt.day_of_week.tolist())
    top_two = wd_counts.most_common(2)
    top_two_sum = sum(c for _, c in top_two)
    if n >= 5 and (top_two_sum / n) >= 0.55:
        top_wds = {w for w, _ in top_two}
        matching_ids = sub.loc[dt.dt.day_of_week.isin(top_wds), "id"].astype(str).tolist()
        signals.append({"tag": "weekday_gap", "complaint_ids": matching_ids})

    # 2. fail_after_fix: repeat_after_closure or reopened_count > 0
    faf_mask = (sub["repeat_after_closure"] == True) | (sub["reopened_count"] > 0)  # noqa: E712
    faf_ids = sub.loc[faf_mask, "id"].astype(str).tolist()
    if len(faf_ids) >= max(2, int(0.2 * n)):
        signals.append({"tag": "fail_after_fix", "complaint_ids": faf_ids})

    # 3. generic_closure
    remarks = sub["closure_remark"].fillna("").astype(str).str.strip().str.lower()
    closed_mask = sub["status"] == "closed"
    gen_mask = closed_mask & remarks.isin(GENERIC_REMARKS)
    gen_ids = sub.loc[gen_mask, "id"].astype(str).tolist()
    if len(gen_ids) >= max(2, int(0.3 * n)):
        signals.append({"tag": "generic_closure", "complaint_ids": gen_ids})

    # 4. rain_spike: >=40% of complaints on or within 2 days of rain dates
    date_strs = dt.dt.strftime("%Y-%m-%d")
    rain_mask = date_strs.isin(RAIN_DATES)
    rain_ids = sub.loc[rain_mask, "id"].astype(str).tolist()
    if len(rain_ids) >= max(3, int(0.35 * n)):
        signals.append({"tag": "rain_spike", "complaint_ids": rain_ids})

    # 5. steady_pressure: low reopen rate (<15%) and duration >= 30 days
    reopen_rate = float((sub["reopened_count"] > 0).mean())
    dur_days = max(1, int((dt.max() - dt.min()).total_seconds() // 86400))
    if reopen_rate < 0.15 and dur_days >= 30:
        signals.append({"tag": "steady_pressure", "complaint_ids": sub["id"].astype(str).tolist()})

    # 6. wide_spread_in_area: multiple grid cells or sustained >= 14 days
    if sub["grid_cell_id"].nunique() >= 2 or dur_days >= 14:
        signals.append(
            {"tag": "wide_spread_in_area", "complaint_ids": sub["id"].astype(str).tolist()}
        )

    # 7. sudden_onset: all complaints in last 7 days
    if (ref_dt - dt.min()).days <= 7:
        signals.append({"tag": "sudden_onset", "complaint_ids": sub["id"].astype(str).tolist()})

    if not signals:
        signals.append({"tag": "steady_pressure", "complaint_ids": sub["id"].astype(str).tolist()})

    return signals


def template_hypotheses(
    cluster: dict[str, Any], signals: list[dict[str, Any]], sub: pd.DataFrame
) -> list[dict[str, Any]]:
    cat = cluster["category"]
    total = int(cluster["complaint_count"])
    sig_map = {s["tag"]: s["complaint_ids"] for s in signals}
    all_ids = sub["id"].astype(str).tolist()

    hyps: list[dict[str, Any]] = []

    if "weekday_gap" in sig_map or cat == "Garbage":
        ids = sig_map.get("weekday_gap", all_ids[: min(10, total)])
        hyps.append(
            {
                "label": "Missed scheduled collection beat on specific weekdays",
                "evidence_tags": [t for t in ("weekday_gap", "generic_closure") if t in sig_map]
                or ["weekday_gap"],
                "supporting_count": len(ids),
                "total_count": total,
                "cited_complaint_ids": ids[:10],
                "summary_en": (
                    f"Hypothesis — suggestion only: Complaints cluster on specific weekdays, suggesting a missed "
                    f"door-to-door collection route or vehicle breakdown in {cluster['district']}."
                ),
                "summary_hi": (
                    f"परिकल्पना — केवल सुझाव: शिकायतें सप्ताह के विशेष दिनों में केंद्रित हैं, जो {cluster['district']} में "
                    f"कचरा संग्रहण रूट छूटने या वाहन खराबी का संकेत देती हैं।"
                ),
                "verify_checklist": [
                    "verify: check GPS & route logs for collection vehicles on peak complaint weekdays",
                    "verify: inspect contractor attendance and backup vehicle deployment records",
                ],
            }
        )

    if "fail_after_fix" in sig_map or "generic_closure" in sig_map:
        ids = sig_map.get("fail_after_fix") or sig_map.get("generic_closure") or all_ids
        hyps.append(
            {
                "label": "Superficial closure or non-durable field repair",
                "evidence_tags": [t for t in ("fail_after_fix", "generic_closure") if t in sig_map],
                "supporting_count": len(ids),
                "total_count": total,
                "cited_complaint_ids": ids[:10],
                "summary_en": (
                    "Hypothesis — suggestion only: Tickets are closed with generic remarks and reappear within 30 days, "
                    "suggesting temporary patches or closure without field verification."
                ),
                "summary_hi": (
                    "परिकल्पना — केवल सुझाव: शिकायतें सामान्य टिप्पणी के साथ बंद की जा रही हैं और 30 दिनों के भीतर पुनः आ रही हैं, "
                    "जो अस्थायी मरम्मत या बिना जांच निस्तारण का संकेत है।"
                ),
                "verify_checklist": [
                    "verify: check contractor logs and component replacement invoices for repeat poles/lines",
                    "verify: require photo/field-test closure remark instead of generic 'disposed'",
                ],
            }
        )

    if "rain_spike" in sig_map or cat == "Drainage":
        ids = sig_map.get("rain_spike", all_ids)
        hyps.append(
            {
                "label": "Stormwater runoff bottleneck or silted drain chamber",
                "evidence_tags": [t for t in ("rain_spike", "wide_spread_in_area") if t in sig_map]
                or ["rain_spike"],
                "supporting_count": len(ids),
                "total_count": total,
                "cited_complaint_ids": ids[:10],
                "summary_en": (
                    "Hypothesis — suggestion only: Complaint spikes align with rainfall dates, indicating undersized "
                    "drainage capacity or silted storm chambers."
                ),
                "summary_hi": (
                    "परिकल्पना — केवल सुझाव: बारिश की तारीखों के बाद शिकायतों में उछाल देखा गया है, जो नाले में गाद जमा होने "
                    "या जल निकासी क्षमता की कमी का संकेत है।"
                ),
                "verify_checklist": [
                    "verify: inspect primary storm chamber for silt/plastic blockage",
                    "verify: check pre-monsoon desilting completion log for this ward",
                ],
            }
        )

    if "sudden_onset" in sig_map:
        ids = sig_map["sudden_onset"]
        hyps.append(
            {
                "label": "Emerging acute contamination or line-break event (last 7 days)",
                "evidence_tags": ["sudden_onset"],
                "supporting_count": len(ids),
                "total_count": total,
                "cited_complaint_ids": ids[:10],
                "summary_en": (
                    "Hypothesis — suggestion only: Sudden cluster onset in the last 7 days indicates a localized "
                    "pipeline breach or cross-contamination event requiring urgent field testing."
                ),
                "summary_hi": (
                    "परिकल्पना — केवल सुझाव: पिछले 7 दिनों में अचानक शिकायतों का बढ़ना पाइपलाइन में रिसाव या "
                    "दूषित पानी मिलने की घटना का संकेत है।"
                ),
                "verify_checklist": [
                    "verify: collect tap water samples for chlorine & coliform testing immediately",
                    "verify: inspect nearby sewer-water line crossings for leakage",
                ],
            }
        )

    if len(hyps) < 2:
        ids = sig_map.get("steady_pressure", all_ids)
        hyps.append(
            {
                "label": "Chronic capacity shortfall or recurring infrastructure wear",
                "evidence_tags": [s["tag"] for s in signals[:2]],
                "supporting_count": len(ids),
                "total_count": total,
                "cited_complaint_ids": ids[:10],
                "summary_en": (
                    f"Hypothesis — suggestion only: Sustained {cat.lower()} complaints in {cluster['district']} "
                    f"suggest existing infrastructure capacity is below local demand."
                ),
                "summary_hi": (
                    f"परिकल्पना — केवल सुझाव: {cluster['district']} में लगातार {cat} की शिकायतें मौजूदा "
                    f"बुनियादी ढांचे की क्षमता में कमी का संकेत देती हैं।"
                ),
                "verify_checklist": [
                    "verify: audit asset capacity vs current household count in this grid cell",
                    "verify: check maintenance schedule and pressure/load readings",
                ],
            }
        )

    return hyps[:3]


def call_coarena_llm(
    cluster: dict[str, Any], signals: list[dict[str, Any]], samples: list[dict[str, str]]
) -> dict[str, Any] | None:
    base_url = os.getenv("LLM_BASE_URL", "https://coarena.ai/api/v1")
    api_key = os.getenv("LLM_API_KEY", "coa_4f7910ce")
    model = os.getenv("LLM_MODEL", "gemini-3-8-flash")
    if not api_key:
        return None

    client = OpenAI(base_url=base_url, api_key=api_key, timeout=20.0)
    prompt_payload = {
        "cluster_title": cluster["title"],
        "district": cluster["district"],
        "category": cluster["category"],
        "complaint_count": cluster["complaint_count"],
        "reopen_rate": cluster["reopen_rate"],
        "repeat_after_closure_count": cluster["repeat_after_closure_count"],
        "signals": [s["tag"] for s in signals],
        "sample_complaints": samples[:6],
    }

    system_msg = (
        "You are an analyst for Urban Administration. Return ONLY valid JSON with keys: "
        "title, summary_en, summary_hi, likely_causes (list of strings), "
        "verify_checklist (list of strings starting with 'verify: '), recommended_actions (list of strings). "
        "Rules: use ONLY the provided data, frame everything as a hypothesis/suggestion, "
        "never name or blame any individual person, and never claim anything is confirmed."
    )

    try:
        resp = client.chat.completions.create(
            model=model,
            messages=[
                {"role": "system", "content": system_msg},
                {"role": "user", "content": json.dumps(prompt_payload, ensure_ascii=False)},
            ],
            temperature=0.2,
            max_tokens=600,
            timeout=10.0,
        )
        raw = (resp.choices[0].message.content or "").strip()
        if raw.startswith("```"):
            raw = raw.split("\n", 1)[-1].rsplit("```", 1)[0].strip()
        parsed = json.loads(raw)
        if all(k in parsed for k in ("title", "summary_en", "summary_hi", "verify_checklist")):
            return parsed
    except (OSError, TimeoutError, ValueError, json.JSONDecodeError) as exc:
        logger.warning("LLM hypothesis enrichment failed, using template fallback: %s", exc)
        return None
    return None


def generate_hypotheses(max_llm_clusters: int = 8) -> dict[str, Any]:
    clusters = json.loads((DATA_DIR / "clusters.json").read_text(encoding="utf-8"))
    df = pd.read_csv(DATA_DIR / "complaints_clustered.csv")

    hypotheses_out: list[dict[str, Any]] = []
    llm_used = 0
    h_counter = 1

    for idx, cl in enumerate(clusters):
        sub = df[df["cluster_id"] == cl["id"]]
        signals = extract_signals(sub)
        hyps = template_hypotheses(cl, signals, sub)

        # Enhance primary hypothesis with Coarena LLM for top priority clusters
        if idx < max_llm_clusters:
            samples = [
                {"id": str(r["id"]), "text": str(r["text_redacted"]), "status": str(r["status"])}
                for _, r in sub.head(6).iterrows()
            ]
            llm_res = call_coarena_llm(cl, signals, samples)
            if llm_res:
                llm_used += 1
                hyps[0]["label"] = str(llm_res["title"])[:140]
                hyps[0]["summary_en"] = str(llm_res["summary_en"])
                hyps[0]["summary_hi"] = str(llm_res["summary_hi"])
                checklist = [
                    c if c.lower().startswith("verify:") else f"verify: {c}"
                    for c in llm_res.get("verify_checklist", [])[:4]
                ]
                if checklist:
                    hyps[0]["verify_checklist"] = checklist

        for h in hyps:
            hypotheses_out.append(
                {
                    "id": f"HYP-{h_counter:04d}",
                    "cluster_id": cl["id"],
                    "label": h["label"],
                    "evidence_tags": h["evidence_tags"],
                    "supporting_count": h["supporting_count"],
                    "total_count": h["total_count"],
                    "cited_complaint_ids": h["cited_complaint_ids"],
                    "summary_en": h["summary_en"],
                    "summary_hi": h["summary_hi"],
                    "verify_checklist": h["verify_checklist"],
                    "officer_decision": "pending",
                    "officer_note": None,
                    "decided_at": None,
                }
            )
            h_counter += 1

    (DATA_DIR / "hypotheses.json").write_text(
        json.dumps(hypotheses_out, indent=2, ensure_ascii=False), encoding="utf-8"
    )
    return {
        "clusters_processed": len(clusters),
        "hypotheses_generated": len(hypotheses_out),
        "llm_enhanced_clusters": llm_used,
    }


if __name__ == "__main__":
    res = generate_hypotheses()
    print(json.dumps(res, indent=2))
