import fs from "fs";
import path from "path";
import { NextRequest, NextResponse } from "next/server";
import { appendAuditLog, DATA_DIR } from "@/lib/gripStore";

const FEEDBACK_PATH = path.join(DATA_DIR, "ai_feedback.json");

export async function POST(req: NextRequest) {
  const body = (await req.json()) as {
    message_id: string;
    conversation_id?: string;
    response_id?: string;
    rating: "up" | "down";
    note?: string;
  };
  if (!body.message_id || !["up", "down"].includes(body.rating)) {
    return NextResponse.json({ error: "message_id and rating (up/down) required." }, { status: 400 });
  }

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

  const existing = fs.existsSync(FEEDBACK_PATH)
    ? (JSON.parse(fs.readFileSync(FEEDBACK_PATH, "utf-8")) as unknown[])
    : [];
  const entry = {
    id: existing.length + 1,
    ...body,
    coarena_feedback_status: coarenaFeedbackStatus,
    created_at: new Date().toISOString(),
  };
  existing.unshift(entry);
  fs.writeFileSync(FEEDBACK_PATH, JSON.stringify(existing, null, 2), "utf-8");

  appendAuditLog("ai_feedback", "ai_messages", body.message_id, null, entry);
  return NextResponse.json({ feedback: entry });
}
