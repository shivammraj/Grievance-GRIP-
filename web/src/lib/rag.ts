import {
  getAuditLog,
  getClusters,
  getComplaints,
  getHypotheses,
  getInterventions,
  getJurisdiction,
  getModelMetrics,
  getSettings,
} from "@/lib/gripStore";

export interface RagDocument {
  id: string;
  source: string;
  title: string;
  content: string;
  cluster_id?: string;
  complaint_ids?: string[];
  is_demo: boolean;
}

export interface PageContext {
  page?: string;
  cluster_id?: string;
  district?: string;
  service?: string;
}

const GRIP_KEYWORDS = [
  "grip",
  "grievance",
  "complaint",
  "cluster",
  "repeat",
  "reopen",
  "ward",
  "bhopal",
  "indore",
  "jabalpur",
  "gwalior",
  "ujjain",
  "garbage",
  "sanitation",
  "water",
  "drainage",
  "streetlight",
  "intervention",
  "hypothesis",
  "shadow mode",
  "csv",
  "department",
  "audit",
  "model quality",
  "f1",
  "cl-",
  "cmp-",
  "int-",
  "hotspot",
  "overdue",
];

export function isGripQuery(question: string, ctx?: PageContext): boolean {
  const q = question.toLowerCase();
  if (ctx?.cluster_id && /(this|incident|cluster|cause|action|explain|summarize)/.test(q)) {
    return true;
  }
  if (
    ctx?.page &&
    /(this page|this department|these|trends|errors|imported|summarize|overdue)/.test(q)
  ) {
    return true;
  }
  return GRIP_KEYWORDS.some((kw) => q.includes(kw));
}

function scoreMatch(queryTokens: string[], text: string): number {
  const lower = text.toLowerCase();
  let score = 0;
  for (const tok of queryTokens) {
    if (lower.includes(tok)) {
      score += tok.length >= 5 ? 3 : 1.5;
    }
  }
  return score;
}

