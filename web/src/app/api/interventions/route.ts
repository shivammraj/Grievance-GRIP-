import { NextRequest, NextResponse } from "next/server";
import {
  appendAuditLog,
  getClusters,
  getHypotheses,
  getInterventions,
  getWorkLogs,
  InterventionRecord,
  saveInterventions,
} from "@/lib/gripStore";

export async function GET() {
  const interventions = getInterventions();
  const clusters = new Map(getClusters().map((c) => [c.id, c]));
  const hypotheses = new Map(getHypotheses().map((h) => [h.id, h]));
  const workLogs = getWorkLogs();

  const enriched = interventions.map((i) => ({
    ...i,
    cluster: clusters.get(i.cluster_id) || null,
    hypothesis: i.hypothesis_id ? hypotheses.get(i.hypothesis_id) || null : null,
    work_logs: workLogs.filter((w) => w.intervention_id === i.id),
  }));

  return NextResponse.json({ interventions: enriched });
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as {
    cluster_id: string;
    hypothesis_id?: string | null;
    action: string;
    owner_unit: string;
    priority?: string;
    due_date?: string | null;
  };

  if (!body.cluster_id || !body.action?.trim()) {
    return NextResponse.json(
      { error: "cluster_id and action are required" },
      { status: 400 }
    );
  }

  // Enforce rule: at least one accepted/edited hypothesis for this cluster
  const clusterHyps = getHypotheses().filter((h) => h.cluster_id === body.cluster_id);
  const hasAccepted = clusterHyps.some(
    (h) => h.officer_decision === "accepted" || h.officer_decision === "edited"
  );
  if (!hasAccepted) {
    return NextResponse.json(
      { error: "At least one hypothesis must be accepted before creating an intervention." },
      { status: 400 }
    );
  }

  const interventions = getInterventions();
  const newItem: InterventionRecord = {
    id: `INT-${String(interventions.length + 1).padStart(3, "0")}`,
    cluster_id: body.cluster_id,
    hypothesis_id: body.hypothesis_id || clusterHyps.find((h) => h.officer_decision !== "rejected")?.id || null,
    action: body.action.trim(),
    owner_unit: body.owner_unit || "Field Operations Unit",
    priority: body.priority || "high",
    due_date: body.due_date || new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10),
    status: "Proposed",
    created_at: new Date().toISOString(),
    monitoring_start: null,
    outcome: null,
  };

  interventions.unshift(newItem);
  saveInterventions(interventions);
  appendAuditLog("create_intervention", "interventions", newItem.id, null, newItem);

  return NextResponse.json({ intervention: newItem }, { status: 201 });
}
