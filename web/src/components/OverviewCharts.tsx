"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  ReferenceLine,
  BarChart,
  Bar,
  Legend,
  PieChart,
  Pie,
  Cell,
} from "recharts";
import { AccessibleChartCard } from "@/components/AccessibleChartCard";

const DONUT_COLORS = ["#D97732", "#E89A5A", "#F59E0B", "#525252", "#16A34A"];

export function OverviewTrendAndDonut({
  trendTitle,
  breakdownTitle,
  breakdownDesc,
  openActionBoardLabel,
  trend90d,
  interventionMarkers,
  interventionStages,
}: {
  trendTitle: string;
  breakdownTitle: string;
  breakdownDesc: string;
  openActionBoardLabel: string;
  trend90d: Array<{ date: string; total: number; repeat: number }>;
  interventionMarkers: Array<{ id: string; date: string; label: string }>;
  interventionStages: Array<{ name: string; value: number }>;
}) {
  const router = useRouter();

  return (
    <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
      <div className="lg:col-span-2 bg-white rounded-xl border border-slate-200 shadow-xs p-5">
        <AccessibleChartCard
          title={trendTitle}
          ariaLabel="90-day line chart comparing total complaints and repeat complaints"
          columns={["Date", "Total", "Repeat"]}
          rows={trend90d.slice(-14).map((d) => ({
            label: d.date,
            values: [d.total, d.repeat],
          }))}
        >
          <div className="h-64">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={trend90d}>
                <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} minTickGap={24} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend />
                <Line
                  type="monotone"
                  dataKey="total"
                  name="Total complaints"
                  stroke="#D97732"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="repeat"
                  name="Repeat complaints"
                  stroke="#DC2626"
                  strokeWidth={2}
                  dot={false}
                />
                {interventionMarkers.map((m) => (
                  <ReferenceLine
                    key={m.id}
                    x={m.date}
                    stroke="#16A34A"
                    strokeDasharray="4 4"
                    label={{ value: m.id, position: "top", fontSize: 10, fill: "#16A34A" }}
                  />
                ))}
              </LineChart>
            </ResponsiveContainer>
          </div>
        </AccessibleChartCard>
      </div>

      <div className="bg-white rounded-xl border border-[#E7E5E4] shadow-xs p-5 flex flex-col justify-between">
        <div>
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-[#252525]">{breakdownTitle}</h2>
            <Link href="/interventions" className="text-xs text-[#C2410C] hover:underline">
              {openActionBoardLabel} &rarr;
            </Link>
          </div>
          <p className="text-[11px] text-[#525252] mt-1">{breakdownDesc}</p>
        </div>
        <div
          className="h-44 cursor-pointer"
          role="img"
          aria-label="Intervention status breakdown donut chart"
          onClick={() => router.push("/interventions")}
        >
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={interventionStages}
                dataKey="value"
                nameKey="name"
                innerRadius={42}
                outerRadius={68}
                paddingAngle={3}
              >
                {interventionStages.map((_, i) => (
                  <Cell key={i} fill={DONUT_COLORS[i % DONUT_COLORS.length]} />
                ))}
              </Pie>
              <Tooltip />
            </PieChart>
          </ResponsiveContainer>
        </div>
        <div className="flex flex-wrap gap-2 text-[11px] justify-center">
          {interventionStages.map((s, i) => (
            <Link
              key={s.name}
              href="/interventions"
              className="inline-flex items-center gap-1 hover:underline"
            >
              <span
                className="h-2.5 w-2.5 rounded-full"
                aria-hidden="true"
                style={{ backgroundColor: DONUT_COLORS[i % DONUT_COLORS.length] }}
              />
              {s.name}: <strong>{s.value}</strong>
            </Link>
          ))}
        </div>
      </div>
    </div>
  );
}

export function OverviewDistrictBarChart({
  title,
  districtBars,
}: {
  title: string;
  districtBars: Array<{ name: string; total: number; repeat: number }>;
}) {
  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5">
      <AccessibleChartCard
        title={title}
        ariaLabel="District recurring issue comparison bar chart"
        columns={["District", "Total", "Repeat"]}
        rows={districtBars.map((d) => ({
          label: d.name,
          values: [d.total, d.repeat],
        }))}
      >
        <div className="h-56">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={districtBars}>
              <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
              <XAxis dataKey="name" tick={{ fontSize: 11 }} />
              <YAxis tick={{ fontSize: 11 }} />
              <Tooltip />
              <Legend />
              <Bar dataKey="total" name="Total" fill="#D97732" radius={[4, 4, 0, 0]} />
              <Bar dataKey="repeat" name="Repeat" fill="#DC2626" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </AccessibleChartCard>
    </div>
  );
}
