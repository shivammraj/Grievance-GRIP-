"use client";

import { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { escapeCsvCell } from "@/lib/csv";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from "recharts";
import {
  Download,
  ExternalLink,
  Search,
  LayoutGrid,
  Table as TableIcon,
  Info,
  TrendingUp,
} from "lucide-react";
import { useAppShell } from "@/components/AppShell";
import { HypothesisChip, StatusBadge } from "@/components/StatusBadge";
import { DICT } from "@/lib/i18n";

interface ClusterRow {
  id: string;
  title: string;
  category: string;
  district: string;
  ward_label: string;
  complaint_count: number;
  unique_count: number;
  first_seen: string;
  last_seen: string;
  reopen_rate: number;
  risk_score: number;
  needs_review: boolean;
  risk_breakdown: {
    volume: number;
    reopen_rate: number;
    repeat_after_closure: number;
    recency: number;
    duration: number;
  };
  status: string;
  top_hypothesis: {
    label: string;
    summary_en: string;
    summary_hi: string;
    supporting_count: number;
    total_count: number;
    officer_decision: string;
  } | null;
}

const SERVICE_LABEL: Record<string, string> = {
  Garbage: "Sanitation",
  Water: "Water Supply",
  Drainage: "Drainage",
  Streetlight: "Street Lighting",
};

function RepeatIntelligenceContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    district: globalDistrict,
    service: globalService,
    search: globalSearch,
    setSearch,
    lang,
  } = useAppShell();
  const t = DICT[lang];

  const [category, setCategory] = useState(searchParams.get("category") || "all");
  const [risk, setRisk] = useState(searchParams.get("risk") || "all");
  const [status, setStatus] = useState(searchParams.get("status") || "all");
  const review = searchParams.get("review") || "all";
  const [localSearch, setLocalSearch] = useState<string | null>(null);
  const effectiveSearch = localSearch ?? globalSearch;
  const [viewMode, setViewMode] = useState<"cards" | "table">("cards");
  const [page, setPage] = useState(1);
  const pageSize = 9;

  const [clusters, setClusters] = useState<ClusterRow[]>([]);
  const [summary, setSummary] = useState({
    total_clusters: 0,
    emerging_patterns: 0,
    recurring_incidents: 0,
    requiring_review: 0,
  });
  const [trend, setTrend] = useState<Array<{ date: string; count: number }>>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const qs = new URLSearchParams();
    if (category !== "all") qs.set("category", category);
    if (risk !== "all") qs.set("risk", risk);
    if (status !== "all") qs.set("status", status);
    if (review !== "all") qs.set("review", review);
    const nextUrl = qs.toString()
      ? `/repeat-intelligence?${qs.toString()}`
      : "/repeat-intelligence";
    router.replace(nextUrl, { scroll: false });
  }, [category, risk, status, review, router]);

  useEffect(() => {
    let cancelled = false;
    const effectiveCategory = category !== "all" ? category : globalService;
    const qs = new URLSearchParams({
      district: globalDistrict,
      category: effectiveCategory,
      risk,
      status,
      review,
      search: effectiveSearch,
    });
    Promise.resolve()
      .then(() => {
        if (!cancelled) setLoading(true);
        return fetch(`/api/clusters?${qs.toString()}`);
      })
      .then((r) => r.json())
      .then((d) => {
        if (cancelled) return;
        setClusters(d.clusters || []);
        if (d.summary) setSummary(d.summary);
        setTrend(d.trend || []);
        setPage(1);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [globalDistrict, globalService, category, risk, status, review, effectiveSearch]);

  const sorted = useMemo(
    () => [...clusters].sort((a, b) => b.risk_score - a.risk_score),
    [clusters]
  );

  const paged = sorted.slice((page - 1) * pageSize, page * pageSize);
  const totalPages = Math.max(1, Math.ceil(sorted.length / pageSize));

  function exportCsv() {
    const headers = [
      "id",
      "title",
      "district",
      "category",
      "complaint_count",
      "unique_count",
      "reopen_rate",
      "risk_score",
      "status",
    ];
    const rows = sorted.map((c) =>
      [
        c.id,
        c.title,
        c.district,
        c.category,
        c.complaint_count,
        c.unique_count,
        c.reopen_rate,
        c.risk_score,
        c.status,
      ]
        .map(escapeCsvCell)
        .join(",")
    );
    const blob = new Blob([[headers.join(","), ...rows].join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "grip-clusters.csv";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="space-y-6">
      {/* Top 4 Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-[#E7E5E4] p-4 shadow-xs">
          <div className="text-xs text-[#525252]">{t.totalClusters}</div>
          <div className="text-2xl font-bold text-[#252525] mt-1">{summary.total_clusters}</div>
        </div>
        <div className="bg-white rounded-xl border border-[#E7E5E4] p-4 shadow-xs">
          <div className="text-xs text-[#525252]">{t.newPatterns}</div>
          <div className="text-2xl font-bold text-[#B91C1C] mt-1">{summary.emerging_patterns}</div>
        </div>
        <div className="bg-white rounded-xl border border-[#E7E5E4] p-4 shadow-xs">
          <div className="text-xs text-[#525252]">{t.recurringIncidents}</div>
          <div className="text-2xl font-bold text-[#C2410C] mt-1">
            {summary.recurring_incidents}
          </div>
        </div>
        <div className="bg-white rounded-xl border border-[#E7E5E4] p-4 shadow-xs">
          <div className="text-xs text-[#525252]">{t.requiringReview}</div>
          <div className="text-2xl font-bold text-[#B45309] mt-1">{summary.requiring_review}</div>
        </div>
      </div>

      {/* Explainer + Search Cluster */}
      <div className="bg-[#FFF7F0] rounded-xl border border-[#E7E5E4] p-4 space-y-3">
        <div className="flex items-start gap-2 text-xs text-[#252525]">
          <Info className="h-4 w-4 text-[#C2410C] shrink-0 mt-0.5" aria-hidden="true" />
          <span>{t.clusterExplainer}</span>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <div className="relative flex-1 min-w-[240px]">
            <Search
              className="h-4 w-4 text-slate-600 absolute left-3 top-1/2 -translate-y-1/2"
              aria-hidden="true"
            />
            <input
              type="search"
              aria-label="Search clusters by ID, complaint ID, ward, description, or district"
              value={effectiveSearch}
              onChange={(e) => {
                setLocalSearch(e.target.value);
                setSearch(e.target.value);
              }}
              placeholder="Search Cluster ID (CL-001), Complaint ID (CMP-00012), Ward 12, Bhopal, garbage..."
              className="w-full pl-9 pr-3 py-2 text-xs border border-orange-200 rounded-lg bg-white focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C2410C]"
            />
          </div>

          <select
            aria-label="Filter by category"
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">{t.allCategories}</option>
            <option value="Garbage">{t.svcGarbage}</option>
            <option value="Water">{t.svcWater}</option>
            <option value="Drainage">{t.svcDrainage}</option>
            <option value="Streetlight">{t.svcStreetlight}</option>
          </select>

          <select
            aria-label="Filter by risk level"
            value={risk}
            onChange={(e) => setRisk(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">{t.allRiskLevels}</option>
            <option value="critical">Critical (&ge;65)</option>
            <option value="warning">Medium (40–64)</option>
            <option value="normal">Lower (&lt;40)</option>
          </select>

          <select
            aria-label="Filter by status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
            className="px-3 py-2 text-xs border border-slate-200 rounded-lg bg-white"
          >
            <option value="all">{t.allStatuses}</option>
            <option value="active">Active</option>
            <option value="emerging">Emerging</option>
          </select>

          <div className="flex items-center gap-1 bg-white border border-slate-200 rounded-lg p-0.5">
            <button
              type="button"
              onClick={() => setViewMode("cards")}
              className={`p-1.5 rounded ${
                viewMode === "cards" ? "bg-[#C2410C] text-white" : "text-slate-600"
              }`}
              aria-label="Card view"
            >
              <LayoutGrid className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setViewMode("table")}
              className={`p-1.5 rounded ${
                viewMode === "table" ? "bg-[#C2410C] text-white" : "text-slate-600"
              }`}
              aria-label="Table view"
            >
              <TableIcon className="h-3.5 w-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 bg-white hover:bg-slate-50"
          >
            <Download className="h-3.5 w-3.5 text-[#C2410C]" aria-hidden="true" />
            <span>CSV ({sorted.length})</span>
          </button>
        </div>
      </div>

      {/* Recurrence Trend */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-[#252525]">{t.recurrenceTrend}</h2>
          <span className="text-xs text-[#525252]">{sorted.length} matching clusters</span>
        </div>
        <div className="h-40">
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={trend}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="date" tick={{ fontSize: 11 }} minTickGap={20} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Area
                type="monotone"
                dataKey="count"
                stroke="#D97732"
                fill="#D97732"
                fillOpacity={0.18}
              />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Visual Incident Cards or Table */}
      {loading ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-[#525252]">
          Loading clusters...
        </div>
      ) : paged.length === 0 ? (
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-[#525252]">
          No repeat clusters match your search or filters.
        </div>
      ) : viewMode === "cards" ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {paged.map((cl) => (
            <div
              key={cl.id}
              className="bg-white rounded-xl border border-slate-200 p-5 shadow-xs hover:border-[#C2410C] transition-all flex flex-col justify-between space-y-4"
            >
              <div className="space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-xs font-bold text-[#C2410C]">{cl.id}</span>
                  <StatusBadge status={cl.risk_score >= 65 ? "Critical" : cl.status} />
                </div>

                <div>
                  <h3 className="text-sm font-semibold text-[#252525] line-clamp-2">{cl.title}</h3>
                  <div className="text-xs text-[#525252] mt-0.5">
                    {cl.ward_label}, {cl.district}
                  </div>
                </div>

                <div className="flex items-center gap-3 text-xs font-medium text-[#252525] bg-slate-50 rounded-lg px-3 py-2 border border-slate-200">
                  <span>
                    {cl.complaint_count} {lang === "hi" ? "संबंधित शिकायतें" : "Related Complaints"}
                  </span>
                  <span className="text-slate-300">|</span>
                  <span>
                    {cl.unique_count} {lang === "hi" ? "विशिष्ट नागरिक" : "Unique Citizens"}
                  </span>
                </div>

                <div className="flex items-center justify-between text-xs">
                  <span className="inline-flex items-center gap-1 text-[#525252]">
                    <TrendingUp className="h-3.5 w-3.5 text-[#C2410C]" aria-hidden="true" />
                    {lang === "hi" ? "पुनः खुलना:" : "Reopen:"}{" "}
                    <strong>{(cl.reopen_rate * 100).toFixed(0)}%</strong>
                  </span>
                  <span className="text-xs font-semibold text-[#252525]">
                    {lang === "hi" ? "जोखिम:" : "Risk:"} {cl.risk_score}
                  </span>
                </div>

                <div className="space-y-1">
                  <HypothesisChip
                    label={
                      lang === "hi" ? "संभावित कारण (AI परिकल्पना)" : "Probable cause (AI hypothesis)"
                    }
                  />
                  <p className="text-xs text-[#525252] line-clamp-2">
                    {lang === "hi"
                      ? cl.top_hypothesis?.summary_hi || cl.top_hypothesis?.label || "विश्लेषण लंबित"
                      : cl.top_hypothesis?.label || "Pending root-cause analysis"}
                  </p>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                <span className="text-[11px] font-medium text-[#525252]">
                  {lang === "hi" ? "विभाग:" : "Dept:"} {SERVICE_LABEL[cl.category] || cl.category}
                </span>
                <Link
                  href={`/clusters/${cl.id}`}
                  className="inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium rounded-lg bg-[#C2410C] text-white hover:bg-[#B85F22]"
                >
                  <span>{t.investigateCluster}</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <caption className="sr-only">Detected Repeat Complaint Clusters</caption>
            <thead className="border-b border-slate-200 text-[#525252]">
              <tr>
                <th scope="col" className="py-2 pr-3 font-medium">
                  Cluster ID
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  Issue &amp; Location
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  Complaints (Unique)
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  Reopen
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  Risk
                </th>
                <th scope="col" className="py-2 pr-3 font-medium">
                  Probable Cause (Hypothesis)
                </th>
                <th scope="col" className="py-2 font-medium">
                  Status
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {paged.map((cl) => (
                <tr
                  key={cl.id}
                  onClick={() => router.push(`/clusters/${cl.id}`)}
                  className="cursor-pointer hover:bg-[#FFF7F0]"
                >
                  <td className="py-2.5 pr-3 font-mono font-semibold text-[#C2410C]">{cl.id}</td>
                  <td className="py-2.5 pr-3">
                    <div className="font-medium text-[#252525] max-w-[220px] truncate">
                      {cl.title}
                    </div>
                    <div className="text-[11px] text-[#525252]">
                      {cl.ward_label}, {cl.district}
                    </div>
                  </td>
                  <td className="py-2.5 pr-3">
                    {cl.complaint_count} ({cl.unique_count})
                  </td>
                  <td className="py-2.5 pr-3">{(cl.reopen_rate * 100).toFixed(0)}%</td>
                  <td className="py-2.5 pr-3 font-semibold">{cl.risk_score}</td>
                  <td className="py-2.5 pr-3 max-w-[200px] truncate text-[#525252]">
                    {cl.top_hypothesis?.label || "—"}
                  </td>
                  <td className="py-2.5">
                    <StatusBadge status={cl.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination */}
      <div className="flex items-center justify-between text-xs text-[#525252]">
        <span>
          Page {page} of {totalPages} ({sorted.length} clusters)
        </span>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-40"
          >
            Prev
          </button>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white disabled:opacity-40"
          >
            Next
          </button>
        </div>
      </div>
    </div>
  );
}

export default function RepeatIntelligencePage() {
  return (
    <Suspense
      fallback={
        <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-sm text-[#525252]">
          Loading clusters...
        </div>
      }
    >
      <RepeatIntelligenceContent />
    </Suspense>
  );
}
