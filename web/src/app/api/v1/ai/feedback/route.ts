import { NextRequest, NextResponse } from "next/server";
import { appendAuditLog } from "@/lib/gripStore";
import { readFeedbackLog, writeFeedbackLog } from "@/lib/aiStorage";
import { AiFeedbackSchema } from "@/lib/schemas";
import { checkApiRateLimit, safeErrorResponse } from "@/lib/security";

export async function POST(req: NextRequest): Promise<NextResponse> {
  const limited = checkApiRateLimit(req, "ai-feedback", 40);
  if (limited) return limited;

  try {
    const parsed = AiFeedbackSchema.safeParse(await req.json());
    if (!parsed.success) {
      return safeErrorResponse("message_id and rating (up/down) required.", 400);
    }
    const body = parsed.data;

    let coarenaFeedbackStatus = "not_sent";
    const llmKey = process.env.LLM_API_KEY;
    const baseUrl = (process.env.LLM_BASE_URL || "https://coarena.ai/api/v1").replace(/\/$/, "");
    if (llmKey && body.response_id) {
      try {
        const resp = await fetch(`${baseUrl}/feedback`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${llmKey}`,
          },
          body: JSON.stringify({
            response_id: body.response_id,
            rating: body.rating === "up" ? 1 : -1,
          }),
          signal: AbortSignal.timeout(5000),
        });
        coarenaFeedbackStatus = resp.ok ? "sent" : `error_${resp.status}`;
      } catch {
        coarenaFeedbackStatus = "failed";
      }
    }

    const existing = readFeedbackLog();
    const entry = {
      id: existing.length + 1,
      ...body,
      coarena_feedback_status: coarenaFeedbackStatus,
      created_at: new Date().toISOString(),
    };
    existing.unshift(entry);
    writeFeedbackLog(existing);
    appendAuditLog("ai_feedback", "ai_messages", body.message_id, null, entry);

    return NextResponse.json({ feedback: entry });
  } catch {
    return safeErrorResponse("Invalid feedback request.", 400);
  }
}
