"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import {
  UploadCloud,
  Download,
  CheckCircle2,
  AlertTriangle,
  Sparkles,
  FileSpreadsheet,
  ArrowRight,
} from "lucide-react";
import { useAppShell } from "@/components/AppShell";
import { DICT } from "@/lib/i18n";

const TARGET_FIELDS = [
  { key: "complaint_id", required: true, desc: "Unique complaint ticket ID (e.g. GR-1001)" },
  {
    key: "description",
    required: true,
    desc: "Complaint text in Hindi, Hinglish, or English (PII auto-redacted)",
  },
  {
    key: "category",
    required: false,
    desc: "Service category (Garbage, Water, Drainage, Streetlight)",
  },
  { key: "department", required: false, desc: "Department name (e.g. Urban Administration)" },
  { key: "ward", required: false, desc: "Ward number or zone identifier" },
  { key: "district", required: true, desc: "District name (e.g. Bhopal, Indore)" },
  {
    key: "latitude",
    required: false,
    desc: "Latitude (converted to ~1 km grid cell; raw value dropped)",
  },
  {
    key: "longitude",
    required: false,
    desc: "Longitude (converted to ~1 km grid cell; raw value dropped)",
  },
  { key: "submitted_at", required: false, desc: "Submission timestamp (YYYY-MM-DD HH:MM)" },
  { key: "status", required: false, desc: "Ticket status (Open / Closed)" },
  { key: "closed_at", required: false, desc: "Closure timestamp if closed" },
  { key: "reopened_count", required: false, desc: "Number of times reopened" },
  {
    key: "citizen_reference",
    required: false,
    desc: "Pseudonymous citizen reference (hashed with salt)",
  },
];

const SAMPLE_CSV = [
  "complaint_id,description,category,department,ward,district,latitude,longitude,submitted_at,status,closed_at,reopened_count,citizen_reference",
  "GR-1001,Garbage accumulated near road,Sanitation,Urban Administration,12,Bhopal,23.2599,77.4126,2026-11-25 10:30,Closed,2026-11-26 15:00,1,CIT-001",
  "GR-1002,Kachra road ke paas jama hai,Sanitation,Urban Administration,12,Bhopal,23.2601,77.4128,2026-11-26 09:20,Open,,,0,CIT-002",
  "GR-1003,Garbage not collected for three days,Sanitation,Urban Administration,12,Bhopal,23.2600,77.4127,2026-11-27 11:10,Open,,,0,CIT-003",
].join("\n");

function parseCsvText(text: string): { headers: string[]; rows: string[][] } {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length === 0) return { headers: [], rows: [] };
  const splitLine = (line: string) => {
    const out: string[] = [];
    let cur = "";
    let q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') {
        if (q && line[i + 1] === '"') {
          cur += '"';
          i++;
        } else q = !q;
      } else if (ch === "," && !q) {
        out.push(cur.trim());
        cur = "";
      } else cur += ch;
    }
    out.push(cur.trim());
    return out;
  };
  return {
    headers: splitLine(lines[0]),
    rows: lines.slice(1).map(splitLine),
  };
}

interface ImportSummary {
  summary: {
    filename: string;
    total_records: number;
    imported_count: number;
    rejected_count: number;
    duplicate_count: number;
    missing_location_count: number;
    pii_redactions: number;
    new_or_matched_clusters: number;
  };
  rejected: Array<{ row: number; complaint_id: string; reason: string }>;
  ai_understanding: Array<{
    complaint_id: string;
    language: string;
    category: string;
    service: string;
    location_ref: string;
    is_duplicate: boolean;
    matched_cluster: string | null;
  }>;
}

