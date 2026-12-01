"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useParams, useRouter } from "next/navigation";
import {
  AlertTriangle,
  CheckCircle2,
  Edit3,
  XCircle,
  Building2,
  PlusCircle,
  Info,
} from "lucide-react";
import { useAppShell } from "@/components/AppShell";
import { HypothesisChip, StatusBadge } from "@/components/StatusBadge";
import { DICT } from "@/lib/i18n";
import type { MapCell } from "@/components/GridMap";

const GridMap = dynamic(() => import("@/components/GridMap"), {
  ssr: false,
  loading: () => (
    <div className="h-[220px] rounded-lg border border-slate-200 bg-slate-100 flex items-center justify-center text-xs text-[#64748B]">
      Loading cluster grid map...
    </div>
  ),
});

interface ClusterDetailResponse {
  cluster: {
    id: string;
    title: string;
    category: string;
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
  };
  complaints: Array<{
    id: string;
    text_redacted: string;
    language: string;
    status: string;
    created_at: string;
    closed_at: string | null;
    closure_remark: string;
    reopened_count: number;
    repeat_after_closure: boolean;
    is_duplicate: boolean;
    grid_cell_id: string;
  }>;
  hypotheses: Array<{
    id: string;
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
  }>;
  grouping_rationale: {
    category: string;
    grid_cell_ids: string[];
    matching_radius_km: number;
    repeat_window_days: number;
    similarity_threshold: number;
  };
  resolution_quality: {
    reopen_rate_pct: number;
    repeat_after_closure_pct: number;
    generic_closure_pct: number;
    median_close_days: number;
    closed_not_solved_flag: boolean;
  };
  responsible_chain: {
    department: string;
    district: string;
    zone_office: string;
    field_unit: string;
    escalation_path: string[];
  };
}

