import fs from "fs";
import path from "path";
import { NextRequest, NextResponse } from "next/server";
import { DATA_DIR } from "@/lib/gripStore";

const CONV_PATH = path.join(DATA_DIR, "ai_conversations.json");

export async function GET() {
  if (!fs.existsSync(CONV_PATH)) {
    return NextResponse.json({ conversations: [] });
  }
  const conversations = JSON.parse(fs.readFileSync(CONV_PATH, "utf-8"));
  return NextResponse.json({ conversations });
}

export async function DELETE(req: NextRequest) {
  const { searchParams } = new URL(req.url);
  const id = searchParams.get("id");
  if (!fs.existsSync(CONV_PATH)) {
    return NextResponse.json({ conversations: [] });
  }
  if (!id) {
    fs.writeFileSync(CONV_PATH, "[]", "utf-8");
    return NextResponse.json({ conversations: [] });
  }
  const existing = JSON.parse(fs.readFileSync(CONV_PATH, "utf-8")) as Array<{ id: string }>;
  const filtered = existing.filter((c) => c.id !== id);
  fs.writeFileSync(CONV_PATH, JSON.stringify(filtered, null, 2), "utf-8");
  return NextResponse.json({ conversations: filtered });
}