export function retrieveGripContext(
  question: string,
  ctx?: PageContext
): {
  docs: RagDocument[];
  relatedClusterIds: string[];
  relatedComplaintIds: string[];
  dataSources: string[];
  hasUploadedData: boolean;
} {
  const clusters = getClusters();
  const hypotheses = getHypotheses();
  const interventions = getInterventions();
  const complaints = getComplaints();
  const settings = getSettings();
  const metrics = getModelMetrics() as { value?: number; details?: { note?: string } };
  const jurisdiction = getJurisdiction();
  const audit = getAuditLog();

  const docs: RagDocument[] = [];
  const hasUploadedData = complaints.some((c) =>
    c.text_redacted.startsWith("[IMPORTED]")
  );

  // 1. GRIP Architecture & Shadow Mode documentation
  docs.push({
    id: "DOC-ARCH",
    source: "GRIP System Documentation",
    title: "GRIP Architecture & Shadow Mode",
    content:
      "GRIP (Grievance Root-Cause Intelligence & Repeat-Complaint Prevention) analyses MP CM Helpline 181 Urban Administration complaints across Bhopal, Indore, Jabalpur, Gwalior, and Ujjain. Pipeline: CSV/Synthetic Ingestion -> PII Redaction ([NAME], [PHONE], [ID]) & ~1 km grid cell bucketing -> Multilingual Classification -> Near-duplicate (48h, cosine >= 0.92) & Repeat detection (30d, cosine >= 0.75) -> Connected-component Clustering -> Signal extraction & AI Hypotheses -> Officer Approval -> 5-stage Interventions -> 28-day Recurrence Verification. Shadow Mode is currently " +
      (settings.shadow_mode_enabled !== false ? "ENABLED" : "DISABLED") +
      ".",
    is_demo: true,
  });

  // 2. Model quality & summary stats
  const repeatCount = complaints.filter(
    (c) => c.is_repeat || c.repeat_after_closure
  ).length;
  docs.push({
    id: "DOC-METRICS",
    source: "GRIP Analytics & Model Quality",
    title: "Overall Dataset & Model Evaluation",
    content: `Total complaints: ${complaints.length} (${
      hasUploadedData ? "includes uploaded CSV records" : "demonstration data"
    }). Repeat/reopened incidents: ${repeatCount} (${
      complaints.length ? ((repeatCount / complaints.length) * 100).toFixed(1) : 0
    }%). Active clusters: ${clusters.length}. Interventions: ${interventions.length}. Macro F1: ${
      metrics.value ?? "Pending"
    } (${metrics.details?.note || "evaluated on synthetic data"}). Audit log entries: ${audit.length}.`,
    is_demo: !hasUploadedData,
  });

  // 3. Jurisdiction
  docs.push({
    id: "DOC-JURISDICTION",
    source: "Jurisdiction Mapping",
    title: "Urban Administration Responsible Units",
    content: JSON.stringify(jurisdiction).slice(0, 1200),
    is_demo: true,
  });

  // 4. Clusters + Hypotheses + Sample redacted complaints
  for (const cl of clusters) {
    if (ctx?.district && ctx.district !== "all" && cl.district !== ctx.district) {
      // still keep if directly asked by ID
      if (!question.toLowerCase().includes(cl.id.toLowerCase())) continue;
    }
    const clHyps = hypotheses.filter((h) => h.cluster_id === cl.id);
    const clComplaints = complaints
      .filter((c) => c.cluster_id === cl.id)
      .slice(0, 5);

    const hypSummary = clHyps
      .map(
        (h) =>
          `${h.id} (${h.officer_decision}): ${h.label} [supported by ${h.supporting_count}/${h.total_count}]`
      )
      .join(" | ");

    const cmpSummary = clComplaints
      .map((c) => `${c.id} (${c.created_at.slice(0, 10)}, ${c.status}): ${c.text_redacted}`)
      .join(" ; ");

    docs.push({
      id: cl.id,
      source: "Repeat Clusters & Hypotheses",
      title: cl.title,
      cluster_id: cl.id,
      complaint_ids: clComplaints.map((c) => c.id),
      content: `Cluster ${cl.id} in ${cl.district} (${cl.category}): ${cl.complaint_count} total, ${cl.unique_count} unique, reopened ${cl.reopened_count}, repeat<=30d ${cl.repeat_after_closure_count}, reopen_rate ${(
        cl.reopen_rate * 100
      ).toFixed(0)}%, risk_score ${cl.risk_score}, status ${cl.status}. Hypotheses: ${hypSummary}. Sample redacted complaints: ${cmpSummary}`,
      is_demo: !clComplaints.some((c) => c.text_redacted.startsWith("[IMPORTED]")),
    });
  }

  // 5. Interventions
  for (const inv of interventions) {
    docs.push({
      id: inv.id,
      source: "Interventions Tracker",
      title: `${inv.id} (${inv.status})`,
      cluster_id: inv.cluster_id,
      content: `Intervention ${inv.id} for cluster ${inv.cluster_id}: "${inv.action}". Owner: ${inv.owner_unit}. Priority: ${inv.priority}. Status: ${inv.status}. Due: ${inv.due_date}. Outcome: ${inv.outcome || "In progress"}.`,
      is_demo: true,
    });
  }

  const tokens = question
    .toLowerCase()
    .split(/[^a-z0-9\u0900-\u097f-]+/)
    .filter((t) => t.length >= 2);

  const scored = docs
    .map((d) => {
      let s = scoreMatch(tokens, `${d.id} ${d.title} ${d.content}`);
      if (ctx?.cluster_id && d.cluster_id === ctx.cluster_id) s += 50;
      if (d.id === "DOC-ARCH" || d.id === "DOC-METRICS") s += 1;
      return { doc: d, score: s };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, 8)
    .map((x) => x.doc);

  const relatedClusterIds = Array.from(
    new Set(scored.map((d) => d.cluster_id).filter((x): x is string => Boolean(x)))
  );
  const relatedComplaintIds = Array.from(
    new Set(scored.flatMap((d) => d.complaint_ids || []))
  ).slice(0, 10);
  const dataSources = Array.from(new Set(scored.map((d) => d.source)));

  return {
    docs: scored,
    relatedClusterIds,
    relatedComplaintIds,
    dataSources,
    hasUploadedData,
  };
}
