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
import { CreateInterventionSchema } from "@/lib/schemas";
import { checkApiRateLimit, safeErrorResponse } from "@/lib/security";

export async function GET(): Promise<NextResponse> {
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

export async function POST(req: NextRequest): Promise<NextResponse> {
  const limited = checkApiRateLimit(req, "interventions-create", 30);
  if (limited) return limited;

  try {
    const parsed = CreateInterventionSchema.safeParse(await req.json());
    if (!parsed.success) {
      return safeErrorResponse("cluster_id and action are required.", 400);
    }

    const body = parsed.data;
    const clusterHyps = getHypotheses().filter((h) => h.cluster_id === body.cluster_id);
    const hasAccepted = clusterHyps.some(
      (h) => h.officer_decision === "accepted" || h.officer_decision === "edited"
    );
    if (!hasAccepted) {
      return safeErrorResponse(
        "At least one hypothesis must be accepted before creating an intervention.",
        400
      );
    }

    const interventions = getInterventions();
    const newItem: InterventionRecord = {
      id: `INT-${String(interventions.length + 1).padStart(3, "0")}`,
      cluster_id: body.cluster_id,
      hypothesis_id:
        body.hypothesis_id ||
        clusterHyps.find((h) => h.officer_decision !== "rejected")?.id ||
        null,
      action: body.action,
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
  } catch {
    return safeErrorResponse("Invalid intervention payload.", 400);
  }
}
