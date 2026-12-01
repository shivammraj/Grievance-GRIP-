import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import {
  appendAuditLog,
  appendSimulatedComplaints,
  ComplaintRow,
  getClusters,
  getComplaints,
} from "@/lib/gripStore";
import { UploadPayloadSchema } from "@/lib/schemas";
import { checkApiRateLimit, safeErrorResponse, sanitizeFormulaPrefix } from "@/lib/security";

const PHONE_RE = /(?:\+91[\s-]?)?\b[6-9]\d{4}[\s-]?\d{5}\b/g;
const AADHAAR_RE = /\b\d{4}[\s-]?\d{4}[\s-]?\d{4}\b/g;
const EMAIL_RE = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/g;
const HONORIFIC_RE =
  /(?:श्रीमती|श्री|सुश्री|शिकायतकर्ता|Smt\.?|Shri\.?|Mr\.?|Mrs\.?|Ms\.?|Caller)\s+[A-Za-z\u0900-\u097F]+(?:\s+[A-Za-z\u0900-\u097F]+)?/gu;

function redact(text: string): { clean: string; redactedCount: number } {
  let count = 0;
  const out = text
    .replace(EMAIL_RE, () => {
      count++;
      return "[EMAIL]";
    })
    .replace(AADHAAR_RE, () => {
      count++;
      return "[ID]";
    })
    .replace(PHONE_RE, () => {
      count++;
      return "[PHONE]";
    })
    .replace(HONORIFIC_RE, () => {
      count++;
      return "[NAME]";
    });
  return { clean: out.replace(/\s+/g, " ").trim(), redactedCount: count };
}

function detectLang(text: string): string {
  const dev = (text.match(/[\u0900-\u097F]/g) || []).length;
  if (dev > 3) return "hi";
  const lower = text.toLowerCase();
  if (/(kachra|paani|pani|gadi|gaadi|naali|nahi|hai|mein|raha)/.test(lower)) {
    return "hinglish";
  }
  return "en";
}

function classifyText(
  text: string,
  providedCategory?: string
): {
  category: string;
  subcategory: string;
  service: string;
  locationRef: string;
} {
  const t = text.toLowerCase();
  let category = providedCategory || "Garbage";
  if (/water|paani|pani|tap|pipeline|leak|nal|पानी/.test(t)) category = "Water";
  else if (/drain|naali|sewer|overflow|flood|नाली|नाला/.test(t)) category = "Drainage";
  else if (/light|lamp|pole|dark|flicker|लाइट|स्ट्रीट/.test(t)) category = "Streetlight";
  else if (/garbage|kachra|bin|waste|safai|कचरा|गाड़ी/.test(t)) category = "Garbage";

  const serviceMap: Record<string, string> = {
    Garbage: "Sanitation",
    Water: "Water Supply",
    Drainage: "Drainage",
    Streetlight: "Street Lighting",
  };
  const subMap: Record<string, string> = {
    Garbage: /bin|overflow/.test(t) ? "overflowing bin" : "missed collection",
    Water: /leak/.test(t)
      ? "leakage"
      : /dirty|ganda|contam/.test(t)
        ? "contamination"
        : "no supply",
    Drainage: /overflow/.test(t) ? "overflow" : "blocked",
    Streetlight: /flicker/.test(t) ? "flickering" : "not working",
  };
  const locMatch = t.match(/(?:roadside|road ke paas|ward\s*\d+|colony|market|gali|chauraha)/i);

  return {
    category,
    subcategory: subMap[category] || "general",
    service: serviceMap[category] || "Urban Administration",
    locationRef: locMatch ? locMatch[0] : "Ward / Grid Cell",
  };
}

export interface IncomingCsvRow {
  complaint_id: string;
  description: string;
  category?: string;
  department?: string;
  ward?: string;
  district?: string;
  latitude?: string;
  longitude?: string;
  submitted_at?: string;
  status?: string;
  closed_at?: string;
  reopened_count?: string;
  citizen_reference?: string;
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const limited = checkApiRateLimit(req, "csv-upload", 20);
  if (limited) return limited;