export default function ClusterDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const { lang, openAssistant } = useAppShell();
  const t = DICT[lang];
  const id = params.id;

  const [data, setData] = useState<ClusterDetailResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [editingLabel, setEditingLabel] = useState<Record<string, string>>({});
  const [savingHypId, setSavingHypId] = useState<string | null>(null);
  const [interventionAction, setInterventionAction] = useState("");
  const [creatingInt, setCreatingInt] = useState(false);

  async function loadDetail() {
    await Promise.resolve();
    setLoading(true);
    try {
      const res = await fetch(`/api/clusters/${id}`);
      if (res.ok) {
        const d: ClusterDetailResponse = await res.json();
        setData(d);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void Promise.resolve().then(() => loadDetail());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  if (loading || !data) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-[#64748B]">
        {loading ? "Loading cluster detail..." : "Cluster not found."}
      </div>
    );
  }

  const { cluster, complaints, hypotheses, grouping_rationale, resolution_quality, responsible_chain } = data;
  const acceptedHyp = hypotheses.find(
    (h) => h.officer_decision === "accepted" || h.officer_decision === "edited"
  );

  const mapCells: MapCell[] = cluster.grid_cell_ids
    .map((gid) => {
      const parts = gid.split("_");
      if (parts.length !== 3) return null;
      return {
        grid_cell_id: gid,
        lat: Number(parts[1]),
        lng: Number(parts[2]),
        district: cluster.district,
        volume: cluster.complaint_count,
        max_risk: cluster.risk_score,
        cluster_id: cluster.id,
        title: cluster.title,
      };
    })
    .filter((x): x is MapCell => x !== null);

  async function submitDecision(
    hypId: string,
    decision: "accepted" | "edited" | "rejected"
  ) {
    setSavingHypId(hypId);
    try {
      await fetch(`/api/hypotheses/${hypId}/decision`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          decision,
          note: notes[hypId] || "",
          edited_label: decision === "edited" ? editingLabel[hypId] : undefined,
        }),
      });
      await loadDetail();
    } finally {
      setSavingHypId(null);
    }
  }

  async function handleCreateIntervention() {
    if (!acceptedHyp) return;
    setCreatingInt(true);
    try {
      const actionText =
        interventionAction.trim() ||
        `Field verification & corrective action for: ${acceptedHyp.label}`;
      const res = await fetch("/api/interventions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cluster_id: cluster.id,
          hypothesis_id: acceptedHyp.id,
          action: actionText,
          owner_unit: responsible_chain.field_unit,
          priority: cluster.risk_score >= 65 ? "high" : "medium",
        }),
      });
      if (res.ok) {
        router.push("/interventions");
      }
    } finally {
      setCreatingInt(false);
    }
  }

  function jumpToComplaint(cid: string) {
    setHighlightedId(cid);
    const el = document.getElementById(`cmp-${cid}`);
    if (el) el.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  return (
    <div className="space-y-6">
      {/* 1. Header Stats */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs font-mono text-[#F97316] font-semibold">
              {cluster.id} • {cluster.district} • {cluster.category}
            </div>
            <h2 className="text-lg font-bold text-[#1F2937] mt-0.5">{cluster.title}</h2>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() =>
                openAssistant(
                  `Explain cluster ${cluster.id}, its root causes, and recommend corrective actions.`
                )
              }
              className="px-3 py-1.5 text-xs font-medium rounded-lg border border-[#E7E5E4] bg-[#FFF7F0] text-[#D97732] hover:bg-[#FEF0E3]"
            >
              Ask GRIP AI about {cluster.id}
            </button>
            <StatusBadge status={cluster.status} />
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3 pt-2 border-t border-slate-100 text-xs">
          <div>
            <div className="text-[#64748B]">Total</div>
            <div className="text-base font-bold">{cluster.complaint_count}</div>
          </div>
          <div>
            <div className="text-[#64748B]">Unique</div>
            <div className="text-base font-bold">{cluster.unique_count}</div>
          </div>
          <div>
            <div className="text-[#64748B]">Reopened</div>
            <div className="text-base font-bold">{cluster.reopened_count}</div>
          </div>
          <div>
            <div className="text-[#64748B]">Repeat &le;30d</div>
            <div className="text-base font-bold">{cluster.repeat_after_closure_count}</div>
          </div>
          <div>
            <div className="text-[#64748B]">Duration</div>
            <div className="text-base font-bold">{cluster.risk_breakdown.duration_days}d</div>
          </div>
          <div>
            <div className="text-[#64748B]">Last Reported</div>
            <div className="text-sm font-semibold">{cluster.last_seen.slice(0, 10)}</div>
          </div>
          <div>
            <div className="text-[#64748B]">Risk Score</div>
            <div className="text-base font-bold text-[#DC2626]">{cluster.risk_score}</div>
          </div>
        </div>

        <div className="text-[11px] text-[#64748B] bg-[#FFF7ED] rounded-lg px-3 py-2 border border-orange-200">
          <strong className="text-[#C2410C]">Why this risk score:</strong> Volume (
          {cluster.risk_breakdown.volume}) + Reopen rate ({cluster.risk_breakdown.reopen_rate}) +
          Repeat-after-closure ({cluster.risk_breakdown.repeat_after_closure}) + Recency (
          {cluster.risk_breakdown.recency}) + Duration ({cluster.risk_breakdown.duration})
        </div>
      </div>

      {/* 2. Map + 4. Grouping Rationale + 5. Resolution Quality */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5">
          <h3 className="text-sm font-semibold text-[#1F2937] mb-3">
            {t.clusterGridCells}
          </h3>
          <GridMap cells={mapCells} height={220} />
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[#1F2937]">{t.whyGrouped}</h3>
          <ul className="text-xs space-y-2 text-[#64748B]">
            <li>
              <strong className="text-[#1F2937]">Category match:</strong>{" "}
              {grouping_rationale.category}
            </li>
            <li>
              <strong className="text-[#1F2937]">Grid cells:</strong>{" "}
              {grouping_rationale.grid_cell_ids.join(", ")} (
              {grouping_rationale.matching_radius_km} km radius)
            </li>
            <li>
              <strong className="text-[#1F2937]">Time window:</strong> Within{" "}
              {grouping_rationale.repeat_window_days} days
            </li>
            <li>
              <strong className="text-[#1F2937]">Similarity threshold:</strong> Cosine &ge;{" "}
              {grouping_rationale.similarity_threshold}
            </li>
          </ul>
          <div className="p-2.5 rounded-lg bg-[#FFF7ED] border border-orange-200 text-[11px] text-[#C2410C] flex items-start gap-1.5">
            <Info className="h-3.5 w-3.5 shrink-0 mt-0.5 text-[#F97316]" aria-hidden="true" />
            <span>
              <strong>Duplicate vs Recurring:</strong> Duplicates are the same incident reported
              within 48h ({cluster.complaint_count - cluster.unique_count} detected); recurring
              complaints are continuing service failures ({cluster.unique_count} unique). All
              original records are preserved.
            </span>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[#1F2937]">Resolution Quality</h3>
            {resolution_quality.closed_not_solved_flag && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-red-50 text-[#DC2626] border border-red-200">
                <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                closed &ne; solved
              </span>
            )}
          </div>
          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-[#64748B]">Reopen rate</div>
              <div className="text-base font-bold">{resolution_quality.reopen_rate_pct}%</div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-[#64748B]">Repeat &le;30d</div>
              <div className="text-base font-bold">
                {resolution_quality.repeat_after_closure_pct}%
              </div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-[#64748B]">Generic closures</div>
              <div className="text-base font-bold">{resolution_quality.generic_closure_pct}%</div>
            </div>
            <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200">
              <div className="text-[#64748B]">Median close time</div>
              <div className="text-base font-bold">{resolution_quality.median_close_days}d</div>
            </div>
          </div>
        </div>
      </div>

      {/* 6. Hypothesis Review Loop */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-[#1F2937]">
            AI-Generated Root-Cause Hypotheses (Officer Approval Required)
          </h3>
          <HypothesisChip />
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {hypotheses.map((h) => (
            <div
              key={h.id}
              className="rounded-xl border border-slate-200 p-4 space-y-3 bg-[#F8FAFC]"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="font-semibold text-sm text-[#1F2937]">{h.label}</div>
                <StatusBadge status={h.officer_decision} />
              </div>

              <p className="text-xs text-slate-700">
                {lang === "hi" ? h.summary_hi : h.summary_en}
              </p>

              <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
                <span className="font-semibold text-[#C2410C]">
                  Supported by {h.supporting_count} of {h.total_count} complaints
                </span>
                {h.evidence_tags.map((tag) => (
                  <span
                    key={tag}
                    className="px-2 py-0.5 rounded bg-white border border-slate-200 text-[#64748B]"
                  >
                    {tag}
                  </span>
                ))}
              </div>

              <div className="flex flex-wrap gap-1.5 items-center text-[11px]">
                <span className="text-[#64748B]">Cited:</span>
                {h.cited_complaint_ids.slice(0, 8).map((cid) => (
                  <button
                    key={cid}
                    type="button"
                    onClick={() => jumpToComplaint(cid)}
                    className="px-1.5 py-0.5 rounded bg-[#FFF7ED] text-[#C2410C] border border-orange-200 font-mono hover:bg-orange-100"
                  >
                    {cid}
                  </button>
                ))}
              </div>

              <ul className="text-xs text-slate-700 space-y-1 bg-white p-2.5 rounded-lg border border-slate-200">
                {h.verify_checklist.map((item, idx) => (
                  <li key={idx}>• {item}</li>
                ))}
              </ul>

              <input
                type="text"
                aria-label={`Edit hypothesis title for ${h.id}`}
                placeholder="Optional edited hypothesis label..."
                value={editingLabel[h.id] ?? ""}
                onChange={(e) =>
                  setEditingLabel((prev) => ({ ...prev, [h.id]: e.target.value }))
                }
                className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
              />
              <input
                type="text"
                aria-label={`Officer note for ${h.id}`}
                placeholder="Officer verification note (logged to audit_log)..."
                value={notes[h.id] ?? h.officer_note ?? ""}
                onChange={(e) =>
                  setNotes((prev) => ({ ...prev, [h.id]: e.target.value }))
                }
                className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-lg bg-white"
              />

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={savingHypId === h.id}
                  onClick={() => submitDecision(h.id, "accepted")}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#16A34A] text-white hover:bg-green-700"
                >
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  Accept
                </button>
                <button
                  type="button"
                  disabled={savingHypId === h.id}
                  onClick={() => submitDecision(h.id, "edited")}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#F97316] text-white hover:bg-[#C2410C]"
                >
                  <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
                  Edit &amp; Accept
                </button>
                <button
                  type="button"
                  disabled={savingHypId === h.id}
                  onClick={() => submitDecision(h.id, "rejected")}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-100"
                >
                  <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
                  Reject
                </button>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 7. Responsible Unit Chain + 9. Create Intervention */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-3">
          <div className="flex items-center gap-2">
            <Building2 className="h-4 w-4 text-[#F97316]" aria-hidden="true" />
            <h3 className="text-sm font-semibold text-[#1F2937]">
              Responsible Unit Chain (No Individual Scores)
            </h3>
          </div>
          <div className="text-xs text-slate-700 space-y-1.5">
            <div>
              <strong>Department:</strong> {responsible_chain.department}
            </div>
            <div>
              <strong>District Office:</strong> {responsible_chain.zone_office}
            </div>
            <div>
              <strong>Field Unit:</strong> {responsible_chain.field_unit}
            </div>
            <div>
              <strong>Escalation Path:</strong>{" "}
              {responsible_chain.escalation_path.join(" → ")}
            </div>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-3">
          <h3 className="text-sm font-semibold text-[#1F2937]">
            Create Corrective Intervention
          </h3>
          <p className="text-xs text-[#64748B]">
            Enabled only after an officer accepts or edits at least one AI-generated hypothesis.
          </p>
          <input
            type="text"
            aria-label="Corrective intervention action"
            placeholder="Corrective action (e.g., Restore Mon/Thu backup compactor beat)..."
            value={interventionAction}
            onChange={(e) => setInterventionAction(e.target.value)}
            className="w-full px-3 py-2 text-xs border border-slate-200 rounded-lg"
          />
          <button
            type="button"
            disabled={!acceptedHyp || creatingInt}
            onClick={handleCreateIntervention}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-[#F97316] text-white hover:bg-[#C2410C] disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <PlusCircle className="h-4 w-4" aria-hidden="true" />
            <span>Create Intervention</span>
          </button>
        </div>
      </div>

      {/* 3. Complaint Timeline */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-3">
        <h3 className="text-sm font-semibold text-[#1F2937]">
          Complaint Timeline ({complaints.length} redacted complaints)
        </h3>
        <div className="space-y-2 max-h-96 overflow-y-auto">
          {complaints.slice(0, 60).map((c) => (
            <div
              key={c.id}
              id={`cmp-${c.id}`}
              className={`p-3 rounded-lg border text-xs transition-colors ${
                highlightedId === c.id
                  ? "border-[#F97316] bg-[#FFF7ED]"
                  : "border-slate-200 bg-[#F8FAFC]"
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
                <span className="font-mono font-semibold text-[#F97316]">
                  {c.id} • {c.language} • {c.grid_cell_id}
                  {c.is_duplicate ? " • DUPLICATE" : ""}
                </span>
                <div className="flex items-center gap-2">
                  <span className="text-[#64748B]">{c.created_at.slice(0, 10)}</span>
                  <StatusBadge status={c.status} />
                </div>
              </div>
              <p className="text-[#1F2937]">{c.text_redacted}</p>
              <div className="mt-1 text-[11px] text-[#64748B] flex flex-wrap gap-3">
                <span>Reopened: {c.reopened_count}</span>
                {c.repeat_after_closure && (
                  <span className="text-[#DC2626] font-medium">
                    Repeat &le;30d after closure
                  </span>
                )}
                {c.closure_remark && (
                  <span>Closure remark: &ldquo;{c.closure_remark}&rdquo;</span>
                )}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
