"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Activity,
  XCircle,
  Sparkles,
} from "lucide-react";

export function StatusBadge({ status }: { status: string }) {
  const norm = status.toLowerCase();
  if (norm === "emerging" || norm === "critical") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-red-50 text-[#DC2626] border border-red-200">
        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{status}</span>
      </span>
    );
  }
  if (
    norm === "active" ||
    norm === "in progress" ||
    norm === "monitoring" ||
    norm === "pending" ||
    norm === "pending review" ||
    norm === "suggested"
  ) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-amber-50 text-[#D97706] border border-amber-200">
        <Activity className="h-3.5 w-3.5 text-[#F59E0B]" aria-hidden="true" />
        <span>{status}</span>
      </span>
    );
  }
  if (
    norm === "accepted" ||
    norm === "approved" ||
    norm === "closed" ||
    norm === "effective" ||
    norm === "verified"
  ) {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-green-50 text-[#16A34A] border border-green-200">
        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{status}</span>
      </span>
    );
  }
  if (norm === "rejected" || norm === "reopened") {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-slate-100 text-slate-700 border border-slate-300">
        <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
        <span>{status}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-[#FFF7F0] text-[#D97732] border border-[#E7E5E4]">
      <Clock className="h-3.5 w-3.5 text-[#D97732]" aria-hidden="true" />
      <span>{status}</span>
    </span>
  );
}

export function HypothesisChip({ label = "AI Hypothesis — suggestion only" }: { label?: string }) {
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-xs font-medium bg-[#FFF7F0] text-[#D97732] border border-[#F5D0B5]">
      <Sparkles className="h-3 w-3 text-[#D97732]" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}
