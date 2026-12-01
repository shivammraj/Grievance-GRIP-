import { NextRequest, NextResponse } from "next/server";
import { appendAuditLog, getHypotheses, saveHypotheses } from "@/lib/gripStore";
import { HypothesisDecisionSchema } from "@/lib/schemas";
import { checkApiRateLimit, safeErrorResponse } from "@/lib/security";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
): Promise<NextResponse> {
  const limited = checkApiRateLimit(req, "hypothesis-decision", 40);
  if (limited) return limited;

  try {
    const { id } = await context.params;
    const parsed = HypothesisDecisionSchema.safeParse(await req.json());
    if (!parsed.success) {
      return safeErrorResponse("Invalid decision payload.", 400);
    }
    const body = parsed.data;

    const hypotheses = getHypotheses();
    const idx = hypotheses.findIndex((h) => h.id === id);
    if (idx === -1) {
      return safeErrorResponse("Hypothesis not found", 404);
    }

    const before = { ...hypotheses[idx] };
    hypotheses[idx] = {
      ...hypotheses[idx],
      label: body.edited_label?.trim() ? body.edited_label.trim() : hypotheses[idx].label,
      officer_decision: body.decision,
      officer_note: body.note ?? hypotheses[idx].officer_note,
      decided_at: new Date().toISOString(),
    };

    saveHypotheses(hypotheses);
    appendAuditLog("hypothesis_decision", "hypotheses", id, before, hypotheses[idx]);

    return NextResponse.json({ hypothesis: hypotheses[idx] });
  } catch {
    return safeErrorResponse("Invalid hypothesis decision request.", 400);
  }
}
