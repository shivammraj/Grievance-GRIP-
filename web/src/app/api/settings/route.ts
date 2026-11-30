import { NextRequest, NextResponse } from "next/server";
import { appendAuditLog, getSettings, saveSettings, SettingsMap } from "@/lib/gripStore";

export async function GET() {
  return NextResponse.json({ settings: getSettings() });
}

export async function POST(req: NextRequest) {
  const body = (await req.json()) as Partial<SettingsMap> & { rerun?: boolean };
  const prev = getSettings();
  const next: SettingsMap = {
    similarity_threshold: Number(body.similarity_threshold ?? prev.similarity_threshold),
    duplicate_threshold: Number(body.duplicate_threshold ?? prev.duplicate_threshold),
    repeat_window_days: Number(body.repeat_window_days ?? prev.repeat_window_days),
    matching_radius_km: Number(body.matching_radius_km ?? prev.matching_radius_km),
    shadow_mode_enabled:
      typeof body.shadow_mode_enabled === "boolean"
        ? body.shadow_mode_enabled
        : prev.shadow_mode_enabled ?? true,
  };
  saveSettings(next);
  appendAuditLog(
    typeof body.shadow_mode_enabled === "boolean" ? "toggle_shadow_mode" : "update_settings",
    "settings",
    "global",
    prev,
    next
  );

  let workerStatus = "saved_locally";
  if (body.rerun) {
    const workerUrl = process.env.WORKER_URL || "http://localhost:8000";
    try {
      const resp = await fetch(`${workerUrl}/recluster`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(next),
      });
      workerStatus = resp.ok ? "reclustered" : "worker_error";
    } catch {
      workerStatus = "worker_offline_settings_saved";
    }
  }

  return NextResponse.json({ settings: next, worker_status: workerStatus });
}
