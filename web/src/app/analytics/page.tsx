"use client";

import { useEffect, useMemo, useState } from "react";
import { escapeCsvCell } from "@/lib/csv";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
} from "recharts";
import {
  Download,
  Printer,
  FastForward,
  History,
  X,
  ShieldCheck,
  HelpCircle,
  Sliders,
  Search,
} from "lucide-react";
import { useAppShell } from "@/components/AppShell";
import { StatusBadge } from "@/components/StatusBadge";
import { DICT } from "@/lib/i18n";

interface AnalyticsData {
  p1_measures: {
    classification_f1: number | null;
    classification_precision: number | null;
    classification_recall: number | null;
    root_cause_acceptance_rate: number;
    repeat_complaint_rate: number;
    time_to_identify_emerging_days: number;
    action_closure_rate: number;
    intervention_success_rate: number;
  };
  shadow_mode: {
    ai_suggested_clusters: number;
    officer_confirmed_clusters: number;
    false_positive_matches: number;
    missed_recurring_incidents: number;
    acceptance_rate: number;
    evaluation_status: string;
  };
  repeat_trend: Array<{ date: string; total: number; repeat: number; repeat_rate: number }>;
  impact_rows: Array<{
    id: string;
    cluster_id: string;
    action: string;
    status: string;
    anchor_date: string;
    before_28d: number;
    after_28d: number;
    pct_change: number;
    effective: boolean;
  }>;
  root_cause_dist: Array<{ tag: string; count: number }>;
  category_comparison: Array<{ name: string; total: number; repeat: number }>;
  model_metrics: {
    value?: number;
    dataset_size?: number;
    evaluation_date?: string;
    model_version?: string;
    details?: {
      note?: string;
      embedding_backend?: string;
      labels?: string[];
      confusion_matrix?: number[][];
    };
  };
  decision_log: Array<{
    id: string;
    timestamp: string;
    operation: string;
    model_version: string;
    target_id: string;
    ai_output: string;
    evidence: string;
    review_status: string;
    officer_note: string;
    is_simulated: boolean;
  }>;
}

interface AuditEntry {
  id: number;
  actor_role: string;
  action: string;
  entity: string;
  entity_id: string;
  before: unknown;
  after: unknown;
  created_at: string;
}