  try {
    const parsed = UploadPayloadSchema.safeParse(await req.json());
    if (!parsed.success) {
      return safeErrorResponse("Invalid CSV rows payload (1 to 5000 rows required).", 400);
    }
    const { rows, filename } = parsed.data;

    const existing = getComplaints();
    const existingIds = new Set(existing.map((c) => c.id));
    const clusters = getClusters();

    const accepted: ComplaintRow[] = [];
    const rejected: Array<{ row: number; complaint_id: string; reason: string }> = [];
    const aiUnderstanding: Array<{
      complaint_id: string;
      language: string;
      category: string;
      service: string;
      location_ref: string;
      is_duplicate: boolean;
      matched_cluster: string | null;
    }> = [];

    let duplicateCount = 0;
    let missingLocationCount = 0;
    let totalRedactions = 0;

    rows.forEach((r, idx) => {
      const cid = (r.complaint_id || "").trim();
      const desc = (r.description || "").trim();
      if (!cid || !desc) {
        rejected.push({
          row: idx + 1,
          complaint_id: cid,
          reason: "Missing complaint_id or description",
        });
        return;
      }

      const lat = Number(r.latitude);
      const lng = Number(r.longitude);
      const hasCoords =
        !Number.isNaN(lat) && !Number.isNaN(lng) && r.latitude !== "" && r.longitude !== "";
      if (!hasCoords) missingLocationCount++;

      const gridCell = hasCoords ? `CELL_${lat.toFixed(2)}_${lng.toFixed(2)}` : "CELL_23.26_77.41";

      const { clean, redactedCount } = redact(desc);
      totalRedactions += redactedCount;

      const lang = detectLang(clean);
      const aiClass = classifyText(clean, r.category);
      const district = (r.district || "Bhopal").trim();
      const ward = (r.ward || "").trim();
      const areaName = ward ? `Ward ${ward}` : district;

      const isDuplicate = existingIds.has(cid);
      if (isDuplicate) duplicateCount++;

      // Match existing cluster by district + category
      const matchedCluster = clusters.find(
        (cl) =>
          cl.district.toLowerCase() === district.toLowerCase() && cl.category === aiClass.category
      );

      const salt = process.env.CITIZEN_HASH_SALT || "grip-demo-salt-change-me";
      const citizenHash = crypto
        .createHash("sha256")
        .update(`${salt}:${r.citizen_reference || cid}`)
        .digest("hex")
        .slice(0, 16);

      const newRow: ComplaintRow = {
        id: isDuplicate ? `${cid}-DUP-${Date.now()}` : cid,
        text_redacted: sanitizeFormulaPrefix(`[IMPORTED] ${clean}`),
        language: lang,
        category: aiClass.category,
        subcategory: aiClass.subcategory,
        department: r.department || "Urban Administration",
        district,
        block: `${district} Urban`,
        area_name: areaName,
        grid_cell_id: gridCell,
        created_at: r.submitted_at
          ? new Date(r.submitted_at).toISOString()
          : new Date().toISOString(),
        closed_at: r.closed_at ? new Date(r.closed_at).toISOString() : null,
        status: (r.status || "open").toLowerCase(),
        closure_remark: "",
        reopened_count: Number(r.reopened_count || 0) || 0,
        citizen_hash: citizenHash,
        is_duplicate: isDuplicate,
        duplicate_group_id: isDuplicate ? `DUP-IMP-${cid}` : null,
        is_repeat: Boolean(matchedCluster),
        repeat_after_closure: false,
        prior_complaint_id: null,
        cluster_id: matchedCluster ? matchedCluster.id : null,
      };

      accepted.push(newRow);
      aiUnderstanding.push({
        complaint_id: newRow.id,
        language: lang,
        category: aiClass.category,
        service: aiClass.service,
        location_ref: aiClass.locationRef,
        is_duplicate: isDuplicate,
        matched_cluster: matchedCluster ? matchedCluster.id : null,
      });
    });

    if (accepted.length > 0) {
      appendSimulatedComplaints(accepted);
    }

    const summary = {
      filename: filename || "uploaded.csv",
      total_records: rows.length,
      imported_count: accepted.length,
      rejected_count: rejected.length,
      duplicate_count: duplicateCount,
      missing_location_count: missingLocationCount,
      pii_redactions: totalRedactions,
      new_or_matched_clusters: new Set(
        aiUnderstanding.map((a) => a.matched_cluster).filter(Boolean)
      ).size,
    };

    appendAuditLog("csv_import", "complaints", summary.filename, null, summary);

    return NextResponse.json({
      summary,
      rejected,
      ai_understanding: aiUnderstanding,
    });
  } catch {
    return safeErrorResponse("Failed to process CSV import.", 500);
  }
}
