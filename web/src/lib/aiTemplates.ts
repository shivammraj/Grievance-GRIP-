import { RagDocument } from "@/lib/rag";

/**
 * Deterministic template-mode fallback when no LLM API key is configured
 * or when the upstream LLM fails after timeout + retry.
 */
export function buildTemplateChatReply(
  question: string,
  gripMode: boolean,
  docs: RagDocument[],
  dataSources: string[]
): string {
  if (!gripMode || docs.length === 0) {
    return [
      "**Template Mode (offline deterministic response — no live LLM key configured):**",
      "",
      `I received your query: "${question.slice(0, 140)}".`,
      "Configure `GEMINI_API_KEY` or `LLM_API_KEY` in the backend environment for open-ended AI responses, or ask about active GRIP districts (Bhopal, Indore, Jabalpur, Gwalior, Ujjain), repeat clusters (`CL-001`..), hypotheses, or interventions.",
    ].join("\n");
  }

  const citations = docs
    .slice(0, 4)
    .map(
      (d) =>
        `• **${d.id} — ${d.title}:** ${d.content.slice(0, 200)}${d.content.length > 200 ? "..." : ""}`
    );

  return [
    `**Template Mode (${dataSources.join(", ")}):**`,
    "",
    ...citations,
    "",
    "*Hypothesis — suggestion only: Verify cited records before approving any corrective intervention.*",
  ].join("\n");
}

export function buildTemplateComplaintAnalysis(text: string): string {
  const lower = text.toLowerCase();
  const hasDevanagari = /[\u0900-\u097F]{3,}/.test(text);
  const isHinglish = /(kachra|paani|pani|gadi|gaadi|naali|nahi|hai|mein)/.test(lower);
  const language = hasDevanagari ? "hi" : isHinglish ? "hinglish" : "en";

  let category = "Garbage";
  let service = "Sanitation";
  if (/water|paani|pani|tap|leak|nal|पानी/.test(lower)) {
    category = "Water";
    service = "Water Supply";
  } else if (/drain|naali|sewer|overflow|flood|नाली|नाला/.test(lower)) {
    category = "Drainage";
    service = "Drainage";
  } else if (/light|lamp|pole|dark|flicker|लाइट|स्ट्रीट/.test(lower)) {
    category = "Streetlight";
    service = "Street Lighting";
  }

  return JSON.stringify({
    language,
    category,
    service,
    location_reference: "Ward / ~1 km Grid Cell",
    summary: `Template classification: ${service} grievance (${language}). Hypothesis — suggestion only.`,
  });
}

export function buildTemplateClusterSummary(clusterId: string, docs: RagDocument[]): string {
  const first = docs[0];
  if (!first) {
    return `Template summary for ${clusterId}: No matching records found. Hypothesis — suggestion only.`;
  }
  return [
    `**Template Mode Summary (${clusterId}):**`,
    `${first.title} — ${first.content.slice(0, 260)}`,
    "",
    "*AI Hypothesis — suggestion only: Officer review and field verification required.*",
  ].join("\n");
}

export function buildTemplateInterventionRecommendation(
  clusterId: string,
  docs: RagDocument[]
): string {
  const context = docs[0]?.title || clusterId;
  return [
    `**Template Mode Recommendations for ${context} (Officer Approval Required):**`,
    "1. Audit repeat-after-closure tickets in the affected ~1 km grid cell.",
    "2. Schedule a field inspection and log photographic/work-order evidence.",
    "3. Monitor recurrence for 28 days before closing the corrective intervention.",
  ].join("\n");
}
