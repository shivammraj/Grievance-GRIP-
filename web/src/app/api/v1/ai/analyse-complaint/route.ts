import { NextRequest, NextResponse } from "next/server";
import { callGemini } from "@/lib/gemini";
import { buildTemplateComplaintAnalysis } from "@/lib/aiTemplates";
import { AiComplaintRequestSchema } from "@/lib/schemas";
import { checkApiRateLimit, safeErrorResponse } from "@/lib/security";

export async function POST(req: NextRequest): Promise<NextResponse> {
  const limited = checkApiRateLimit(req, "ai-analyse", 40);
  if (limited) return limited;

  try {
    const parsed = AiComplaintRequestSchema.safeParse(await req.json());
    if (!parsed.success) {
      return safeErrorResponse("Complaint text is required.", 400);
    }

    const systemPrompt =
      "Analyze this redacted civic grievance for Urban Administration (Garbage, Water, Drainage, Streetlight). Return concise JSON with keys: language (hi/hinglish/en), category, service, location_reference, summary. Never invent PII.";

    const res = await callGemini(systemPrompt, parsed.data.text, 300);
    if (!res.ok || !res.text) {
      return NextResponse.json({
        analysis: buildTemplateComplaintAnalysis(parsed.data.text),
        model: "deterministic-template-mode",
        template_mode: true,
      });
    }
    return NextResponse.json({
      analysis: res.text,
      model: res.model,
      template_mode: false,
    });
  } catch {
    return safeErrorResponse("Invalid complaint analysis request.", 400);
  }
}
