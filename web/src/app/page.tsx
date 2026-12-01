"use client";

import { useEffect, useState } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  FileText,
  Repeat,
  AlertTriangle,
  Clock,
  CheckCircle2,
  SlidersHorizontal,
  ArrowRight,
  RotateCcw,
} from "lucide-react";
import { useAppShell } from "@/components/AppShell";
import { StatusBadge } from "@/components/StatusBadge";
import { SettingsDrawer } from "@/components/SettingsDrawer";
import { DICT } from "@/lib/i18n";
import type { MapCell } from "@/components/GridMap";

const OverviewTrendAndDonut = dynamic(
  () => import("@/components/OverviewCharts").then((m) => m.OverviewTrendAndDonut),
  {
    ssr: false,
    loading: () => (
      <div className="h-72 rounded-xl border border-[#E7E5E4] bg-white animate-pulse" />
    ),
  }
);

const OverviewDistrictBarChart = dynamic(
  () => import("@/components/OverviewCharts").then((m) => m.OverviewDistrictBarChart),
  {
    ssr: false,
    loading: () => (
      <div className="h-64 rounded-xl border border-[#E7E5E4] bg-white animate-pulse" />
    ),
  }
);

const GridMap = dynamic(() => import("@/components/GridMap"), {
  ssr: false,
  loading: () => (
    <div className="h-[300px] rounded-lg border border-slate-200 bg-slate-100 flex items-center justify-center text-sm text-[#525252]">
      Loading map...
    </div>
  ),
});

interface OverviewData {
  kpis: {
    total_grievances: number;
    active_repeat_incidents: number;
    high_risk_clusters: number;
    pending_interventions: number;
    verified_resolutions: number;
    repeat_rate_30d: number;
    repeat_rate_prev_30d: number;
    repeat_rate_delta: number;
    active_clusters: number;
    emerging_issues_7d: number;
    action_closure_rate: number;
    root_cause_acceptance_rate: number;
    department_performance_score: number;
  };
  work_queue: {
    new_incidents_review: number;
    hypotheses_pending: number;
    interventions_to_assign: number;
    delayed_actions: number;
    resolutions_awaiting_verification: number;
  };
  intervention_stages: Array<{ name: string; value: number }>;
  department_performance: Array<{
    name: string;
    service: string;
    total: number;
    repeat: number;
    repeat_pct: number;
    resolution_pct: number;
    score: number;
  }>;
  trend_90d: Array<{ date: string; total: number; repeat: number }>;
  intervention_markers: Array<{ id: string; date: string; label: string }>;
  emerging_alerts: Array<{
    cluster_id: string;
    title: string;
    district: string;
    category: string;
    last7_count: number;
    baseline_weekly: number;
    ratio: number;
    first_complaint_date: string;
    detected_date: string;
  }>;
  top_clusters: Array<{
    id: string;
    title: string;
    district: string;
    category: string;
    complaint_count: number;
    reopen_rate: number;
    risk_score: number;
    status: string;
  }>;
  map_cells: MapCell[];
  category_bars: Array<{ name: string; total: number; repeat: number }>;
  district_bars: Array<{ name: string; total: number; repeat: number }>;
}

