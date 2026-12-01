import { NextRequest, NextResponse } from "next/server";
import { getClusters, getComplaints, getHypotheses, getInterventions } from "@/lib/gripStore";

import { FIXED_DEMO_REF_DATE } from "@/lib/constants";

const REF_DATE_MS = new Date(FIXED_DEMO_REF_DATE).getTime();

function parseCellCoords(cellId: string): { lat: number; lng: number } | null {
  const parts = cellId.split("_");
  if (parts.length !== 3) return null;
  const lat = Number(parts[1]);
  const lng = Number(parts[2]);
  if (Number.isNaN(lat) || Number.isNaN(lng)) return null;
  return { lat, lng };
}

const SERVICE_LABEL: Record<string, string> = {
  Garbage: "Sanitation",
  Water: "Water Supply",
  Drainage: "Drainage",
  Streetlight: "Street Lighting",
};

export async function GET(req: NextRequest): Promise<NextResponse> {
  const { searchParams } = new URL(req.url);
  const district = searchParams.get("district") || "all";
  const service = searchParams.get("service") || "all";
  const dateRange = searchParams.get("dateRange") || "30d";
  const search = (searchParams.get("search") || "").trim().toLowerCase();

  const daysMap: Record<string, number> = {
    "7d": 7,
    "30d": 30,
    "90d": 90,
    "180d": 180,
  };
  const rangeDays = daysMap[dateRange] || 30;
  const cutoffMs = REF_DATE_MS - rangeDays * 86400_000;

  const allComplaints = getComplaints().filter((c) => {
    if (district !== "all" && c.district !== district) return false;
    if (service !== "all" && c.category !== service) return false;
    return true;
  });

  const rangedComplaints = allComplaints.filter(
    (c) => new Date(c.created_at).getTime() >= cutoffMs
  );

  // Hero KPI: Repeat Complaint Rate (last 30d vs previous 30d)
  const last30Start = REF_DATE_MS - 30 * 86400_000;
  const prev30Start = REF_DATE_MS - 60 * 86400_000;
  const last30 = allComplaints.filter((c) => {
    const t = new Date(c.created_at).getTime();
    return t >= last30Start && t <= REF_DATE_MS;
  });
  const prev30 = allComplaints.filter((c) => {
    const t = new Date(c.created_at).getTime();
    return t >= prev30Start && t < last30Start;
  });

  const repeatRate30 =
    last30.length > 0
      ? (last30.filter((c) => c.is_repeat || c.repeat_after_closure).length / last30.length) * 100
      : 0;
  const repeatRatePrev30 =
    prev30.length > 0
      ? (prev30.filter((c) => c.is_repeat || c.repeat_after_closure).length / prev30.length) * 100
      : 0;

  const clusters = getClusters().filter((cl) => {
    if (district !== "all" && cl.district !== district) return false;
    if (service !== "all" && cl.category !== service) return false;
    if (
      search &&
      !cl.title.toLowerCase().includes(search) &&
      !cl.id.toLowerCase().includes(search)
    ) {
      return false;
    }
    return true;
  });

  const clusterIds = new Set(clusters.map((c) => c.id));
  const hypotheses = getHypotheses().filter((h) => clusterIds.has(h.cluster_id));
  const interventions = getInterventions().filter((i) => clusterIds.has(i.cluster_id));

  const decidedHyps = hypotheses.filter((h) => h.officer_decision !== "pending");
  const acceptedHyps = decidedHyps.filter(
    (h) => h.officer_decision === "accepted" || h.officer_decision === "edited"
  );
  const acceptanceRate =
    decidedHyps.length > 0 ? (acceptedHyps.length / decidedHyps.length) * 100 : 0;

  const pendingInterventions = interventions.filter((i) => i.status !== "Closed").length;
  const closedInterventions = interventions.filter((i) => i.status === "Closed").length;
  const verifiedResolutions = interventions.filter(
    (i) => i.status === "Closed" && i.outcome?.startsWith("Effective")
  ).length;
  const actionClosureRate =
    interventions.length > 0 ? (closedInterventions / interventions.length) * 100 : 0;

  const activeRepeatIncidents = rangedComplaints.filter(
    (c) => c.is_repeat || c.repeat_after_closure
  ).length;
  const highRiskClusters = clusters.filter((c) => c.risk_score >= 65).length;

  // Operational Work Queue counts
  const newIncidentsReview = allComplaints.filter(
    (c) => new Date(c.created_at).getTime() >= REF_DATE_MS - 7 * 86400_000 && c.status === "open"
  ).length;
  const hypothesesPending = hypotheses.filter((h) => h.officer_decision === "pending").length;
  const interventionsToAssign = interventions.filter((i) => i.status === "Proposed").length;
  const delayedActions = interventions.filter(
    (i) => i.status !== "Closed" && i.due_date && i.due_date < "2026-11-30"
  ).length;
  const resolutionsAwaitingVerification = interventions.filter(
    (i) => i.status === "Monitoring"
  ).length;

  // Intervention Status Donut
  const stageCounts = ["Proposed", "Approved", "In Progress", "Monitoring", "Closed"].map(
    (stage) => ({
      name: stage,
      value: interventions.filter((i) => i.status === stage).length,
    })
  );

  // 90-day daily trend
  const trendStart = REF_DATE_MS - 90 * 86400_000;
  const dailyMap = new Map<string, { date: string; total: number; repeat: number }>();
  for (let d = 89; d >= 0; d--) {
    const iso = new Date(REF_DATE_MS - d * 86400_000).toISOString().slice(0, 10);
    dailyMap.set(iso, { date: iso, total: 0, repeat: 0 });
  }
  for (const c of allComplaints) {
    const t = new Date(c.created_at).getTime();
    if (t < trendStart) continue;
    const iso = c.created_at.slice(0, 10);
    const bucket = dailyMap.get(iso);
    if (bucket) {
      bucket.total += 1;
      if (c.is_repeat || c.repeat_after_closure) bucket.repeat += 1;
    }
  }

  // Emerging issue alerts
  const last7Start = REF_DATE_MS - 7 * 86400_000;
  const baseStart = REF_DATE_MS - 35 * 86400_000;
  const alerts: Array<{
    cluster_id: string;
    title: string;
    district: string;
    category: string;
    last7_count: number;
    baseline_weekly: number;
    ratio: number;
    first_complaint_date: string;
    detected_date: string;
  }> = [];

  for (const cl of clusters) {
    const clComplaints = allComplaints.filter((c) => c.cluster_id === cl.id);
    const l7 = clComplaints.filter((c) => new Date(c.created_at).getTime() >= last7Start).length;
    const baseTotal = clComplaints.filter((c) => {
      const t = new Date(c.created_at).getTime();
      return t >= baseStart && t < last7Start;
    }).length;
    const baselineWeekly = baseTotal / 4;
    const ratio = baselineWeekly > 0 ? l7 / baselineWeekly : l7 >= 5 ? l7 : 0;
    if (l7 >= 5 && (ratio >= 2 || cl.status === "emerging")) {
      alerts.push({
        cluster_id: cl.id,
        title: cl.title,
        district: cl.district,
        category: cl.category,
        last7_count: l7,
        baseline_weekly: Number(baselineWeekly.toFixed(1)),
        ratio: Number(ratio.toFixed(1)),
        first_complaint_date: cl.first_seen.slice(0, 10),
        detected_date: cl.last_seen.slice(0, 10),
      });
    }
  }
  alerts.sort((a, b) => b.last7_count - a.last7_count);

  // Map grid-cell circles (~1 km grid cells only)
  const cellMap = new Map<
    string,
    {
      grid_cell_id: string;
      lat: number;
      lng: number;
      district: string;
      volume: number;
      max_risk: number;
      cluster_id: string;
      title: string;
    }
  >();
  for (const cl of clusters) {
    for (const gid of cl.grid_cell_ids) {
      const coords = parseCellCoords(gid);
      if (!coords) continue;
      const existing = cellMap.get(gid);
      if (!existing || cl.risk_score > existing.max_risk) {
        cellMap.set(gid, {
          grid_cell_id: gid,
          lat: coords.lat,
          lng: coords.lng,
          district: cl.district,
          volume: (existing?.volume || 0) + cl.complaint_count,
          max_risk: cl.risk_score,
          cluster_id: cl.id,
          title: cl.title,
        });
      }
    }
  }

  // Category & District comparison + Department performance score
  const catCounts = new Map<
    string,
    { name: string; service: string; total: number; repeat: number; closed: number }
  >();
  const distCounts = new Map<string, { name: string; total: number; repeat: number }>();
  for (const c of rangedComplaints) {
    const cc = catCounts.get(c.category) || {
      name: c.category,
      service: SERVICE_LABEL[c.category] || c.category,
      total: 0,
      repeat: 0,
      closed: 0,
    };
    cc.total += 1;
    if (c.is_repeat || c.repeat_after_closure) cc.repeat += 1;
    if (c.status === "closed" && c.reopened_count === 0) cc.closed += 1;
    catCounts.set(c.category, cc);

    const dc = distCounts.get(c.district) || { name: c.district, total: 0, repeat: 0 };
    dc.total += 1;
    if (c.is_repeat || c.repeat_after_closure) dc.repeat += 1;
    distCounts.set(c.district, dc);
  }

  const departmentPerformance = Array.from(catCounts.values()).map((c) => {
    const repeatPct = c.total > 0 ? (c.repeat / c.total) * 100 : 0;
    const resolutionPct = c.total > 0 ? (c.closed / c.total) * 100 : 0;
    const score = Math.max(
      0,
      Math.min(100, Math.round(resolutionPct * 0.6 + (100 - repeatPct) * 0.4))
    );
    return {
      ...c,
      repeat_pct: Number(repeatPct.toFixed(1)),
      resolution_pct: Number(resolutionPct.toFixed(1)),
      score,
    };
  });

  const overallPerfScore =
    departmentPerformance.length > 0
      ? Math.round(
          departmentPerformance.reduce((s, d) => s + d.score, 0) / departmentPerformance.length
        )
      : 0;

  return NextResponse.json(
    {
      kpis: {
        total_grievances: rangedComplaints.length,
        active_repeat_incidents: activeRepeatIncidents,
        high_risk_clusters: highRiskClusters,
        pending_interventions: pendingInterventions,
        verified_resolutions: verifiedResolutions,
        repeat_rate_30d: Number(repeatRate30.toFixed(1)),
        repeat_rate_prev_30d: Number(repeatRatePrev30.toFixed(1)),
        repeat_rate_delta: Number((repeatRate30 - repeatRatePrev30).toFixed(1)),
        active_clusters: clusters.length,
        emerging_issues_7d: alerts.length,
        action_closure_rate: Number(actionClosureRate.toFixed(1)),
        root_cause_acceptance_rate: Number(acceptanceRate.toFixed(1)),
        decided_hypotheses: decidedHyps.length,
        total_hypotheses: hypotheses.length,
        department_performance_score: overallPerfScore,
      },
      work_queue: {
        new_incidents_review: newIncidentsReview,
        hypotheses_pending: hypothesesPending,
        interventions_to_assign: interventionsToAssign,
        delayed_actions: delayedActions,
        resolutions_awaiting_verification: resolutionsAwaitingVerification,
      },
      intervention_stages: stageCounts,
      department_performance: departmentPerformance,
      trend_90d: Array.from(dailyMap.values()),
      intervention_markers: interventions.map((i) => ({
        id: i.id,
        date: (i.monitoring_start || i.created_at).slice(0, 10),
        label: i.action,
      })),
      emerging_alerts: alerts.slice(0, 6),
      top_clusters: [...clusters].sort((a, b) => b.risk_score - a.risk_score).slice(0, 8),
      map_cells: Array.from(cellMap.values()),
      category_bars: Array.from(catCounts.values()),
      district_bars: Array.from(distCounts.values()),
    },
    {
      headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60" },
    }
  );
}
