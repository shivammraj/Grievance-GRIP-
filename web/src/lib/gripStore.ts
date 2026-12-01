import fs from "fs";
import os from "os";
import path from "path";
import { DEFAULT_THRESHOLDS, OFFICER_ROLE } from "@/lib/constants";
import { logWarn } from "@/lib/logger";

export const DATA_DIR = path.resolve(process.cwd(), "..", "data");
const TMP_DATA_DIR = path.join(os.tmpdir(), "grip-data");

export interface ComplaintRow {
  id: string;
  text_redacted: string;
  language: string;
  category: string;
  subcategory: string;
  department: string;
  district: string;
  block: string;
  area_name: string;
  grid_cell_id: string;
  created_at: string;
  closed_at: string | null;
  status: string;
  closure_remark: string;
  reopened_count: number;
  citizen_hash: string;
  is_duplicate: boolean;
  duplicate_group_id: string | null;
  is_repeat: boolean;
  repeat_after_closure: boolean;
  prior_complaint_id: string | null;
  cluster_id: string | null;
}

export interface ClusterRecord {
  id: string;
  title: string;
  category: string;
  department: string;
  district: string;
  grid_cell_ids: string[];
  complaint_count: number;
  unique_count: number;
  reopened_count: number;
  repeat_after_closure_count: number;
  reopen_rate: number;
  first_seen: string;
  last_seen: string;
  risk_score: number;
  risk_breakdown: {
    volume: number;
    reopen_rate: number;
    repeat_after_closure: number;
    recency: number;
    duration: number;
    duration_days: number;
  };
  status: string;
}

export interface HypothesisRecord {
  id: string;
  cluster_id: string;
  label: string;
  evidence_tags: string[];
  supporting_count: number;
  total_count: number;
  cited_complaint_ids: string[];
  summary_en: string;
  summary_hi: string;
  verify_checklist: string[];
  officer_decision: "pending" | "accepted" | "edited" | "rejected";
  officer_note: string | null;
  decided_at: string | null;
}

export interface InterventionRecord {
  id: string;
  cluster_id: string;
  hypothesis_id: string | null;
  action: string;
  owner_unit: string;
  priority: string;
  due_date: string | null;
  status: "Proposed" | "Approved" | "In Progress" | "Monitoring" | "Closed";
  created_at: string;
  monitoring_start: string | null;
  outcome: string | null;
}

export interface WorkLogRecord {
  id: number;
  intervention_id: string;
  note: string;
  created_at: string;
}

export interface AuditLogRecord {
  id: number;
  actor_role: string;
  action: string;
  entity: string;
  entity_id: string;
  before: unknown;
  after: unknown;
  created_at: string;
}

export interface SettingsMap {
  similarity_threshold: number;
  duplicate_threshold: number;
  repeat_window_days: number;
  matching_radius_km: number;
  shadow_mode_enabled?: boolean;
}

function resolveReadablePath(filename: string): string {
  const tmpPath = path.join(TMP_DATA_DIR, filename);
  if (fs.existsSync(tmpPath)) return tmpPath;
  return path.join(DATA_DIR, filename);
}

function readJsonFile<T>(filename: string, fallback: T): T {
  const fpath = resolveReadablePath(filename);
  if (!fs.existsSync(fpath)) return fallback;
  return JSON.parse(fs.readFileSync(fpath, "utf-8")) as T;
}

function writeJsonFile(filename: string, data: unknown): void {
  const serialized = JSON.stringify(data, null, 2);
  const fpath = path.join(DATA_DIR, filename);
  try {
    fs.writeFileSync(fpath, serialized, "utf-8");
    const tmpPath = path.join(TMP_DATA_DIR, filename);
    if (fs.existsSync(tmpPath)) {
      fs.writeFileSync(tmpPath, serialized, "utf-8");
    }
  } catch (err) {
    // Fall back to OS temp directory in read-only serverless containers (Vercel/Cloud Run)
    logWarn("readonly_fs_fallback", {
      filename,
      reason: err instanceof Error ? err.message : "write_failed",
    });
    fs.mkdirSync(TMP_DATA_DIR, { recursive: true });
    fs.writeFileSync(path.join(TMP_DATA_DIR, filename), serialized, "utf-8");
  }
}