export default function UploadPage() {
  const { lang } = useAppShell();
  const t = DICT[lang];
  const [filename, setFilename] = useState("");
  const [headers, setHeaders] = useState<string[]>([]);
  const [rawRows, setRawRows] = useState<string[][]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [fileError, setFileError] = useState("");
  const [importing, setImporting] = useState(false);
  const [importResult, setImportResult] = useState<ImportSummary | null>(null);

  function handleFile(file: File) {
    setFileError("");
    setImportResult(null);
    if (!file.name.toLowerCase().endsWith(".csv")) {
      setFileError("Only .csv files are accepted as grievance data.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const text = String(reader.result || "");
      const parsed = parseCsvText(text);
      if (parsed.headers.length === 0 || parsed.rows.length === 0) {
        setFileError("CSV file is empty or has no data rows.");
        return;
      }
      setFilename(file.name);
      setHeaders(parsed.headers);
      setRawRows(parsed.rows);

      // Auto-map matching headers
      const autoMap: Record<string, string> = {};
      TARGET_FIELDS.forEach((tf) => {
        const match = parsed.headers.find((h) => h.toLowerCase() === tf.key.toLowerCase());
        autoMap[tf.key] = match || "";
      });
      setMapping(autoMap);
    };
    reader.readAsText(file);
  }

  function downloadSampleCsv() {
    const blob = new Blob([SAMPLE_CSV], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "grip-sample-grievances.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  // Mapped records + validation
  const validation = useMemo(() => {
    const errors: Array<{ row: number; reason: string }> = [];
    const warnings: string[] = [];
    const seenIds = new Set<string>();
    let duplicateInFile = 0;

    const mappedRows = rawRows.map((r, idx) => {
      const getVal = (key: string) => {
        const colName = mapping[key];
        if (!colName) return "";
        const colIdx = headers.indexOf(colName);
        return colIdx >= 0 ? r[colIdx] || "" : "";
      };

      const obj: Record<string, string> = {};
      TARGET_FIELDS.forEach((tf) => {
        obj[tf.key] = getVal(tf.key);
      });

      if (!obj.complaint_id || !obj.description) {
        errors.push({ row: idx + 1, reason: "Missing complaint_id or description" });
      }
      if (obj.complaint_id) {
        if (seenIds.has(obj.complaint_id)) duplicateInFile++;
        seenIds.add(obj.complaint_id);
      }
      return obj;
    });

    const missingRequiredCols = TARGET_FIELDS.filter((tf) => tf.required && !mapping[tf.key]).map(
      (tf) => tf.key
    );

    if (missingRequiredCols.length > 0) {
      warnings.push(`Unmapped required columns: ${missingRequiredCols.join(", ")}`);
    }
    if (duplicateInFile > 0) {
      warnings.push(`${duplicateInFile} duplicate complaint_id(s) detected within this CSV.`);
    }

    return { mappedRows, errors, warnings, missingRequiredCols };
  }, [rawRows, headers, mapping]);

  async function confirmImport() {
    setImporting(true);
    try {
      const res = await fetch("/api/upload", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filename,
          rows: validation.mappedRows,
        }),
      });
      if (!res.ok) throw new Error("Import failed");
      setImportResult(await res.json());
    } catch {
      setFileError("Failed to import CSV rows.");
    } finally {
      setImporting(false);
    }
  }

  function downloadErrorReport() {
    const rows = [
      "row,reason",
      ...validation.errors.map((e) => `${e.row},"${e.reason}"`),
      ...(importResult?.rejected || []).map((r) => `${r.row},"${r.reason}"`),
    ];
    const blob = new Blob([rows.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "grip-import-errors.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      {/* Header & Sample CSV */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-6 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-1 max-w-2xl">
          <div className="flex items-center gap-2">
            <FileSpreadsheet className="h-5 w-5 text-[#C2410C]" aria-hidden="true" />
            <h2 className="text-base font-semibold text-[#252525]">{t.uploadTitle}</h2>
          </div>
          <p className="text-xs text-[#525252]">{t.uploadDesc}</p>
        </div>

        <button
          type="button"
          onClick={downloadSampleCsv}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium rounded-lg border border-orange-200 bg-[#FFF7F0] text-[#C2410C] hover:bg-orange-100"
        >
          <Download className="h-4 w-4 text-[#C2410C]" aria-hidden="true" />
          <span>{t.downloadSample}</span>
        </button>
      </div>

      {/* Step 1: Drag & Drop Upload */}
      <div
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          const f = e.dataTransfer.files?.[0];
          if (f) handleFile(f);
        }}
        className="bg-white rounded-xl border-2 border-dashed border-orange-300 p-8 text-center space-y-3 hover:bg-[#FFF7F0]/40 transition-colors"
      >
        <UploadCloud className="h-8 w-8 text-[#C2410C] mx-auto" aria-hidden="true" />
        <div className="text-sm font-medium text-[#252525]">
          Step 1: Drag &amp; drop a <code>.csv</code> file here, or click to select
        </div>
        <div className="text-xs text-[#525252]">
          Only validated CSV files are accepted. Phone numbers, names, and exact GPS are never
          stored raw.
        </div>
        <label className="inline-block px-4 py-2 text-xs font-medium rounded-lg bg-[#C2410C] text-white hover:bg-[#C2410C] cursor-pointer">
          <span>Select CSV File</span>
          <input
            type="file"
            accept=".csv"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) handleFile(f);
            }}
          />
        </label>
        {filename && (
          <div className="text-xs font-medium text-[#15803D]">
            Loaded: {filename} ({rawRows.length} rows)
          </div>
        )}
        {fileError && <div className="text-xs text-[#B91C1C] font-medium">{fileError}</div>}
      </div>

      {/* Steps 2-7: Preview, Column Mapping, Validation, Confirm */}
      {rawRows.length > 0 && !importResult && (
        <div className="space-y-6">
          {/* Step 5: Column Mapping */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-3">
            <h3 className="text-sm font-semibold text-[#252525]">
              Steps 3–5: Column Mapping &amp; Validation
            </h3>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 text-xs">
              {TARGET_FIELDS.map((tf) => (
                <label key={tf.key} className="space-y-1">
                  <span className="font-medium text-[#252525]">
                    {tf.key} {tf.required && <span className="text-[#B91C1C]">*</span>}
                  </span>
                  <select
                    value={mapping[tf.key] || ""}
                    onChange={(e) => setMapping((prev) => ({ ...prev, [tf.key]: e.target.value }))}
                    className="w-full px-2 py-1.5 border border-slate-200 rounded-lg bg-white"
                  >
                    <option value="">(unmapped)</option>
                    {headers.map((h) => (
                      <option key={h} value={h}>
                        {h}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>

            {/* Warnings & Errors */}
            {(validation.warnings.length > 0 || validation.errors.length > 0) && (
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-xs space-y-1">
                {validation.warnings.map((w, i) => (
                  <div key={i} className="flex items-center gap-1.5 text-[#B45309]">
                    <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                    <span>{w}</span>
                  </div>
                ))}
                {validation.errors.length > 0 && (
                  <div className="flex items-center justify-between text-[#B91C1C]">
                    <span>{validation.errors.length} row(s) have validation errors.</span>
                    <button
                      type="button"
                      onClick={downloadErrorReport}
                      className="underline font-medium"
                    >
                      Download Error Report
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Step 2: Preview Table */}
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 overflow-x-auto space-y-3">
            <h3 className="text-sm font-semibold text-[#252525]">
              Step 2: Preview Records (first 5 rows)
            </h3>
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-[#525252]">
                <tr>
                  <th className="py-2 pr-3">complaint_id</th>
                  <th className="py-2 pr-3">description</th>
                  <th className="py-2 pr-3">category</th>
                  <th className="py-2 pr-3">ward</th>
                  <th className="py-2 pr-3">district</th>
                  <th className="py-2">status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {validation.mappedRows.slice(0, 5).map((r, i) => (
                  <tr key={i}>
                    <td className="py-2 pr-3 font-mono">{r.complaint_id || "—"}</td>
                    <td className="py-2 pr-3 max-w-[260px] truncate">{r.description || "—"}</td>
                    <td className="py-2 pr-3">{r.category || "Auto"}</td>
                    <td className="py-2 pr-3">{r.ward || "—"}</td>
                    <td className="py-2 pr-3">{r.district || "—"}</td>
                    <td className="py-2">{r.status || "open"}</td>
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="pt-3 flex justify-end">
              <button
                type="button"
                disabled={importing || validation.missingRequiredCols.length > 0}
                onClick={confirmImport}
                className="inline-flex items-center gap-1.5 px-5 py-2.5 text-xs font-semibold rounded-lg bg-[#C2410C] text-white hover:bg-[#C2410C] disabled:opacity-40"
              >
                <span>
                  {importing
                    ? "Running AI Understanding & Clustering..."
                    : `Step 7: Confirm Import (${validation.mappedRows.length} rows)`}
                </span>
                <ArrowRight className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Step 8: Import Summary + AI Complaint Understanding */}
      {importResult && (
        <div className="space-y-6">
          <div className="bg-white rounded-xl border border-green-200 shadow-xs p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#15803D] font-semibold text-sm">
                <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
                <span>Step 8: Import Summary ({importResult.summary.filename})</span>
              </div>
              <Link
                href="/repeat-intelligence"
                className="px-3 py-1.5 text-xs font-medium rounded-lg bg-[#C2410C] text-white hover:bg-[#C2410C]"
              >
                View Updated Clusters &rarr;
              </Link>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-[#525252]">Total Records</div>
                <div className="text-lg font-bold">{importResult.summary.total_records}</div>
              </div>
              <div className="p-3 rounded-lg bg-green-50 border border-green-200">
                <div className="text-[#15803D]">Imported</div>
                <div className="text-lg font-bold text-[#15803D]">
                  {importResult.summary.imported_count}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-[#525252]">Rejected</div>
                <div className="text-lg font-bold">{importResult.summary.rejected_count}</div>
              </div>
              <div className="p-3 rounded-lg bg-amber-50 border border-amber-200">
                <div className="text-[#B45309]">Duplicates</div>
                <div className="text-lg font-bold">{importResult.summary.duplicate_count}</div>
              </div>
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
                <div className="text-[#525252]">Missing Location</div>
                <div className="text-lg font-bold">
                  {importResult.summary.missing_location_count}
                </div>
              </div>
              <div className="p-3 rounded-lg bg-[#FFF7F0] border border-orange-200">
                <div className="text-[#C2410C]">Matched Clusters</div>
                <div className="text-lg font-bold text-[#15803D]">
                  {importResult.summary.new_or_matched_clusters}
                </div>
              </div>
            </div>
          </div>

          <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-3 overflow-x-auto">
            <div className="flex items-center gap-2 text-sm font-semibold text-[#252525]">
              <Sparkles className="h-4 w-4 text-[#C2410C]" aria-hidden="true" />
              <span>AI Complaint Understanding Output</span>
            </div>
            <table className="w-full text-left text-xs">
              <caption className="sr-only">AI Complaint Understanding Output</caption>
              <thead className="border-b border-slate-200 text-[#525252]">
                <tr>
                  <th scope="col" className="py-2 pr-3">
                    ID
                  </th>
                  <th scope="col" className="py-2 pr-3">
                    Language
                  </th>
                  <th scope="col" className="py-2 pr-3">
                    Category
                  </th>
                  <th scope="col" className="py-2 pr-3">
                    Service
                  </th>
                  <th scope="col" className="py-2 pr-3">
                    Location Ref
                  </th>
                  <th scope="col" className="py-2 pr-3">
                    Duplicate?
                  </th>
                  <th scope="col" className="py-2">
                    Matched Cluster
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {importResult.ai_understanding.slice(0, 15).map((a) => (
                  <tr key={a.complaint_id}>
                    <td className="py-2 pr-3 font-mono">{a.complaint_id}</td>
                    <td className="py-2 pr-3">{a.language}</td>
                    <td className="py-2 pr-3 font-medium">{a.category}</td>
                    <td className="py-2 pr-3">{a.service}</td>
                    <td className="py-2 pr-3">{a.location_ref}</td>
                    <td className="py-2 pr-3">{a.is_duplicate ? "Yes" : "No"}</td>
                    <td className="py-2 font-mono text-[#C2410C]">
                      {a.matched_cluster ? (
                        <Link href={`/clusters/${a.matched_cluster}`} className="underline">
                          {a.matched_cluster}
                        </Link>
                      ) : (
                        "New / Standalone"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Data Dictionary */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-3">
        <h3 className="text-sm font-semibold text-[#252525]">CSV Data Dictionary</h3>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
          {TARGET_FIELDS.map((tf) => (
            <div key={tf.key} className="p-2 rounded bg-slate-50 border border-slate-200">
              <span className="font-mono font-semibold text-[#C2410C]">{tf.key}</span>
              {tf.required && <span className="text-[#B91C1C] ml-1">*</span>}
              <span className="text-[#525252]"> — {tf.desc}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
