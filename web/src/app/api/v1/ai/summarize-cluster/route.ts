import { NextRequest, NextResponse } from "next/server";
import { callGemini } from "@/lib/gemini";
import { buildTemplateClusterSummary } from "@/lib/aiTemplates";
import { retrieveGripContext } from "@/lib/rag";
import { AiClusterRequestSchema } from "@/lib/schemas";
import { checkApiRateLimit, safeErrorResponse } from "@/lib/security";

export async function POST(req: NextRequest): Promise<NextResponse> {
  const limited = checkApiRateLimit(req, "ai-summarize", 40);
  if (limited) return limited;

  try {
    const parsed = AiClusterRequestSchema.safeParse(await req.json());
    if (!parsed.success) {
      return safeErrorResponse("cluster_id is required.", 400);
    }

    const rag = retrieveGripContext(`Summarize cluster ${parsed.data.cluster_id}`, {
      cluster_id: parsed.data.cluster_id,
    });
    const res = await callGemini(
      "Summarize this GRIP repeat complaint cluster clearly using ONLY the provided records. Label root causes as AI-generated hypotheses requiring officer verification.",
      JSON.stringify(rag.docs.slice(0, 4)),
      450
    );
    if (!res.ok || !res.text) {
      return NextResponse.json({
        summary: buildTemplateClusterSummary(parsed.data.cluster_id, rag.docs),
        model: "deterministic-template-mode",
        template_mode: true,
        related_cluster_ids: rag.relatedClusterIds,
        related_complaint_ids: rag.relatedComplaintIds,
      });
    }
    return NextResponse.json({
      summary: res.text,
      model: res.model,
      template_mode: false,
      related_cluster_ids: rag.relatedClusterIds,
      related_complaint_ids: rag.relatedComplaintIds,
    });
  } catch {
    return safeErrorResponse("Invalid summarize request.", 400);
  }
}
