"use client";

import { AlertTriangle, CheckCircle2, ShieldAlert } from "lucide-react";
import { RISK_BANDS } from "@/lib/constants";

/**
 * Accessible risk badge pairing colour, icon, and numeric/text label.
 */
export function RiskBadge({ score }: { score: number }) {
  if (score >= RISK_BANDS.highMin) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-red-50 text-[#B91C1C] border border-red-200">
        <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
        <span>High ({score.toFixed(1)})</span>
      </span>
    );
  }
  if (score >= RISK_BANDS.mediumMin) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-amber-50 text-[#B45309] border border-amber-200">
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
        <span>Medium ({score.toFixed(1)})</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-semibold bg-green-50 text-[#15803D] border border-green-200">
      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
      <span>Lower ({score.toFixed(1)})</span>
    </span>
  );
}
