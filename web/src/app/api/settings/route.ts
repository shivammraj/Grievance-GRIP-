import { NextRequest, NextResponse } from "next/server";
import { appendAuditLog, getSettings, saveSettings, SettingsMap } from "@/lib/gripStore";
import { SettingsUpdateSchema } from "@/lib/schemas";
import { checkApiRateLimit, safeErrorResponse } from "@/lib/security";

export async function GET(): Promise<NextResponse> {
  return NextResponse.json({ settings: getSettings() });
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const limited = checkApiRateLimit(req, "settings", 30);
  if (limited) return limited;

  try {
    const parsed = SettingsUpdateSchema.safeParse(await req.json());
    if (!parsed.success) {
      return safeErrorResponse("Invalid settings parameters.", 400);
    }

    const body = parsed.data;
    const prev = getSettings();
    const next: SettingsMap = {
      similarity_threshold: body.similarity_threshold ?? prev.similarity_threshold,
      duplicate_threshold: body.duplicate_threshold ?? prev.duplicate_threshold,
      repeat_window_days: body.repeat_window_days ?? prev.repeat_window_days,
      matching_radius_km: body.matching_radius_km ?? prev.matching_radius_km,
      shadow_mode_enabled:
        typeof body.shadow_mode_enabled === "boolean"
          ? body.shadow_mode_enabled
          : (prev.shadow_mode_enabled ?? true),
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
          signal: AbortSignal.timeout(10_000),
        });
        workerStatus = resp.ok ? "reclustered" : "worker_error";
      } catch {
        workerStatus = "worker_offline_settings_saved";
      }
    }

    return NextResponse.json({ settings: next, worker_status: workerStatus });
  } catch {
    return safeErrorResponse("Invalid settings payload.", 400);
  }
}
