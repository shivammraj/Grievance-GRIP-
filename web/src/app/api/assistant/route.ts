import { NextRequest, NextResponse } from "next/server";
import {
  getClusters,
  getComplaints,
  getHypotheses,
  getInterventions,
} from "@/lib/gripStore";

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      question: string;
      district?: string;
      service?: string;
    };
    const question = (body.question || "").trim();
    if (!question) {
      return NextResponse.json({ error: "Question is required." }, { status: 400 });
    }

    const district = body.district || "all";
    const service = body.service || "all";

    const clusters = getClusters().filter(
      (c) =>
        (district === "all" || c.district === district) &&
        (service === "all" || c.category === service)
    );
    const hypotheses = getHypotheses();
    const interventions = getInterventions();
    const complaints = getComplaints().filter(
      (c) =>
        (district === "all" || c.district === district) &&
        (service === "all" || c.category === service)
    );

    const qLower = question.toLowerCase();

    // Grounded retrieval over local GRIP records
    let matchedClusters = clusters.filter((c) => {
      const hay = `${c.id} ${c.title} ${c.district} ${c.category}`.toLowerCase();
      return qLower
        .split(/\s+/)
        .filter((w) => w.length > 3)
        .some((w) => hay.includes(w));
    });
    if (matchedClusters.length === 0) {
      matchedClusters = [...clusters].sort((a, b) => b.risk_score - a.risk_score).slice(0, 4);
    } else {
      matchedClusters = matchedClusters.slice(0, 4);
    }

    const matchedHyps = hypotheses
      .filter((h) => matchedClusters.some((c) => c.id === h.cluster_id))
      .slice(0, 6);

    const overdueInterventions = interventions.filter(
      (i) => i.status !== "Closed" && i.due_date && i.due_date < "2026-11-30"
    );

    const reopenedClusters = [...clusters]
      .filter((c) => c.reopened_count > 0)
      .sort((a, b) => b.reopen_rate - a.reopen_rate)
      .slice(0, 4);

    // Deterministic grounded summary (also used if LLM is unavailable)
    let fallbackAnswer = "";
    const references: Array<{ type: string; id: string; label: string }> = [];

    if (clusters.length === 0) {
      fallbackAnswer =
        "No matching GRIP records were found for the current district/service filter. Try widening your filter to All Districts or All Services.";
    } else if (qLower.includes("overdue") || qLower.includes("intervention")) {
      if (overdueInterventions.length === 0) {
        fallbackAnswer = "No interventions are currently past their due date in the active dataset.";
      } else {
        fallbackAnswer = `Found ${overdueInterventions.length} open intervention(s) past due date 2026-11-30: ${overdueInterventions
          .map((i) => `${i.id} (${i.cluster_id}: ${i.action}, status: ${i.status}, due: ${i.due_date})`)
          .join("; ")}.`;
        overdueInterventions.forEach((i) =>
          references.push({ type: "cluster", id: i.cluster_id, label: `${i.id} → ${i.cluster_id}` })
        );
      }
    } else if (qLower.includes("reopen")) {
      fallbackAnswer = `Top clusters with reopens after closure: ${reopenedClusters
        .map(
          (c) =>
            `${c.id} (${c.title}, reopen rate ${(c.reopen_rate * 100).toFixed(0)}%, ${c.repeat_after_closure_count} repeats ≤30d)`
        )
        .join("; ")}.`;
      reopenedClusters.forEach((c) =>
        references.push({ type: "cluster", id: c.id, label: c.id })
      );
    } else if (qLower.includes("performance") || qLower.includes("summarize")) {
      const repeatCount = complaints.filter((c) => c.is_repeat || c.repeat_after_closure).length;
      const repeatPct = complaints.length ? ((repeatCount / complaints.length) * 100).toFixed(1) : "0";
      const closedCount = interventions.filter((i) => i.status === "Closed").length;
      fallbackAnswer = `Department summary (${district === "all" ? "All 5 Districts" : district}, ${
        service === "all" ? "All Services" : service
      }): ${complaints.length} total complaints, ${repeatPct}% repeat rate, ${clusters.length} active clusters, and ${closedCount}/${interventions.length} closed interventions.`;
      matchedClusters.slice(0, 3).forEach((c) =>
        references.push({ type: "cluster", id: c.id, label: c.id })
      );
    } else {
      fallbackAnswer = `Based on GRIP records, ${matchedClusters
        .map(
          (c) =>
            `${c.id} (${c.title} — ${c.complaint_count} complaints, ${c.unique_count} unique, risk ${c.risk_score})`
        )
        .join("; ")}. ${
        matchedHyps[0]
          ? `Top AI-generated hypothesis: "${matchedHyps[0].label}" (supported by ${matchedHyps[0].supporting_count} of ${matchedHyps[0].total_count} complaints).`
          : ""
      }`;
      matchedClusters.forEach((c) =>
        references.push({ type: "cluster", id: c.id, label: c.id })
      );
    }

    // Try Coarena LLM with strict grounding
    const baseUrl = process.env.LLM_BASE_URL || "https://coarena.ai/api/v1";
    const apiKey = process.env.LLM_API_KEY;
    const model = process.env.LLM_MODEL || "gemini-3-8-flash";

    if (apiKey && clusters.length > 0) {
      try {
        const resp = await fetch(`${baseUrl}/chat/completions`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${apiKey}`,
          },
          body: JSON.stringify({
            model,
            temperature: 0.2,
            max_tokens: 300,
            messages: [
              {
                role: "system",
                content:
                  "You are GRIP Intelligence Assistant. Answer concisely using ONLY the provided GRIP records. Cite exact cluster/intervention IDs. Never invent numbers or blame individuals. If data is missing, state that it is unavailable.",
              },
              {
                role: "user",
                content: JSON.stringify({
                  question,
                  clusters: matchedClusters.map((c) => ({
                    id: c.id,
                    title: c.title,
                    district: c.district,
                    category: c.category,
                    complaints: c.complaint_count,
                    unique: c.unique_count,
                    reopen_rate: c.reopen_rate,
                    risk_score: c.risk_score,
                  })),
                  hypotheses: matchedHyps.map((h) => ({
                    cluster_id: h.cluster_id,
                    label: h.label,
                    supporting: `${h.supporting_count}/${h.total_count}`,
                  })),
                  overdue_interventions: overdueInterventions.map((i) => ({
                    id: i.id,
                    cluster_id: i.cluster_id,
                    action: i.action,
                    status: i.status,
                    due_date: i.due_date,
                  })),
                }),
              },
            ],
          }),
          signal: AbortSignal.timeout(8000),
        });
        if (resp.ok) {
          const json = (await resp.json()) as {
            choices?: Array<{ message?: { content?: string } }>;
          };
          const llmText = json.choices?.[0]?.message?.content?.trim();
          if (llmText) {
            return NextResponse.json({
              answer: llmText,
              references,
              source: "ai_model",
              model,
            });
          }
        }
      } catch {
        // Fall through cleanly to grounded deterministic answer
      }
    }

    return NextResponse.json({
      answer: fallbackAnswer,
      references,
      source: "grounded_local",
      model: "deterministic-rag",
    });
  } catch {
    return NextResponse.json(
      { error: "Unable to process assistant request." },
      { status: 500 }
    );
  }
}
