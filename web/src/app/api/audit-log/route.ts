import { NextResponse } from "next/server";
import { getAuditLog } from "@/lib/gripStore";

export async function GET() {
  return NextResponse.json({ audit_log: getAuditLog() });
}
