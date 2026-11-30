import { NextRequest, NextResponse } from "next/server";
import { callGemini } from "@/lib/gemini";
import { retrieveGripContext } from "@/lib/rag";

export async function POST(req: NextRequest) {
  const body = (await req.json()) as { cluster_id: string };
  if (!body.cluster_id) {
    return NextResponse.json({ error: "cluster_id is required." }, { status: 400 });
  }

  const rag = retrieveGripContext(`Recommend corrective interventions for ${body.cluster_id}`, {
    cluster_id: body.cluster_id,
  });
  const res = await callGemini(
    "Suggest 3 practical, non-punitive field verification and corrective action recommendations for Urban Administration based ONLY on the provided cluster evidence. State clearly that officer approval is required.",
    JSON.stringify(rag.docs.slice(0, 4)),
    400
  );
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.statusCode || 502 });
  }
  return NextResponse.json({
    recommendations: res.text,
    model: res.model,
    suggestion_only: true,
  });
}