export default function AnalyticsPage() {
  const { district, service, shadowMode, setShadowMode, openAssistant, lang } = useAppShell();
  const t = DICT[lang];
  const [windowDays, setWindowDays] = useState("30");
  const [data, setData] = useState<AnalyticsData | null>(null);
  const [loading, setLoading] = useState(true);
  const [simulating, setSimulating] = useState(false);
  const [shadowSaving, setShadowSaving] = useState(false);
  const [shadowToast, setShadowToast] = useState<{ type: "ok" | "err"; text: string } | null>(null);

  // Interactive What-If Simulator
  const [simCategory, setSimCategory] = useState("Garbage");
  const [simCoveragePct, setSimCoveragePct] = useState(80);
  const [simEffectivenessPct, setSimEffectivenessPct] = useState(60);

  // Audit Drawer
  const [auditOpen, setAuditOpen] = useState(false);
  const [auditLogs, setAuditLogs] = useState<AuditEntry[]>([]);
  const [auditFilter, setAuditFilter] = useState("all");
  const [auditSearch, setAuditSearch] = useState("");

  async function loadAnalytics() {
    await Promise.resolve();
    setLoading(true);
    try {
      const qs = new URLSearchParams({ window: windowDays, district, service });
      const res = await fetch(`/api/analytics?${qs.toString()}`);
      if (res.ok) setData(await res.json());
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void Promise.resolve().then(() => loadAnalytics());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [windowDays, district, service]);

  async function handleSimulate2W() {
    setSimulating(true);
    try {
      await fetch("/api/simulate", { method: "POST" });
      await loadAnalytics();
    } finally {
      setSimulating(false);
    }
  }

  async function handleToggleShadowMode() {
    setShadowSaving(true);
    setShadowToast(null);
    const nextVal = !shadowMode;
    try {
      const res = await fetch("/api/settings", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ shadow_mode_enabled: nextVal }),
      });
      if (!res.ok) throw new Error("Failed to save Shadow Mode setting");
      setShadowMode(nextVal);
      setShadowToast({
        type: "ok",
        text: nextVal
          ? "Shadow Mode enabled and saved to settings."
          : "Shadow Mode disabled and saved to settings.",
      });
    } catch {
      setShadowToast({
        type: "err",
        text: "Error updating Shadow Mode setting. Please try again.",
      });
    } finally {
      setShadowSaving(false);
    }
  }

  async function openAuditDrawer() {
    setAuditOpen(true);
    const res = await fetch("/api/audit-log");
    const d = await res.json();
    setAuditLogs(d.audit_log || []);
  }

  function exportCsv() {
    if (!data) return;
    const rows = data.impact_rows.map((r) =>
      [r.id, r.cluster_id, r.action, r.before_28d, r.after_28d, r.pct_change]
        .map(escapeCsvCell)
        .join(",")
    );
    const csv = ["id,cluster_id,action,before_28d,after_28d,pct_change", ...rows].join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "grip-impact-analytics.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  const simResult = useMemo(() => {
    const catRow = data?.category_comparison.find((c) => c.name === simCategory);
    const baselineRepeat = catRow?.repeat ?? 120;
    const reductionFactor = (simCoveragePct / 100) * (simEffectivenessPct / 100);
    const projectedRepeat = Math.max(0, Math.round(baselineRepeat * (1 - reductionFactor)));
    const reductionCount = baselineRepeat - projectedRepeat;
    const reductionPct =
      baselineRepeat > 0 ? Math.round((reductionCount / baselineRepeat) * 100) : 0;
    return { baselineRepeat, projectedRepeat, reductionCount, reductionPct };
  }, [data, simCategory, simCoveragePct, simEffectivenessPct]);

  const filteredAudit = useMemo(() => {
    return auditLogs.filter((a) => {
      if (auditFilter !== "all" && !a.action.includes(auditFilter)) return false;
      if (
        auditSearch &&
        !a.action.toLowerCase().includes(auditSearch.toLowerCase()) &&
        !a.entity_id.toLowerCase().includes(auditSearch.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [auditLogs, auditFilter, auditSearch]);

  if (loading && !data) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-8 min-h-[700px] text-center text-sm text-[#525252]">
        Loading analytics...
      </div>
    );
  }

  if (!data) return null;
  const { p1_measures: m, shadow_mode: sm } = data;

  return (
    <div className="space-y-6 print:space-y-4">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 print:hidden">
        <div className="flex items-center gap-2">
          <span className="text-xs font-medium text-[#525252]">{t.trendWindow}</span>
          {["7", "30", "90"].map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => setWindowDays(w)}
              className={`px-3 py-1 text-xs font-medium rounded-lg border ${
                windowDays === w
                  ? "bg-[#C2410C] text-white border-[#C2410C]"
                  : "bg-white text-[#252525] border-slate-200"
              }`}
            >
              {w}d
            </button>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={simulating}
            onClick={handleSimulate2W}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#15803D] text-white hover:bg-green-700"
          >
            <FastForward className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{simulating ? "..." : t.simulate2w}</span>
          </button>
          <button
            type="button"
            onClick={openAuditDrawer}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white hover:bg-[#FFF7F0]"
          >
            <History className="h-3.5 w-3.5 text-[#C2410C]" aria-hidden="true" />
            <span>{t.auditLogsBtn}</span>
          </button>
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.exportCsv}</span>
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white hover:bg-slate-50"
          >
            <Printer className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{t.printPdf}</span>
          </button>
        </div>
      </div>

      {/* Shadow Mode 3-Stage Evaluation Dashboard */}
      <div
        id="shadow-mode"
        className="bg-white rounded-xl border border-orange-200 shadow-xs p-5 space-y-4"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <ShieldCheck className="h-5 w-5 text-[#C2410C]" aria-hidden="true" />
            <div>
              <h2 className="text-sm font-semibold text-[#252525]">{t.shadowModeTitle}</h2>
              <p className="text-xs text-[#525252]">
                Shadow Mode allows GRIP to analyse grievance data and generate recommendations
                without changing official records or triggering administrative actions.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                openAssistant(
                  "Explain the current repeat complaint trends, compare departments, and summarize Shadow Mode performance."
                )
              }
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E7E5E4] bg-[#FFF7F0] text-[#C2410C] hover:bg-[#FEF0E3]"
            >
              Ask GRIP AI
            </button>
            <button
              type="button"
              disabled={shadowSaving}
              onClick={handleToggleShadowMode}
              className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-colors ${
                shadowMode
                  ? "bg-[#C2410C] text-white border-[#C2410C] hover:bg-[#B85F22]"
                  : "bg-slate-100 text-[#252525] border-[#E7E5E4] hover:bg-slate-200"
              }`}
            >
              {shadowSaving
                ? "Saving..."
                : shadowMode
                  ? "Shadow Mode: Enabled"
                  : "Shadow Mode: Disabled"}
            </button>
          </div>
        </div>
        {shadowToast && (
          <div
            role="status"
            aria-live="polite"
            className={`text-xs px-3 py-2 rounded-lg border ${
              shadowToast.type === "ok"
                ? "bg-green-50 border-green-200 text-[#15803D]"
                : "bg-red-50 border-red-200 text-[#B91C1C]"
            }`}
          >
            {shadowToast.text}
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <div className="p-3 rounded-lg bg-[#FFF7F0] border border-orange-200">
            <div className="font-semibold text-[#C2410C]">
              {lang === "hi" ? "1. विश्लेषण (Analyse)" : "1. Analyse"}
            </div>
            <div className="text-[#525252] mt-0.5">
              {lang === "hi"
                ? "AI 5 जिलों के गोपनीय शिकायत रिकॉर्ड की जांच करता है।"
                : "AI examines redacted grievance records across 5 districts."}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-[#FFF7F0] border border-orange-200">
            <div className="font-semibold text-[#C2410C]">
              {lang === "hi" ? "2. सुझाव (Recommend)" : "2. Recommend"}
            </div>
            <div className="text-[#525252] mt-0.5">
              {lang === "hi"
                ? `AI (${sm.ai_suggested_clusters}) क्लस्टर और मूल-कारण परिकल्पनाएं सुझाता है।`
                : `AI proposes repeat clusters (${sm.ai_suggested_clusters}) and root-cause hypotheses.`}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-[#FFF7F0] border border-orange-200">
            <div className="font-semibold text-[#C2410C]">
              {lang === "hi" ? "3. तुलना (Compare)" : "3. Compare"}
            </div>
            <div className="text-[#525252] mt-0.5">
              {lang === "hi"
                ? "अधिकारी सत्यापित परिणामों के आधार पर AI सुझावों की समीक्षा करते हैं।"
                : "Officers review AI suggestions against verified field outcomes."}
            </div>
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-[#525252]">
              {lang === "hi" ? "AI-सुझाए गए क्लस्टर" : "AI-Suggested Clusters"}
            </div>
            <div className="text-lg font-bold">{sm.ai_suggested_clusters}</div>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-[#525252]">
              {lang === "hi" ? "अधिकारी द्वारा पुष्ट" : "Officer-Confirmed"}
            </div>
            <div className="text-lg font-bold text-[#15803D]">{sm.officer_confirmed_clusters}</div>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-[#525252]">
              {lang === "hi" ? "गलत मिलान" : "False-Positive Matches"}
            </div>
            <div className="text-lg font-bold text-[#B91C1C]">{sm.false_positive_matches}</div>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-[#525252]">
              {lang === "hi" ? "छूटी हुई घटनाएं" : "Missed Incidents"}
            </div>
            <div className="text-lg font-bold">{sm.missed_recurring_incidents}</div>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-[#525252]">{lang === "hi" ? "स्वीकृति दर" : "Acceptance Rate"}</div>
            <div className="text-lg font-bold text-[#C2410C]">{sm.acceptance_rate}%</div>
          </div>
          <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
            <div className="text-[#525252]">
              {lang === "hi" ? "मूल्यांकन स्थिति" : "Evaluation Status"}
            </div>
            <div className="text-xs font-semibold mt-1">{sm.evaluation_status}</div>
          </div>
        </div>
      </div>

      {/* Understandable Model Quality Dashboard */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-[#252525]">{t.modelQualityTitle}</h2>
            <p className="text-xs text-[#525252]">
              Model: <strong>{data.model_metrics.model_version}</strong> • Dataset:{" "}
              <strong>{data.model_metrics.dataset_size}</strong> records • Evaluated:{" "}
              <strong>{data.model_metrics.evaluation_date}</strong> (
              {data.model_metrics.details?.note || "evaluated on synthetic data"})
            </p>
          </div>
        </div>

        {m.classification_f1 === null ? (
          <div className="p-4 rounded-lg bg-amber-50 border border-amber-200 text-xs text-[#B45309]">
            Evaluation pending — upload labelled test data to measure model performance.
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-medium text-[#525252]">Macro F1 Score</span>
                <span
                  title="Macro F1 measures classification performance across all service categories equally, regardless of how common each category is."
                  className="text-[#C2410C] cursor-help"
                >
                  <HelpCircle className="h-3.5 w-3.5" aria-hidden="true" />
                </span>
              </div>
              <div className="text-xl font-bold text-[#C2410C]">
                {(m.classification_f1 * 100).toFixed(1)}%
              </div>
              <div className="text-[11px] text-[#525252]">
                Balanced score across all 11 subcategories equally.
              </div>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
              <div className="font-medium text-[#525252]">Precision (Correctness)</div>
              <div className="text-xl font-bold text-[#252525]">
                {m.classification_precision !== null
                  ? `${(m.classification_precision * 100).toFixed(1)}%`
                  : "Pending"}
              </div>
              <div className="text-[11px] text-[#525252]">
                Share of AI category predictions that are actually right.
              </div>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
              <div className="font-medium text-[#525252]">Recall (Coverage)</div>
              <div className="text-xl font-bold text-[#252525]">
                {m.classification_recall !== null
                  ? `${(m.classification_recall * 100).toFixed(1)}%`
                  : "Pending"}
              </div>
              <div className="text-[11px] text-[#525252]">
                Share of real complaints correctly caught by the classifier.
              </div>
            </div>

            <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
              <div className="font-medium text-[#525252]">Human Review Acceptance</div>
              <div className="text-xl font-bold text-[#C2410C]">
                {m.root_cause_acceptance_rate}%
              </div>
              <div className="text-[11px] text-[#525252]">
                Rate at which officers accept or refine AI hypotheses.
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Interactive What-If Analytics Simulator */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Sliders className="h-4 w-4 text-[#C2410C]" aria-hidden="true" />
            <h2 className="text-sm font-semibold text-[#252525]">
              Interactive Analytics Simulator (What-If Projection)
            </h2>
          </div>
          <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-amber-50 text-[#B45309] border border-amber-200">
            Hypothetical simulation — not actual measured impact
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-center">
          <div className="space-y-3 text-xs">
            <label className="block space-y-1">
              <span className="font-medium text-[#525252]">Service Category</span>
              <select
                value={simCategory}
                onChange={(e) => setSimCategory(e.target.value)}
                className="w-full px-3 py-2 border border-slate-200 rounded-lg bg-white"
              >
                <option value="Garbage">Sanitation (Garbage)</option>
                <option value="Water">Water Supply</option>
                <option value="Drainage">Drainage</option>
                <option value="Streetlight">Street Lighting</option>
              </select>
            </label>

            <label className="block space-y-1">
              <span className="font-medium text-[#525252]">
                Intervention Coverage / Frequency: <strong>{simCoveragePct}%</strong>
              </span>
              <input
                type="range"
                min={10}
                max={100}
                step={5}
                value={simCoveragePct}
                onChange={(e) => setSimCoveragePct(Number(e.target.value))}
                className="w-full accent-[#D97732]"
              />
            </label>

            <label className="block space-y-1">
              <span className="font-medium text-[#525252]">
                Assumed Fix Effectiveness: <strong>{simEffectivenessPct}%</strong>
              </span>
              <input
                type="range"
                min={10}
                max={95}
                step={5}
                value={simEffectivenessPct}
                onChange={(e) => setSimEffectivenessPct(Number(e.target.value))}
                className="w-full accent-[#D97732]"
              />
            </label>
          </div>

          <div className="grid grid-cols-3 gap-3 text-center">
            <div className="p-3 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-[11px] text-[#525252]">Baseline Repeat</div>
              <div className="text-xl font-bold text-[#252525]">{simResult.baselineRepeat}</div>
            </div>
            <div className="p-3 rounded-lg bg-[#FFF7F0] border border-orange-200">
              <div className="text-[11px] text-[#C2410C]">Simulated Future</div>
              <div className="text-xl font-bold text-[#C2410C]">{simResult.projectedRepeat}</div>
            </div>
            <div className="p-3 rounded-lg bg-green-50 border border-green-200">
              <div className="text-[11px] text-[#15803D]">Est. Reduction</div>
              <div className="text-xl font-bold text-[#15803D]">-{simResult.reductionPct}%</div>
            </div>
          </div>

          <div className="text-xs text-[#525252] bg-slate-50 p-3.5 rounded-lg border border-slate-200 space-y-1">
            <div className="font-semibold text-[#252525]">Simulation Assumptions</div>
            <p>
              Projected future repeat complaints = Baseline &times; (1 &minus; Coverage &times;
              Effectiveness). Assumes uniform ward compliance and no seasonal rainfall shock.
            </p>
          </div>
        </div>
      </div>

      {/* Before vs After Impact Proof + Repeat Trend */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#252525]">
              Measured Intervention Impact (28d Before vs After)
            </h2>
            <span className="text-[11px] text-[#525252]">small samples, demo data</span>
          </div>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data.impact_rows}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="id" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Bar
                  dataKey="before_28d"
                  name="Before (28d)"
                  fill="#94A3B8"
                  radius={[4, 4, 0, 0]}
                />
                <Bar dataKey="after_28d" name="After (28d)" fill="#D97732" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5">
          <h2 className="text-sm font-semibold text-[#252525] mb-3">
            Repeat Rate Trend ({windowDays}d)
          </h2>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={data.repeat_trend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} minTickGap={18} />
                <YAxis tick={{ fontSize: 11 }} unit="%" />
                <Tooltip />
                <Line
                  type="monotone"
                  dataKey="repeat_rate"
                  name="Repeat %"
                  stroke="#D97732"
                  strokeWidth={2}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Chronological AI Decision Log */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-3 overflow-x-auto">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold text-[#252525]">
            AI Decision Log ({data.decision_log.length} entries)
          </h2>
          <span className="text-[11px] text-[#525252]">
            Simulated demo events are explicitly labelled
          </span>
        </div>
        <table className="w-full text-left text-xs">
          <caption className="sr-only">AI Decision Log</caption>
          <thead className="border-b border-slate-200 text-[#525252]">
            <tr>
              <th scope="col" className="py-2 pr-3 font-medium">
                Decision ID
              </th>
              <th scope="col" className="py-2 pr-3 font-medium">
                Operation &amp; Model
              </th>
              <th scope="col" className="py-2 pr-3 font-medium">
                Target
              </th>
              <th scope="col" className="py-2 pr-3 font-medium">
                AI Output &amp; Evidence
              </th>
              <th scope="col" className="py-2 pr-3 font-medium">
                Status
              </th>
              <th scope="col" className="py-2 font-medium">
                Officer Note
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {data.decision_log.map((d) => (
              <tr key={d.id}>
                <td className="py-2.5 pr-3 font-mono text-[11px] text-[#C2410C]">{d.id}</td>
                <td className="py-2.5 pr-3">
                  <div className="font-medium">{d.operation}</div>
                  <div className="text-[10px] text-[#525252]">{d.model_version}</div>
                </td>
                <td className="py-2.5 pr-3 font-mono">{d.target_id}</td>
                <td className="py-2.5 pr-3 max-w-[260px]">
                  <div className="truncate font-medium">{d.ai_output}</div>
                  <div className="text-[10px] text-[#525252]">{d.evidence}</div>
                </td>
                <td className="py-2.5 pr-3">
                  <StatusBadge status={d.review_status} />
                </td>
                <td className="py-2.5 text-[#525252] max-w-[200px] truncate">{d.officer_note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Searchable Audit & Data Management Drawer */}
      {auditOpen && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-900/35"
          role="dialog"
          aria-modal="true"
          aria-label="Audit and data management log"
        >
          <div className="w-full max-w-xl bg-white h-full border-l border-slate-200 p-6 overflow-y-auto space-y-4">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <h2 className="text-base font-bold text-[#252525]">
                Audit &amp; Data Management Log
              </h2>
              <button
                type="button"
                onClick={() => setAuditOpen(false)}
                aria-label="Close audit log"
                className="p-1 rounded-lg hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap gap-2">
              <div className="relative flex-1">
                <Search className="h-3.5 w-3.5 text-slate-600 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  placeholder="Search audit actions or IDs..."
                  value={auditSearch}
                  onChange={(e) => setAuditSearch(e.target.value)}
                  className="w-full pl-8 pr-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                />
              </div>
              <select
                value={auditFilter}
                onChange={(e) => setAuditFilter(e.target.value)}
                className="px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
              >
                <option value="all">All Events</option>
                <option value="csv_import">CSV Imports</option>
                <option value="hypothesis">Officer Approvals</option>
                <option value="intervention">Intervention Changes</option>
                <option value="work_log">Evidence / Work Logs</option>
                <option value="settings">Settings</option>
              </select>
            </div>

            {filteredAudit.length === 0 ? (
              <div className="text-xs text-[#525252] py-6 text-center">
                No matching audit entries recorded yet.
              </div>
            ) : (
              <div className="space-y-2">
                {filteredAudit.map((a) => (
                  <div
                    key={a.id}
                    className="p-3 rounded-lg border border-slate-200 bg-slate-50 text-xs space-y-1"
                  >
                    <div className="flex justify-between font-semibold">
                      <span className="text-[#C2410C]">{a.action}</span>
                      <span className="font-mono text-[#525252]">
                        {a.entity}:{a.entity_id}
                      </span>
                    </div>
                    <div className="text-[#525252]">{a.actor_role}</div>
                    <div className="text-[10px] text-slate-600">
                      {a.created_at.slice(0, 19).replace("T", " ")}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
