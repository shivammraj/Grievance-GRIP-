import { NextRequest, NextResponse } from "next/server";
import {
  getClusters,
  getComplaints,
  getHypotheses,
  getJurisdiction,
  getSettings,
} from "@/lib/gripStore";

const GENERIC_REMARKS = new Set(["closed", "disposed", "निस्तारित", "resolved", "done", ""]);

export async function GET(
  _req: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const { id } = await context.params;
  const cluster = getClusters().find((c) => c.id === id);
  if (!cluster) {
    return NextResponse.json({ error: "Cluster not found" }, { status: 404 });
  }

  const complaints = getComplaints()
    .filter((c) => c.cluster_id === id)
    .sort((a, b) => b.created_at.localeCompare(a.created_at));

  const hypotheses = getHypotheses().filter((h) => h.cluster_id === id);
  const settings = getSettings();
  const jurisdiction = getJurisdiction() as {
    department?: string;
    districts?: Record<
      string,
      { zone_office: string; escalation_path: string[]; blocks: Record<string, string> }
    >;
  };

  // Resolution quality metrics ("closed != solved" check)
  const closedList = complaints.filter((c) => c.status === "closed");
  const genericCount = closedList.filter((c) =>
    GENERIC_REMARKS.has((c.closure_remark || "").trim().toLowerCase())
  ).length;
  const genericPct = closedList.length > 0 ? (genericCount / closedList.length) * 100 : 0;

  const racPct =
    complaints.length > 0
      ? (complaints.filter((c) => c.repeat_after_closure).length / complaints.length) * 100
      : 0;

  const closeDurations = closedList
    .filter((c) => c.closed_at)
    .map((c) => (new Date(c.closed_at!).getTime() - new Date(c.created_at).getTime()) / 86400_000)
    .sort((a, b) => a - b);
  const medianCloseDays =
    closeDurations.length > 0 ? closeDurations[Math.floor(closeDurations.length / 2)] : 0;

  const distJurisdiction = jurisdiction.districts?.[cluster.district] || null;
  const firstBlock = complaints[0]?.block || "";
  const fieldUnit =
    distJurisdiction?.blocks?.[firstBlock] || `Field Operations Unit — ${cluster.district}`;

  return NextResponse.json({
    cluster,
    complaints,
    hypotheses,
    grouping_rationale: {
      category: cluster.category,
      grid_cell_ids: cluster.grid_cell_ids,
      matching_radius_km: settings.matching_radius_km,
      repeat_window_days: settings.repeat_window_days,
      similarity_threshold: settings.similarity_threshold,
    },
    resolution_quality: {
      reopen_rate_pct: Number((cluster.reopen_rate * 100).toFixed(1)),
      repeat_after_closure_pct: Number(racPct.toFixed(1)),
      generic_closure_pct: Number(genericPct.toFixed(1)),
      median_close_days: Number(medianCloseDays.toFixed(1)),
      closed_not_solved_flag: cluster.reopen_rate >= 0.25 || racPct >= 20 || genericPct >= 50,
    },
    responsible_chain: {
      department: "Urban Administration",
      district: cluster.district,
      zone_office: distJurisdiction?.zone_office || `${cluster.district} Municipal Corporation`,
      field_unit: fieldUnit,
      escalation_path: distJurisdiction?.escalation_path || [],
    },
  });
}
