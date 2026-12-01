import { NextResponse } from "next/server";
import { getAuditLog } from "@/lib/gripStore";

export async function GET(): Promise<NextResponse> {
  return NextResponse.json({ audit_log: getAuditLog() });
}