export default function OverviewPage() {
  const { district, service, dateRange, search, lang, setDistrict, setService, setSearch } =
    useAppShell();
  const router = useRouter();
  const t = DICT[lang];

  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [settingsOpen, setSettingsOpen] = useState(false);

  async function loadOverview() {
    await Promise.resolve();
    setLoading(true);
    setError("");
    try {
      const qs = new URLSearchParams({ district, service, dateRange, search });
      const res = await fetch(`/api/overview?${qs.toString()}`);
      if (!res.ok) throw new Error("Failed to load overview");
      setData(await res.json());
    } catch (e) {
      setError(e instanceof Error ? e.message : "Error loading overview");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void Promise.resolve().then(() => loadOverview());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [district, service, dateRange, search]);

  if (loading && !data) {
    return (
      <div className="bg-white rounded-xl border border-slate-200 p-8 min-h-[700px] text-center text-sm text-[#525252]">
        {t.loading}
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="bg-red-50 rounded-xl border border-red-200 p-6 text-sm text-[#B91C1C]">
        {error || "Unable to load overview data."}
      </div>
    );
  }

  const { kpis, work_queue } = data;
  const hasActiveFilter = district !== "all" || service !== "all" || search !== "";

  return (
    <div className="space-y-6">
      {/* Scope & Reset Filter Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 text-sm text-[#525252]">
          <span>
            {t.urbanAdmin} •{" "}
            <strong className="text-[#252525]">
              {district === "all" ? t.allDistricts : district}
            </strong>{" "}
            •{" "}
            <strong className="text-[#252525]">
              {service === "all" ? t.allServices : service}
            </strong>{" "}
            • {dateRange}
          </span>
          {hasActiveFilter && (
            <button
              type="button"
              onClick={() => {
                setDistrict("all");
                setService("all");
                setSearch("");
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium rounded-full bg-[#FFF7F0] text-[#C2410C] border border-orange-200 hover:bg-orange-100"
            >
              <RotateCcw className="h-3 w-3" aria-hidden="true" />
              {t.resetFilters}
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={() => setSettingsOpen(true)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg border border-slate-200 bg-white hover:bg-[#FFF7F0] hover:border-orange-200"
        >
          <SlidersHorizontal className="h-3.5 w-3.5 text-[#C2410C]" aria-hidden="true" />
          <span>{t.thresholdsBtn}</span>
        </button>
      </div>

      {/* 5 Interactive KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4">
        <button
          type="button"
          onClick={() => router.push("/repeat-intelligence")}
          className="text-left bg-white rounded-xl border border-[#E7E5E4] p-4 shadow-xs hover:border-[#C2410C] hover:shadow-md transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#525252]">{t.totalGrievances}</span>
            <FileText className="h-4 w-4 text-[#C2410C]" aria-hidden="true" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[#252525]">
            {kpis.total_grievances.toLocaleString()}
          </div>
          <div className="mt-1 text-[11px] text-[#C2410C] group-hover:underline flex items-center gap-1">
            <span>{t.viewAllRecords}</span>
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => router.push("/repeat-intelligence?status=active")}
          className="text-left bg-white rounded-xl border border-[#E7E5E4] p-4 shadow-xs hover:border-[#C2410C] hover:shadow-md transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#525252]">{t.activeRepeatIncidents}</span>
            <Repeat className="h-4 w-4 text-[#B45309]" aria-hidden="true" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[#252525]">
            {kpis.active_repeat_incidents.toLocaleString()}
          </div>
          <div className="mt-1 text-[11px] text-[#525252]">
            {lang === "hi" ? "30 दिन दर:" : "30d rate:"}{" "}
            <strong className="text-[#252525]">{kpis.repeat_rate_30d}%</strong>
          </div>
        </button>

        <button
          type="button"
          onClick={() => router.push("/repeat-intelligence?risk=critical")}
          className="text-left bg-white rounded-xl border border-[#E7E5E4] p-4 shadow-xs hover:border-[#DC2626] hover:shadow-md transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#525252]">{t.highRiskClusters}</span>
            <AlertTriangle className="h-4 w-4 text-[#B91C1C]" aria-hidden="true" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[#B91C1C]">{kpis.high_risk_clusters}</div>
          <div className="mt-1 text-[11px] text-[#B91C1C] group-hover:underline flex items-center gap-1">
            <span>{t.filterCritical}</span>
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => router.push("/interventions")}
          className="text-left bg-white rounded-xl border border-[#E7E5E4] p-4 shadow-xs hover:border-[#C2410C] hover:shadow-md transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#525252]">{t.pendingInterventions}</span>
            <Clock className="h-4 w-4 text-[#C2410C]" aria-hidden="true" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[#252525]">{kpis.pending_interventions}</div>
          <div className="mt-1 text-[11px] text-[#C2410C] group-hover:underline flex items-center gap-1">
            <span>{t.openActionBoard}</span>
            <ArrowRight className="h-3 w-3" aria-hidden="true" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => router.push("/analytics")}
          className="text-left bg-white rounded-xl border border-[#E7E5E4] p-4 shadow-xs hover:border-[#16A34A] hover:shadow-md transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-[#525252]">{t.verifiedResolutions}</span>
            <CheckCircle2 className="h-4 w-4 text-[#15803D]" aria-hidden="true" />
          </div>
          <div className="mt-2 text-2xl font-bold text-[#15803D]">{kpis.verified_resolutions}</div>
          <div className="mt-1 text-[11px] text-[#525252]">
            {lang === "hi" ? "स्कोर:" : "Perf score:"}{" "}
            <strong>{kpis.department_performance_score}/100</strong>
          </div>
        </button>
      </div>

      {/* Operational Work Queue */}
      <div className="bg-white rounded-xl border border-[#E7E5E4] shadow-xs p-5">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-semibold text-[#252525]">{t.workQueueTitle}</h2>
          <span className="text-xs text-[#525252]">{t.workQueueSub}</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {[
            {
              label: t.newIncidentsReview,
              count: work_queue.new_incidents_review,
              href: "/repeat-intelligence?status=emerging",
              cta: lang === "hi" ? "देखें" : "Review",
            },
            {
              label: t.hypothesesPending,
              count: work_queue.hypotheses_pending,
              href: "/repeat-intelligence?review=pending",
              cta: lang === "hi" ? "स्वीकृत करें" : "Approve",
            },
            {
              label: t.interventionsAssign,
              count: work_queue.interventions_to_assign,
              href: "/interventions",
              cta: lang === "hi" ? "आवंटित करें" : "Assign",
            },
            {
              label: t.delayedActions,
              count: work_queue.delayed_actions,
              href: "/interventions",
              cta: lang === "hi" ? "फॉलो-अप" : "Follow up",
            },
            {
              label: t.resolutionsVerify,
              count: work_queue.resolutions_awaiting_verification,
              href: "/interventions",
              cta: lang === "hi" ? "सत्यापित करें" : "Verify",
            },
          ].map((item) => (
            <div
              key={item.label}
              className="rounded-lg border border-slate-200 bg-[#F8FAFC] p-3 flex flex-col justify-between gap-2"
            >
              <div className="text-xs text-[#525252]">{item.label}</div>
              <div className="flex items-center justify-between">
                <span className="text-xl font-bold text-[#252525]">{item.count}</span>
                <Link
                  href={item.href}
                  className="px-2.5 py-1 text-xs font-medium rounded-md bg-[#C2410C] text-white hover:bg-[#C2410C]"
                >
                  {item.cta}
                </Link>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* 90-day Line Chart + Intervention Status Donut */}
      <OverviewTrendAndDonut
        trendTitle={t.trend90}
        breakdownTitle={t.interventionBreakdown}
        breakdownDesc={t.interventionBreakdownDesc}
        openActionBoardLabel={t.openActionBoard}
        trend90d={data.trend_90d}
        interventionMarkers={data.intervention_markers}
        interventionStages={data.intervention_stages}
      />

      {/* High-Priority Clusters + Map */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 shadow-xs p-5 overflow-x-auto">
          <div className="flex items-center justify-between mb-3">
            <h2 className="text-sm font-semibold text-[#252525]">{t.highPriorityClusters}</h2>
            <Link
              href="/repeat-intelligence"
              className="text-xs font-medium text-[#C2410C] hover:underline"
            >
              View all &rarr;
            </Link>
          </div>
          {data.top_clusters.length === 0 ? (
            <div className="text-sm text-[#525252] py-8 text-center">{t.empty}</div>
          ) : (
            <table className="w-full text-left text-xs">
              <caption className="sr-only">{t.highPriorityClusters}</caption>
              <thead className="border-b border-slate-200 text-[#525252]">
                <tr>
                  <th scope="col" className="py-2 pr-3 font-medium">
                    ID
                  </th>
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Issue
                  </th>
                  <th scope="col" className="py-2 pr-3 font-medium">
                    District
                  </th>
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Complaints
                  </th>
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Reopen
                  </th>
                  <th scope="col" className="py-2 pr-3 font-medium">
                    Risk
                  </th>
                  <th scope="col" className="py-2 font-medium">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.top_clusters.map((cl) => (
                  <tr
                    key={cl.id}
                    onClick={() => router.push(`/clusters/${cl.id}`)}
                    className="hover:bg-[#FFF7F0] cursor-pointer"
                  >
                    <td className="py-2.5 pr-3 font-mono font-semibold text-[#C2410C]">
                      <Link
                        href={`/clusters/${cl.id}`}
                        className="hover:underline focus:outline-none focus-visible:ring-2 focus-visible:ring-[#C2410C] rounded"
                      >
                        {cl.id}
                      </Link>
                    </td>
                    <td className="py-2.5 pr-3 max-w-[220px] truncate">{cl.title}</td>
                    <td className="py-2.5 pr-3">{cl.district}</td>
                    <td className="py-2.5 pr-3 font-medium">{cl.complaint_count}</td>
                    <td className="py-2.5 pr-3">{(cl.reopen_rate * 100).toFixed(0)}%</td>
                    <td className="py-2.5 pr-3 font-semibold">{cl.risk_score}</td>
                    <td className="py-2.5">
                      <StatusBadge status={cl.status} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>

        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5">
          <h2 className="text-sm font-semibold text-[#252525] mb-3">{t.gridMap}</h2>
          <GridMap cells={data.map_cells} height={290} />
        </div>
      </div>

      {/* Department Performance Comparison + District Comparison */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-3">
          <h2 className="text-sm font-semibold text-[#252525]">{t.servicePerf}</h2>
          <div className="space-y-3">
            {data.department_performance.map((d) => (
              <div key={d.name} className="space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-medium text-[#252525]">{d.service}</span>
                  <span className="text-[#525252]">
                    Score <strong>{d.score}/100</strong> • Repeat {d.repeat_pct}% • {d.total}{" "}
                    complaints
                  </span>
                </div>
                <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#C2410C] rounded-full"
                    style={{ width: `${d.score}%` }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>

        <OverviewDistrictBarChart title={t.districtComp} districtBars={data.district_bars} />
      </div>

      <SettingsDrawer
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        onSaved={loadOverview}
      />
    </div>
  );
}
