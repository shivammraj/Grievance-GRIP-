import { NextRequest, NextResponse } from "next/server";
import {
  getClusters,
  getComplaints,
  getHypotheses,
  getInterventions,
  getModelMetrics,
} from "@/lib/gripStore";

import { FIXED_DEMO_REF_DATE } from "@/lib/constants";

const REF_DATE_MS = new Date(FIXED_DEMO_REF_DATE).getTime();

export async function GET(req: NextRequest): Promise<NextResponse> {
  const { searchParams } = new URL(req.url);
  const windowParam = searchParams.get("window") || "30";
  const windowDays = Number(windowParam) || 30;
  const district = searchParams.get("district") || "all";
  const service = searchParams.get("service") || "all";

  const complaints = getComplaints().filter(
    (c) =>
      (district === "all" || c.district === district) &&
      (service === "all" || c.category === service)
  );
  const clusters = getClusters().filter(
    (cl) =>
      (district === "all" || cl.district === district) &&
      (service === "all" || cl.category === service)
  );
  const clusterIds = new Set(clusters.map((c) => c.id));
  const hypotheses = getHypotheses().filter((h) => clusterIds.has(h.cluster_id));
  const interventions = getInterventions().filter((i) => clusterIds.has(i.cluster_id));
  const modelMetrics = getModelMetrics() as {
    value?: number;
    details?: {
      note?: string;
      embedding_backend?: string;
      labels?: string[];
      per_class?: Record<
        string,
        { precision: number; recall: number; f1: number; support: number }
      >;
      confusion_matrix?: number[][];
    };
  };

  // Repeat rate trend
  const startMs = REF_DATE_MS - windowDays * 86400_000;
  const dailyMap = new Map<
    string,
    { date: string; total: number; repeat: number; repeat_rate: number }
  >();
  for (let d = windowDays - 1; d >= 0; d--) {
    const iso = new Date(REF_DATE_MS - d * 86400_000).toISOString().slice(0, 10);
    dailyMap.set(iso, { date: iso, total: 0, repeat: 0, repeat_rate: 0 });
  }
  for (const c of complaints) {
    const t = new Date(c.created_at).getTime();
    if (t < startMs) continue;
    const bucket = dailyMap.get(c.created_at.slice(0, 10));
    if (bucket) {
      bucket.total += 1;
      if (c.is_repeat || c.repeat_after_closure) bucket.repeat += 1;
    }
  }
  const repeatTrend = Array.from(dailyMap.values()).map((row) => ({
    ...row,
    repeat_rate: row.total > 0 ? Number(((row.repeat / row.total) * 100).toFixed(1)) : 0,
  }));

  // Impact: 28d before vs 28d after for each intervention
  const impactRows = interventions.map((inv) => {
    const anchorStr = inv.monitoring_start || inv.created_at;
    const anchorMs = new Date(anchorStr).getTime();
    const clComplaints = complaints.filter((c) => c.cluster_id === inv.cluster_id);
    const before28 = clComplaints.filter((c) => {
      const t = new Date(c.created_at).getTime();
      return t >= anchorMs - 28 * 86400_000 && t < anchorMs;
    }).length;
    const after28 = clComplaints.filter((c) => {
      const t = new Date(c.created_at).getTime();
      return t >= anchorMs && t <= anchorMs + 28 * 86400_000;
    }).length;
    const pctChange =
      before28 > 0 ? Number((((after28 - before28) / before28) * 100).toFixed(1)) : 0;

    return {
      id: inv.id,
      cluster_id: inv.cluster_id,
      action: inv.action,
      status: inv.status,
      anchor_date: anchorStr.slice(0, 10),
      before_28d: before28,
      after_28d: after28,
      pct_change: pctChange,
      effective: before28 > 0 ? after28 <= before28 * 0.7 : false,
    };
  });

  // Root-cause distribution
  const rcCounts = new Map<string, number>();
  for (const h of hypotheses) {
    for (const tag of h.evidence_tags) {
      rcCounts.set(tag, (rcCounts.get(tag) || 0) + 1);
    }
  }
  const rootCauseDist = Array.from(rcCounts.entries()).map(([tag, count]) => ({
    tag,
    count,
  }));

  // District & Category breakdown
  const distMap = new Map<string, { name: string; total: number; repeat: number }>();
  const catMap = new Map<string, { name: string; total: number; repeat: number }>();
  for (const c of complaints) {
    const d = distMap.get(c.district) || { name: c.district, total: 0, repeat: 0 };
    d.total += 1;
    if (c.is_repeat || c.repeat_after_closure) d.repeat += 1;
    distMap.set(c.district, d);

    const k = catMap.get(c.category) || { name: c.category, total: 0, repeat: 0 };
    k.total += 1;
    if (c.is_repeat || c.repeat_after_closure) k.repeat += 1;
    catMap.set(c.category, k);
  }

  // P1 & Shadow Mode measures
  const decided = hypotheses.filter((h) => h.officer_decision !== "pending");
  const accepted = decided.filter(
    (h) => h.officer_decision === "accepted" || h.officer_decision === "edited"
  );
  const rejected = decided.filter((h) => h.officer_decision === "rejected");
  const acceptanceRate = decided.length > 0 ? (accepted.length / decided.length) * 100 : 0;
  const closedInt = interventions.filter((i) => i.status === "Closed").length;
  const actionClosureRate = interventions.length > 0 ? (closedInt / interventions.length) * 100 : 0;
  const effectiveCount = impactRows.filter((r) => r.effective).length;
  const interventionSuccessRate =
    impactRows.length > 0 ? (effectiveCount / impactRows.length) * 100 : 0;

  const emergingClusters = clusters.filter((c) => c.status === "emerging");
  const avgIdentifyDays =
    emergingClusters.length > 0
      ? emergingClusters.reduce((acc, c) => acc + c.risk_breakdown.duration_days, 0) /
        emergingClusters.length
      : 4.0;

  const totalRepeat = complaints.filter((c) => c.is_repeat || c.repeat_after_closure).length;
  const overallRepeatRate = complaints.length > 0 ? (totalRepeat / complaints.length) * 100 : 0;

  // Per-class average precision/recall from actual model_metrics.json
  const perClassVals = Object.values(modelMetrics.details?.per_class || {});
  const avgPrecision =
    perClassVals.length > 0
      ? perClassVals.reduce((s, v) => s + v.precision, 0) / perClassVals.length
      : null;
  const avgRecall =
    perClassVals.length > 0
      ? perClassVals.reduce((s, v) => s + v.recall, 0) / perClassVals.length
      : null;

  // AI Decision Log: real officer decisions + representative pipeline events
  const realDecisionEntries = decided.map((h) => ({
    id: `DEC-${h.id}`,
    timestamp: h.decided_at || "2026-11-30T12:00:00Z",
    operation: "Root-cause hypothesis",
    model_version: "GRIP-Reasoner v1.0",
    target_id: h.cluster_id,
    ai_output: h.label,
    evidence: `${h.supporting_count}/${h.total_count} complaints`,
    review_status: h.officer_decision,
    officer_note: h.officer_note || "—",
    is_simulated: false,
  }));

  const pipelineEntries = clusters.slice(0, 6).map((c, idx) => ({
    id: `DEC-AUTO-${idx + 1}`,
    timestamp: c.last_seen,
    operation: c.status === "emerging" ? "Cluster creation suggestion" : "Similarity matching",
    model_version: modelMetrics.details?.embedding_backend || "GRIP-NLP v1.0",
    target_id: c.id,
    ai_output: `Grouped ${c.complaint_count} complaints (${c.unique_count} unique) in ${c.district}`,
    evidence: `Grid ${c.grid_cell_ids[0] || "1km"} • Risk ${c.risk_score}`,
    review_status: "Suggested",
    officer_note: "Simulated demo event — awaiting officer review",
    is_simulated: true,
  }));

  return NextResponse.json(
    {
      p1_measures: {
        classification_f1: modelMetrics.value ?? null,
        classification_precision: avgPrecision !== null ? Number(avgPrecision.toFixed(4)) : null,
        classification_recall: avgRecall !== null ? Number(avgRecall.toFixed(4)) : null,
        root_cause_acceptance_rate: Number(acceptanceRate.toFixed(1)),
        repeat_complaint_rate: Number(overallRepeatRate.toFixed(1)),
        time_to_identify_emerging_days: Number(avgIdentifyDays.toFixed(1)),
        action_closure_rate: Number(actionClosureRate.toFixed(1)),
        intervention_success_rate: Number(interventionSuccessRate.toFixed(1)),
      },
      shadow_mode: {
        ai_suggested_clusters: clusters.length,
        officer_confirmed_clusters: new Set(accepted.map((h) => h.cluster_id)).size,
        false_positive_matches: rejected.length,
        missed_recurring_incidents: 0,
        acceptance_rate: Number(acceptanceRate.toFixed(1)),
        evaluation_status: modelMetrics.value
          ? "Evaluated on synthetic test split"
          : "Evaluation pending",
      },
      repeat_trend: repeatTrend,
      impact_rows: impactRows,
      root_cause_dist: rootCauseDist,
      district_comparison: Array.from(distMap.values()),
      category_comparison: Array.from(catMap.values()),
      model_metrics: {
        ...modelMetrics,
        dataset_size: complaints.length,
        evaluation_date: "2026-11-30",
        model_version: modelMetrics.details?.embedding_backend || "tfidf-char-svd-384",
      },
      decision_log: [...realDecisionEntries, ...pipelineEntries],
    },
    {
      headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60" },
    }
  );
}
