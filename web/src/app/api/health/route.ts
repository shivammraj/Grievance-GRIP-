import { NextResponse } from "next/server";
import { getClusters, getComplaints } from "@/lib/gripStore";
import { isAiConfigured } from "@/lib/gemini";

/**
 * Health check endpoint for uptime probes, Cloud Run, and Vercel checks.
 */
export async function GET(): Promise<NextResponse> {
  const clusters = getClusters();
  const complaints = getComplaints();
  return NextResponse.json({
    status: "ok",
    service: "grip-web",
    ai_configured: isAiConfigured(),
    maps_configured: Boolean(
      process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY &&
      !process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY.includes("your-google-maps")
    ),
    clusters_loaded: clusters.length,
    complaints_loaded: complaints.length,
    timestamp: new Date().toISOString(),
  });
}
