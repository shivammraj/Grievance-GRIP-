import { NextRequest, NextResponse } from "next/server";
import { appendAuditLog, getHypotheses, saveHypotheses } from "@/lib/gripStore";

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const body = (await req.json()) as {
    decision: "accepted" | "edited" | "rejected";
    note?: string;
    edited_label?: string;
  };

  if (!["accepted", "edited", "rejected"].includes(body.decision)) {
    return NextResponse.json({ error: "Invalid decision" }, { status: 400 });
  }

  const hypotheses = getHypotheses();
  const idx = hypotheses.findIndex((h) => h.id === id);
  if (idx === -1) {
    return NextResponse.json({ error: "Hypothesis not found" }, { status: 404 });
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
}
