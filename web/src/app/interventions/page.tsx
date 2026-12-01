"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  CheckCircle2,
  MessageSquarePlus,
  RotateCcw,
  Upload,
  X,
} from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { useAppShell } from "@/components/AppShell";
import { DICT } from "@/lib/i18n";

type StatusCol = "Proposed" | "Approved" | "In Progress" | "Monitoring" | "Closed";
const COLUMNS: StatusCol[] = [
  "Proposed",
  "Approved",
  "In Progress",
  "Monitoring",
  "Closed",
];

const STAGE_LABEL_HI: Record<StatusCol, string> = {
  Proposed: "प्रस्तावित",
  Approved: "स्वीकृत",
  "In Progress": "प्रगति पर",
  Monitoring: "निगरानी में",
  Closed: "बंद",
};

const STAGE_PROGRESS: Record<StatusCol, number> = {
  Proposed: 20,
  Approved: 40,
  "In Progress": 60,
  Monitoring: 80,
  Closed: 100,
};

interface InterventionItem {
  id: string;
  cluster_id: string;
  hypothesis_id: string | null;
  action: string;
  owner_unit: string;
  priority: string;
  due_date: string | null;
  status: StatusCol;
  created_at: string;
  monitoring_start: string | null;
  outcome: string | null;
  cluster: { id: string; title: string; category: string; district: string } | null;
  hypothesis: { id: string; label: string } | null;
  work_logs: Array<{ id: number; note: string; created_at: string }>;
}

