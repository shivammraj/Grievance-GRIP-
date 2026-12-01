import { NextRequest, NextResponse } from "next/server";
import { FIXED_SIMULATION_BASE_DATE } from "@/lib/constants";
import {
  appendAuditLog,
  appendSimulatedComplaints,
  ComplaintRow,
  getClusters,
  getInterventions,
} from "@/lib/gripStore";
import { checkApiRateLimit } from "@/lib/security";

export async function POST(req: NextRequest): Promise<NextResponse> {
  const limited = checkApiRateLimit(req, "simulate", 20);
  if (limited) return limited;

  const interventions = getInterventions();
  const clusters = new Map(getClusters().map((c) => [c.id, c]));
  const simulated: ComplaintRow[] = [];
  const baseTime = new Date(FIXED_SIMULATION_BASE_DATE).getTime();

  // Add synthetic post-intervention complaints: strong drop (only 1-2) for Monitoring,
  // higher volume (5) for non-effective/In Progress to demonstrate live before/after delta.
  let idx = 1;
  for (const inv of interventions.slice(0, 4)) {
    const cl = clusters.get(inv.cluster_id);
    if (!cl) continue;
    const count = inv.status === "Monitoring" ? 1 : 5;
    for (let k = 0; k < count; k++) {
      const dt = new Date(baseTime + (k + 1) * 86400_000).toISOString();
      simulated.push({
        id: `CMP-SIM-${Date.now()}-${idx++}`,
        text_redacted: `[SIMULATED 2W POST-INTERVENTION] Follow-up ${cl.category.toLowerCase()} report in ${cl.district}.`,
        language: "en",
        category: cl.category,
        subcategory: "missed collection",
        department: "Urban Administration",
        district: cl.district,
        block: `${cl.district} Urban`,
        area_name: cl.district,
        grid_cell_id: cl.grid_cell_ids[0] || "CELL_23.22_77.43",
        created_at: dt,
        closed_at: null,
        status: "open",
        closure_remark: "",
        reopened_count: 0,
        citizen_hash: "sim0000000000001",
        is_duplicate: false,
        duplicate_group_id: null,
        is_repeat: true,
        repeat_after_closure: false,
        prior_complaint_id: null,
        cluster_id: cl.id,
      });
    }
  }

  if (simulated.length > 0) {
    appendSimulatedComplaints(simulated);
    appendAuditLog("simulate_two_weeks_later", "complaints", "simulation", null, {
      added_count: simulated.length,
    });
  }

  return NextResponse.json({ added_count: simulated.length });
}
