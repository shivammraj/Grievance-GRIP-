import { NextRequest, NextResponse } from "next/server";
import { readConversations, writeConversations } from "@/lib/aiStorage";
import { checkApiRateLimit } from "@/lib/security";

export async function GET(): Promise<NextResponse> {
  return NextResponse.json({ conversations: readConversations() });
}

export async function DELETE(req: NextRequest): Promise<NextResponse> {
  const limited = checkApiRateLimit(req, "ai-conv-del", 30);
  if (limited) return limited;

  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  const existing = readConversations();
  if (!id) {
    writeConversations([]);
    return NextResponse.json({ conversations: [] });
  }
  const filtered = existing.filter((c) => c.id !== id);
  writeConversations(filtered);
  return NextResponse.json({ conversations: filtered });
}
