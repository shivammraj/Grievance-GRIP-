import { NextRequest, NextResponse } from "next/server";
import { callGemini } from "@/lib/gemini";

export async function POST(req: NextRequest) {
  const body = (await req.json()) as { text: string };
  const text = (body.text || "").trim();
  if (!text) {
    return NextResponse.json({ error: "Complaint text is required." }, { status: 400 });
  }

  const systemPrompt =
    "Analyze this redacted civic grievance for Urban Administration (Garbage, Water, Drainage, Streetlight). Return concise JSON with keys: language (hi/hinglish/en), category, service, location_reference, summary. Never invent PII.";

  const res = await callGemini(systemPrompt, text, 300);
  if (!res.ok) {
    return NextResponse.json({ error: res.error }, { status: res.statusCode || 502 });
  }
  return NextResponse.json({ analysis: res.text, model: res.model });
}
