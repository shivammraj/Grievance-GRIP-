import { NextRequest, NextResponse } from "next/server";
import { getClusters, getComplaints, getHypotheses } from "@/lib/gripStore";

export async function GET(req: NextRequest): Promise<NextResponse> {
  const { searchParams } = new URL(req.url);
  const district = searchParams.get("district") || "all";
  const category = searchParams.get("category") || "all";
  const risk = searchParams.get("risk") || "all";
  const status = searchParams.get("status") || "all";
  const review = searchParams.get("review") || "all";
  const search = (searchParams.get("search") || "").trim().toLowerCase();
  const pageParam = Number(searchParams.get("page") || 0);
  const limitParam = Number(searchParams.get("limit") || 0);

  const hyps = getHypotheses();
  const complaints = getComplaints();

  const hypsByCluster = new Map<string, typeof hyps>();
  for (const h of hyps) {
    const arr = hypsByCluster.get(h.cluster_id) || [];
    arr.push(h);
    hypsByCluster.set(h.cluster_id, arr);
  }

  // Index complaint texts/IDs/wards per cluster for deep search
  const clusterMeta = new Map<
    string,
    { wards: Set<string>; complaintIds: Set<string>; snippets: string[] }
  >();
  for (const c of complaints) {
    if (!c.cluster_id) continue;
    const meta = clusterMeta.get(c.cluster_id) || {
      wards: new Set<string>(),
      complaintIds: new Set<string>(),
      snippets: [],
    };
    if (c.area_name) meta.wards.add(c.area_name);
    meta.complaintIds.add(c.id.toLowerCase());
    if (meta.snippets.length < 5) meta.snippets.push(c.text_redacted.toLowerCase());
    clusterMeta.set(c.cluster_id, meta);
  }

  const allClusters = getClusters();
  const clusters = allClusters
    .filter((cl) => {
      if (district !== "all" && cl.district !== district) return false;
      if (category !== "all" && cl.category !== category) return false;
      if (status !== "all" && cl.status !== status) return false;
      if (risk === "critical" && cl.risk_score < 65) return false;
      if (risk === "warning" && (cl.risk_score < 40 || cl.risk_score >= 65)) return false;
      if (risk === "normal" && cl.risk_score >= 40) return false;

      const clHyps = hypsByCluster.get(cl.id) || [];
      const needsReview = clHyps.some((h) => h.officer_decision === "pending");
      if (review === "pending" && !needsReview) return false;

      if (search) {
        const meta = clusterMeta.get(cl.id);
        const wardMatch = meta
          ? Array.from(meta.wards).some((w) => w.toLowerCase().includes(search))
          : false;
        const cidMatch = meta
          ? meta.complaintIds.has(search) ||
            Array.from(meta.complaintIds).some((id) => id.includes(search))
          : false;
        const textMatch = meta ? meta.snippets.some((s) => s.includes(search)) : false;
        const basicMatch =
          cl.title.toLowerCase().includes(search) ||
          cl.id.toLowerCase().includes(search) ||
          cl.district.toLowerCase().includes(search) ||
          cl.category.toLowerCase().includes(search);
        if (!basicMatch && !wardMatch && !cidMatch && !textMatch) return false;
      }
      return true;
    })
    .map((cl) => {
      const clHyps = hypsByCluster.get(cl.id) || [];
      const top = clHyps[0] || null;
      const meta = clusterMeta.get(cl.id);
      return {
        ...cl,
        ward_label: meta && meta.wards.size > 0 ? Array.from(meta.wards)[0] : cl.district,
        needs_review: clHyps.some((h) => h.officer_decision === "pending"),
        top_hypothesis: top
          ? {
              label: top.label,
              summary_en: top.summary_en,
              summary_hi: top.summary_hi,
              supporting_count: top.supporting_count,
              total_count: top.total_count,
              officer_decision: top.officer_decision,
            }
          : null,
      };
    });

  const clusterIds = new Set(clusters.map((c) => c.id));
  const filteredComplaints = complaints.filter((c) => c.cluster_id && clusterIds.has(c.cluster_id));
  const byDay = new Map<string, number>();
  for (const c of filteredComplaints) {
    const dk = c.created_at.slice(0, 10);
    byDay.set(dk, (byDay.get(dk) || 0) + 1);
  }
  const trend = Array.from(byDay.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .slice(-30)
    .map(([date, count]) => ({ date, count }));

  const sortedClusters = [...clusters].sort((a, b) => b.risk_score - a.risk_score);
  const usePagination = pageParam > 0 && limitParam > 0;
  const safeLimit = usePagination ? Math.min(Math.max(limitParam, 1), 100) : sortedClusters.length;
  const safePage = usePagination ? Math.max(pageParam, 1) : 1;
  const pagedClusters = usePagination
    ? sortedClusters.slice((safePage - 1) * safeLimit, safePage * safeLimit)
    : sortedClusters;

  return NextResponse.json({
    summary: {
      total_clusters: allClusters.length,
      emerging_patterns: allClusters.filter((c) => c.status === "emerging").length,
      recurring_incidents: filteredComplaints.length,
      requiring_review: clusters.filter((c) => c.needs_review).length,
    },
    pagination: {
      page: safePage,
      limit: safeLimit,
      total: sortedClusters.length,
      total_pages: Math.max(1, Math.ceil(sortedClusters.length / Math.max(safeLimit, 1))),
    },
    clusters: pagedClusters,
    trend,
  });
}
