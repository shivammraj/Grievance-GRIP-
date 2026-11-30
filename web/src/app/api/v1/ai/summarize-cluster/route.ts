import { NextRequest, NextResponse } from "next/server";
import { callGemini } from "@/lib/gemini";
import { retrieveGripContext } from "@/lib/rag";

export async function POST(req: NextRequest) {
  const body = (await req.json()) as { cluster_id: string };
  if (!body.cluster_id) {
    return NextResponse.json({ error: "cluster_id is required." }, { status: 400 });
  }

  const rag = retrieveGripContext(`Summarize cluster ${body.cluster_id}`, {
    cluster_id: body.cluster_id,
  });
  const res = await callGemini(
    "Summarize this GRIP repeat complaint cluster clearly using ONLY the provided records. Label root causes as AI-generated hypotheses requiring officer verification.",
    JSON.stringify(rag.docs.slice(0, 4)),
    450
  );
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.statusCode || 502 });
  }
  return NextResponse.json({
    summary: res.text,
    model: res.model,
    related_cluster_ids: rag.relatedClusterIds,
    related_complaint_ids: rag.relatedComplaintIds,
  });
}