export default function InterventionsPage() {
  const { lang } = useAppShell();
  const t = DICT[lang];
  const [items, setItems] = useState<InterventionItem[]>([]);
  const [selected, setSelected] = useState<InterventionItem | null>(null);
  const [workNote, setWorkNote] = useState("");
  const [evidenceLabel, setEvidenceLabel] = useState("");
  const [loading, setLoading] = useState(true);

  async function loadItems() {
    await Promise.resolve();
    setLoading(true);
    try {
      const res = await fetch("/api/interventions");
      const data = await res.json();
      const list: InterventionItem[] = data.interventions || [];
      setItems(list);
      if (selected) {
        setSelected(list.find((x) => x.id === selected.id) || null);
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void Promise.resolve().then(() => loadItems());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function moveStatus(id: string, status: StatusCol) {
    await fetch(`/api/interventions/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status }),
    });
    await loadItems();
  }

  async function reopenIntervention(id: string) {
    await fetch(`/api/interventions/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ reopen: true }),
    });
    await loadItems();
  }

  async function handleAddNote(id: string, prefix = "") {
    const note = prefix ? `${prefix}: ${workNote}` : workNote;
    if (!note.trim()) return;
    await fetch(`/api/interventions/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ work_note: note }),
    });
    setWorkNote("");
    setEvidenceLabel("");
    await loadItems();
  }

  if (loading && items.length === 0) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-[#737373]">
        Loading interventions...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Stage Summary Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        {COLUMNS.map((col) => {
          const count = items.filter((i) => i.status === col).length;
          return (
            <div
              key={col}
              className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-xs flex items-center justify-between"
            >
              <div>
                <div className="text-[11px] text-[#737373]">
                  {lang === "hi" ? STAGE_LABEL_HI[col] : col}
                </div>
                <div className="text-xl font-bold text-[#252525]">{count}</div>
              </div>
              <div className="w-12 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                <div
                  className="h-full bg-[#D97732]"
                  style={{ width: `${STAGE_PROGRESS[col]}%` }}
                />
              </div>
            </div>
          );
        })}
      </div>

      {/* Interactive 5-Stage Kanban */}
      <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4">
        {COLUMNS.map((col) => {
          const colItems = items.filter((i) => i.status === col);
          return (
            <div
              key={col}
              className="bg-slate-100/80 rounded-xl border border-slate-200 p-3 flex flex-col gap-3 min-h-[420px]"
            >
              <div className="flex items-center justify-between px-1">
                <StatusBadge status={col} />
                <span className="text-xs font-semibold text-[#737373]">
                  {colItems.length}
                </span>
              </div>

              {colItems.length === 0 ? (
                <div className="text-xs text-slate-400 text-center py-8">
                  {lang === "hi" ? "कोई कार्य नहीं" : "No items"}
                </div>
              ) : (
                colItems.map((item) => (
                  <div
                    key={item.id}
                    onClick={() => setSelected(item)}
                    className="bg-white rounded-xl border border-slate-200 p-3.5 shadow-xs space-y-2 cursor-pointer hover:border-[#D97732] transition-colors"
                  >
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="font-mono font-semibold text-[#D97732]">
                        {item.id}
                      </span>
                      <span className="text-[#737373] uppercase">{item.priority}</span>
                    </div>
                    <div className="text-xs font-medium text-[#252525] line-clamp-2">
                      {item.action}
                    </div>
                    <div className="text-[11px] text-[#737373]">
                      {item.cluster?.category || "Urban"} • {item.owner_unit}
                    </div>
                    <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-[#D97732]"
                        style={{ width: `${STAGE_PROGRESS[item.status]}%` }}
                      />
                    </div>
                    {item.due_date && (
                      <div className="text-[11px] text-[#737373]">
                        {lang === "hi" ? "नियत तिथि:" : "Due:"} {item.due_date}
                      </div>
                    )}
                    {item.monitoring_start && (
                      <div className="text-[11px] font-medium text-[#16A34A]">
                        {lang === "hi"
                          ? "28-दिवसीय पुनरावृत्ति निगरानी सक्रिय"
                          : "28d recurrence watch active"}
                      </div>
                    )}
                    {item.outcome && (
                      <div className="text-[11px] font-semibold text-[#252525] bg-[#FFF7F0] p-1.5 rounded border border-orange-200">
                        {item.outcome}
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          );
        })}
      </div>

      {/* Intervention Detail Drawer */}
      {selected && (
        <div
          className="fixed inset-0 z-50 flex justify-end bg-slate-900/35"
          role="dialog"
          aria-modal="true"
          aria-label="Intervention details"
        >
          <div className="w-full max-w-lg bg-white h-full border-l border-slate-200 p-6 overflow-y-auto space-y-5">
            <div className="flex items-center justify-between border-b border-slate-200 pb-3">
              <div>
                <div className="font-mono text-xs text-[#D97732] font-semibold">
                  {selected.id}
                </div>
                <h2 className="text-base font-bold text-[#252525]">
                  Intervention Details
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                aria-label="Close drawer"
                className="p-1 rounded-lg hover:bg-slate-100"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div>
                <span className="text-[#737373]">Cluster:</span>{" "}
                <Link
                  href={`/clusters/${selected.cluster_id}`}
                  className="text-[#D97732] font-medium hover:underline"
                >
                  {selected.cluster_id} — {selected.cluster?.title}
                </Link>
              </div>
              {selected.hypothesis && (
                <div>
                  <span className="text-[#737373]">Approved Hypothesis:</span>{" "}
                  <strong>{selected.hypothesis.label}</strong>
                </div>
              )}
              <div>
                <span className="text-[#737373]">Corrective Action:</span>{" "}
                <p className="mt-1 text-sm font-medium text-[#252525]">{selected.action}</p>
              </div>
              <div>
                <span className="text-[#737373]">Owner Unit:</span> {selected.owner_unit}
              </div>
              <div>
                <span className="text-[#737373]">Status:</span>{" "}
                <StatusBadge status={selected.status} />
              </div>
              {selected.outcome && (
                <div className="p-2.5 rounded-lg bg-[#FFF7F0] border border-orange-200 font-medium text-[#D97732]">
                  Verification Outcome: {selected.outcome}
                </div>
              )}
            </div>

            {/* Stage transitions */}
            <div className="space-y-2 pt-3 border-t border-slate-200">
              <div className="text-xs font-semibold text-[#737373]">
                {lang === "hi" ? "चरण बदलें" : "Move Stage"}
              </div>
              <div className="flex flex-wrap gap-2">
                {selected.status === "Proposed" && (
                  <button
                    type="button"
                    onClick={() => moveStatus(selected.id, "Approved")}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#D97732] text-white hover:bg-[#B85F22]"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                    {t.approveAssign}
                  </button>
                )}
                {selected.status === "Closed" && (
                  <button
                    type="button"
                    onClick={() => reopenIntervention(selected.id)}
                    className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#DC2626] text-white hover:bg-red-700"
                  >
                    <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                    {t.reopenBtn}
                  </button>
                )}
                {COLUMNS.filter((c) => c !== selected.status).map((c) => (
                  <button
                    key={c}
                    type="button"
                    onClick={() => moveStatus(selected.id, c)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium rounded-lg border border-slate-200 hover:bg-[#FFF7F0]"
                  >
                    <ArrowRight className="h-3 w-3" aria-hidden="true" />
                    {c}
                  </button>
                ))}
              </div>
            </div>

            {/* Resolution Evidence Upload + Work Log */}
            <div className="space-y-3 pt-3 border-t border-slate-200">
              <div className="text-xs font-semibold text-[#737373]">
                Work Log &amp; Resolution Evidence
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  aria-label="Add work log note"
                  placeholder="Add field verification note or evidence summary..."
                  value={workNote}
                  onChange={(e) => setWorkNote(e.target.value)}
                  className="flex-1 px-3 py-1.5 text-xs border border-slate-200 rounded-lg"
                />
                <button
                  type="button"
                  onClick={() => handleAddNote(selected.id)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#D97732] text-white hover:bg-[#D97732]"
                >
                  <MessageSquarePlus className="h-3.5 w-3.5" aria-hidden="true" />
                  Add
                </button>
              </div>

              <div className="flex items-center gap-2">
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-orange-200 bg-[#FFF7F0] text-[#D97732] cursor-pointer hover:bg-orange-100">
                  <Upload className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Attach Field Evidence (Photo/PDF)</span>
                  <input
                    type="file"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        setEvidenceLabel(f.name);
                        setWorkNote(`Field evidence attached: ${f.name}`);
                      }
                    }}
                  />
                </label>
                {evidenceLabel && (
                  <span className="text-[11px] text-[#16A34A] font-medium">
                    Ready: {evidenceLabel} (click Add)
                  </span>
                )}
              </div>

              <div className="space-y-2">
                {selected.work_logs.length === 0 ? (
                  <div className="text-xs text-slate-400">No work log notes yet.</div>
                ) : (
                  selected.work_logs.map((w) => (
                    <div
                      key={w.id}
                      className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-xs"
                    >
                      <div>{w.note}</div>
                      <div className="text-[10px] text-slate-400 mt-1">
                        {w.created_at.slice(0, 19).replace("T", " ")}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
