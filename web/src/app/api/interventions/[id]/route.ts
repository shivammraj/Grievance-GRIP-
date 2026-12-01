import { NextRequest, NextResponse } from "next/server";
import {
  addWorkLog,
  appendAuditLog,
  getComplaints,
  getInterventions,
  InterventionRecord,
  saveInterventions,
} from "@/lib/gripStore";
import { UpdateInterventionSchema } from "@/lib/schemas";
import { checkApiRateLimit, safeErrorResponse } from "@/lib/security";

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const limited = checkApiRateLimit(req, "interventions-patch", 40);
  if (limited) return limited;

  try {
    const { id } = await context.params;
    const parsed = UpdateInterventionSchema.safeParse(await req.json());
    if (!parsed.success) {
      return safeErrorResponse("Invalid intervention update payload.", 400);
    }
    const body = parsed.data;

    const interventions = getInterventions();
    const idx = interventions.findIndex((i) => i.id === id);
    if (idx === -1) {
      return safeErrorResponse("Intervention not found", 404);
    }

    const before = { ...interventions[idx] };
    const updated: InterventionRecord = { ...interventions[idx] };

    if (body.work_note && body.work_note.trim()) {
      const log = addWorkLog(id, body.work_note.trim());
      appendAuditLog("add_work_log", "work_log", String(log.id), null, log);
    }

    if (body.reopen) {
      updated.status = "In Progress";
      updated.outcome = "Reopened — problem recurred after closure";
      const log = addWorkLog(id, "Reopened by officer because repeat complaints returned.");
      appendAuditLog("reopen_intervention", "interventions", id, before, { updated, log });
    } else if (body.status) {
      updated.status = body.status;
      if (body.status === "Monitoring" && !updated.monitoring_start) {
        updated.monitoring_start = new Date().toISOString();
      }
      if (body.status === "Closed") {
        const anchorStr = updated.monitoring_start || updated.created_at;
        const anchorMs = new Date(anchorStr).getTime();
        const clusterComplaints = getComplaints().filter(
          (c) => c.cluster_id === updated.cluster_id
        );
        const before28 = clusterComplaints.filter((c) => {
          const t = new Date(c.created_at).getTime();
          return t >= anchorMs - 28 * 86400_000 && t < anchorMs;
        }).length;
        const after28 = clusterComplaints.filter((c) => {
          const t = new Date(c.created_at).getTime();
          return t >= anchorMs && t <= anchorMs + 28 * 86400_000;
        }).length;

        const meaningfulDrop = before28 > 0 ? after28 <= before28 * 0.7 : after28 === 0;
        updated.outcome = meaningfulDrop
          ? `Effective (${before28} -> ${after28} complaints in 28d)`
          : `Not effective, reopen (${before28} -> ${after28} complaints in 28d)`;
      }
    }

    interventions[idx] = updated;
    saveInterventions(interventions);
    if (before.status !== updated.status && !body.reopen) {
      appendAuditLog("update_intervention_status", "interventions", id, before, updated);
    }

    return NextResponse.json({ intervention: updated });
  } catch {
    return safeErrorResponse("Invalid intervention update request.", 400);
  }
}
