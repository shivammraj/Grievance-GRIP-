import { NextRequest, NextResponse } from "next/server";
import { callGemini } from "@/lib/gemini";
import { buildTemplateInterventionRecommendation } from "@/lib/aiTemplates";
import { retrieveGripContext } from "@/lib/rag";
import { AiClusterRequestSchema } from "@/lib/schemas";
import { checkApiRateLimit, safeErrorResponse } from "@/lib/security";

export async function POST(req: NextRequest): Promise<NextResponse> {
  const limited = checkApiRateLimit(req, "ai-recommend", 40);
  if (limited) return limited;

  try {
    const parsed = AiClusterRequestSchema.safeParse(await req.json());
    if (!parsed.success) {
      return safeErrorResponse("cluster_id is required.", 400);
    }

    const rag = retrieveGripContext(
      `Recommend corrective interventions for ${parsed.data.cluster_id}`,
      { cluster_id: parsed.data.cluster_id }
    );
    const res = await callGemini(
      "Suggest 3 practical, non-punitive field verification and corrective action recommendations for Urban Administration based ONLY on the provided cluster evidence. State clearly that officer approval is required.",
      JSON.stringify(rag.docs.slice(0, 4)),
      400
    );
    if (!res.ok || !res.text) {
      return NextResponse.json({
        recommendations: buildTemplateInterventionRecommendation(parsed.data.cluster_id, rag.docs),
        model: "deterministic-template-mode",
        template_mode: true,
        suggestion_only: true,
      });
    }
    return NextResponse.json({
      recommendations: res.text,
      model: res.model,
      template_mode: false,
      suggestion_only: true,
    });
  } catch {
    return safeErrorResponse("Invalid recommendation request.", 400);
  }
}
