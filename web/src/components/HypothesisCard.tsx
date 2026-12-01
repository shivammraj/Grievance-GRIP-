"use client";

import { useState } from "react";
import { CheckCircle2, Edit3, XCircle } from "lucide-react";
import { HypothesisChip, StatusBadge } from "@/components/StatusBadge";

export interface HypothesisCardItem {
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
}

/**
 * Displays an AI-generated root-cause hypothesis with evidence citation
 * and officer Accept / Edit & Accept / Reject controls.
 */
export function HypothesisCard({
  hypothesis,
  saving,
  onDecision,
  onSelectCitation,
}: {
  hypothesis: HypothesisCardItem;
  saving: boolean;
  onDecision: (
    hypothesisId: string,
    decision: "accepted" | "edited" | "rejected",
    editedLabel?: string
  ) => void;
  onSelectCitation?: (complaintId: string) => void;
}) {
  const [editedLabel, setEditedLabel] = useState(hypothesis.label);

  return (
    <article
      aria-label={`Hypothesis ${hypothesis.id}`}
      className="rounded-xl border border-[#E7E5E4] bg-white p-4 space-y-3"
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <HypothesisChip label="Hypothesis — suggestion only" />
          <span className="text-xs font-medium text-[#525252]">
            supported by {hypothesis.supporting_count} of {hypothesis.total_count} complaints
          </span>
        </div>
        <StatusBadge status={hypothesis.officer_decision} />
      </div>

      <h3 className="text-sm font-semibold text-[#252525]">{hypothesis.label}</h3>
      <p className="text-xs text-[#404040] leading-relaxed">{hypothesis.summary_en}</p>
      {hypothesis.summary_hi && (
        <p lang="hi" className="text-xs text-[#525252] leading-relaxed">
          {hypothesis.summary_hi}
        </p>
      )}

      {hypothesis.cited_complaint_ids.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] text-[#525252]">Evidence citations:</span>
          {hypothesis.cited_complaint_ids.slice(0, 6).map((cid) => (
            <button
              key={cid}
              type="button"
              onClick={() => onSelectCitation?.(cid)}
              className="px-2 py-0.5 min-h-6 rounded bg-[#FFF7F0] border border-[#F5D0B5] text-[#B45309] font-mono text-[11px] hover:bg-[#FEF0E3] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C2410C]"
            >
              {cid}
            </button>
          ))}
        </div>
      )}

      <div className="pt-2 border-t border-[#E7E5E4] space-y-2">
        <label className="block text-xs text-[#525252]">
          <span className="sr-only">Edit hypothesis label for {hypothesis.id}</span>
          <input
            type="text"
            value={editedLabel}
            onChange={(e) => setEditedLabel(e.target.value)}
            aria-label={`Edit hypothesis label for ${hypothesis.id}`}
            className="w-full px-2.5 py-1.5 min-h-7 text-xs border border-[#E7E5E4] rounded-lg bg-[#FAFAF9] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C2410C]"
          />
        </label>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={saving}
            onClick={() => onDecision(hypothesis.id, "accepted")}
            className="inline-flex items-center gap-1 px-3 py-1.5 min-h-7 rounded-lg text-xs font-medium bg-[#15803D] text-white hover:bg-green-800 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C2410C]"
          >
            <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Accept</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => onDecision(hypothesis.id, "edited", editedLabel)}
            className="inline-flex items-center gap-1 px-3 py-1.5 min-h-7 rounded-lg text-xs font-medium border border-[#E7E5E4] bg-white text-[#252525] hover:bg-[#FFF7F0] disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C2410C]"
          >
            <Edit3 className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Edit &amp; Accept</span>
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => onDecision(hypothesis.id, "rejected")}
            className="inline-flex items-center gap-1 px-3 py-1.5 min-h-7 rounded-lg text-xs font-medium border border-red-200 bg-red-50 text-[#B91C1C] hover:bg-red-100 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C2410C]"
          >
            <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Reject</span>
          </button>
        </div>
      </div>
    </article>
  );
}