function parseCsvLine(line: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      out.push(cur);
      cur = "";
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

let cachedComplaints: ComplaintRow[] | null = null;
let cachedMtime = 0;

export function getComplaints(): ComplaintRow[] {
  const fpath = resolveReadablePath("complaints_clustered.csv");
  if (!fs.existsSync(fpath)) return [];
  const stat = fs.statSync(fpath);
  if (cachedComplaints && stat.mtimeMs === cachedMtime) {
    return cachedComplaints;
  }
  const raw = fs.readFileSync(fpath, "utf-8");
  const lines = raw.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const headers = parseCsvLine(lines[0]);
  const idx = (name: string) => headers.indexOf(name);

  const rows: ComplaintRow[] = [];
  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    if (cols.length < headers.length) continue;
    // Privacy guardrail: never expose raw text, exact lat/lng, or raw citizen_id
    rows.push({
      id: cols[idx("id")] || "",
      text_redacted: cols[idx("text_redacted")] || "",
      language: cols[idx("language")] || "en",
      category: cols[idx("category")] || "",
      subcategory: cols[idx("subcategory")] || "",
      department: cols[idx("department")] || "Urban Administration",
      district: cols[idx("district")] || "",
      block: cols[idx("block")] || "",
      area_name: cols[idx("area_name")] || "",
      grid_cell_id: cols[idx("grid_cell_id")] || "",
      created_at: cols[idx("created_at")] || "",
      closed_at: cols[idx("closed_at")] || null,
      status: cols[idx("status")] || "open",
      closure_remark: cols[idx("closure_remark")] || "",
      reopened_count: Number(cols[idx("reopened_count")] || 0),
      citizen_hash: cols[idx("citizen_hash")] || "",
      is_duplicate: cols[idx("is_duplicate")] === "True",
      duplicate_group_id: cols[idx("duplicate_group_id")] || null,
      is_repeat: cols[idx("is_repeat")] === "True",
      repeat_after_closure: cols[idx("repeat_after_closure")] === "True",
      prior_complaint_id: cols[idx("prior_complaint_id")] || null,
      cluster_id: cols[idx("cluster_id")] || null,
    });
  }
  cachedComplaints = rows;
  cachedMtime = stat.mtimeMs;
  return rows;
}

export function appendSimulatedComplaints(newRows: ComplaintRow[]): void {
  const srcPath = resolveReadablePath("complaints_clustered.csv");
  if (!fs.existsSync(srcPath)) return;
  const headerLine = fs.readFileSync(srcPath, "utf-8").split(/\r?\n/)[0];
  const headers = parseCsvLine(headerLine);
  const esc = (v: string | number | boolean | null) => {
    const s = v === null || v === undefined ? "" : String(v);
    return s.includes(",") || s.includes('"') ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const appended = newRows
    .map((r) =>
      headers
        .map((h) => {
          const val = (r as unknown as Record<string, unknown>)[h];
          if (typeof val === "boolean") return val ? "True" : "False";
          return esc((val as string | number | null) ?? "");
        })
        .join(",")
    )
    .join("\n");

  const primaryPath = path.join(DATA_DIR, "complaints_clustered.csv");
  try {
    fs.appendFileSync(primaryPath, "\n" + appended, "utf-8");
  } catch (err) {
    logWarn("readonly_csv_append_fallback", {
      reason: err instanceof Error ? err.message : "append_failed",
    });
    fs.mkdirSync(TMP_DATA_DIR, { recursive: true });
    const tmpCsv = path.join(TMP_DATA_DIR, "complaints_clustered.csv");
    if (!fs.existsSync(tmpCsv)) {
      fs.copyFileSync(srcPath, tmpCsv);
    }
    fs.appendFileSync(tmpCsv, "\n" + appended, "utf-8");
  }
  cachedComplaints = null;
}

export function getClusters(): ClusterRecord[] {
  return readJsonFile<ClusterRecord[]>("clusters.json", []);
}

export function getHypotheses(): HypothesisRecord[] {
  return readJsonFile<HypothesisRecord[]>("hypotheses.json", []);
}

export function saveHypotheses(items: HypothesisRecord[]): void {
  writeJsonFile("hypotheses.json", items);
}

export function getInterventions(): InterventionRecord[] {
  return readJsonFile<InterventionRecord[]>("interventions_seed.json", []);
}

export function saveInterventions(items: InterventionRecord[]): void {
  writeJsonFile("interventions_seed.json", items);
}

export function getWorkLogs(): WorkLogRecord[] {
  return readJsonFile<WorkLogRecord[]>("work_log.json", []);
}

export function addWorkLog(interventionId: string, note: string): WorkLogRecord {
  const logs = getWorkLogs();
  const entry: WorkLogRecord = {
    id: logs.length + 1,
    intervention_id: interventionId,
    note,
    created_at: new Date().toISOString(),
  };
  logs.unshift(entry);
  writeJsonFile("work_log.json", logs);
  return entry;
}

export function getAuditLog(): AuditLogRecord[] {
  return readJsonFile<AuditLogRecord[]>("audit_log.json", []);
}

export function appendAuditLog(
  action: string,
  entity: string,
  entityId: string,
  before: unknown,
  after: unknown
): AuditLogRecord {
  const logs = getAuditLog();
  const entry: AuditLogRecord = {
    id: logs.length + 1,
    actor_role: OFFICER_ROLE,
    action,
    entity,
    entity_id: entityId,
    before,
    after,
    created_at: new Date().toISOString(),
  };
  logs.unshift(entry);
  writeJsonFile("audit_log.json", logs);
  return entry;
}

export function getSettings(): SettingsMap {
  return readJsonFile<SettingsMap>("settings.json", { ...DEFAULT_THRESHOLDS });
}

export function saveSettings(s: SettingsMap): void {
  writeJsonFile("settings.json", s);
}

export function getModelMetrics(): Record<string, unknown> {
  return readJsonFile<Record<string, unknown>>("model_metrics.json", {});
}

export function getJurisdiction(): Record<string, unknown> {
  return readJsonFile<Record<string, unknown>>("jurisdiction.json", {});
}
