import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { escapeCsvCell } from "@/lib/csv";
import { checkApiRateLimit, safeErrorResponse, sanitizeFormulaPrefix } from "@/lib/security";
import {
  AiChatSchema,
  CreateInterventionSchema,
  HypothesisDecisionSchema,
  SettingsUpdateSchema,
  UploadPayloadSchema,
} from "@/lib/schemas";
import {
  buildTemplateChatReply,
  buildTemplateClusterSummary,
  buildTemplateComplaintAnalysis,
  buildTemplateInterventionRecommendation,
} from "@/lib/aiTemplates";
import { logError, logInfo, logWarn } from "@/lib/logger";
import { GET as getHealth } from "@/app/api/health/route";
import { GET as getClusters } from "@/app/api/clusters/route";
import { GET as getClusterDetail } from "@/app/api/clusters/[id]/route";
import { GET as getOverview } from "@/app/api/overview/route";
import { POST as postIntervention } from "@/app/api/interventions/route";
import { POST as postUpload } from "@/app/api/upload/route";
import { POST as postAiChat } from "@/app/api/v1/ai/chat/route";

describe("Security, Validation & Template Fallbacks", () => {
  it("escapeCsvCell and sanitizeFormulaPrefix block formula injection", () => {
    expect(escapeCsvCell("=1+1")).toBe("'=1+1");
    expect(escapeCsvCell("+cmd")).toBe("'+cmd");
    expect(escapeCsvCell("-2+3")).toBe("'-2+3");
    expect(escapeCsvCell("@SUM")).toBe("'@SUM");
    expect(escapeCsvCell('A, "B"')).toBe('"A, ""B"""');
    expect(escapeCsvCell(undefined)).toBe("");
    expect(sanitizeFormulaPrefix("=HYPERLINK()")).toBe("'=HYPERLINK()");
    expect(sanitizeFormulaPrefix("normal text")).toBe("normal text");
  });

  it("zod schemas reject malformed payloads", () => {
    expect(SettingsUpdateSchema.safeParse({ similarity_threshold: 0.1 }).success).toBe(false);
    expect(SettingsUpdateSchema.safeParse({ similarity_threshold: 0.8 }).success).toBe(true);
    expect(HypothesisDecisionSchema.safeParse({ decision: "invalid" }).success).toBe(false);
    expect(CreateInterventionSchema.safeParse({ cluster_id: "", action: "" }).success).toBe(false);
    expect(UploadPayloadSchema.safeParse({ rows: [] }).success).toBe(false);
    expect(AiChatSchema.safeParse({ question: "" }).success).toBe(false);
  });

  it("rate limiter blocks excessive requests and returns 429", async () => {
    const req = new NextRequest("http://localhost:3000/api/test", {
      headers: { "x-forwarded-for": "192.0.2.55" },
    });
    expect(checkApiRateLimit(req, "unit-bucket", 2, 60_000)).toBeNull();
    expect(checkApiRateLimit(req, "unit-bucket", 2, 60_000)).toBeNull();
    const blocked = checkApiRateLimit(req, "unit-bucket", 2, 60_000);
    expect(blocked?.status).toBe(429);

    const errResp = safeErrorResponse("Bad input", 400);
    expect(errResp.status).toBe(400);
  });

  it("deterministic template fallbacks and logger produce valid outputs", () => {
    logInfo("unit_test_info", { step: 1 });
    logWarn("unit_test_warn", { step: 2 });
    logError("unit_test_error", { step: 3 });

    const chatReply = buildTemplateChatReply("water", true, [
      { id: "CL-001", source: "clusters", title: "Water shortage", content: "Low pressure", is_demo: true },
    ], ["GRIP Clusters"]);
    expect(chatReply).toContain("Template Mode");
    expect(chatReply).toContain("CL-001");

    const nonGrip = buildTemplateChatReply("hello", false, [], []);
    expect(nonGrip).toContain("Template Mode");

    const parsed = JSON.parse(buildTemplateComplaintAnalysis("paani nahi aa raha hai"));
    expect(parsed.category).toBe("Water");
    expect(parsed.language).toBe("hinglish");

    expect(buildTemplateClusterSummary("CL-001", [])).toContain("Template summary");
    expect(buildTemplateInterventionRecommendation("CL-001", [])).toContain("Officer Approval Required");
  });
});

describe("API Route Integration & Privacy Invariants", () => {
  it("GET /api/health returns ok status", async () => {
    const res = await getHealth();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.status).toBe("ok");
    expect(body.service).toBe("grip-web");
  });

  it("GET /api/overview and /api/clusters return valid data without raw PII", async () => {
    const ovRes = await getOverview(new NextRequest("http://localhost:3000/api/overview"));
    expect(ovRes.status).toBe(200);
    const ov = await ovRes.json();
    expect(ov.kpis).toBeDefined();
    expect(JSON.stringify(ov)).not.toContain("citizen_id");

    const clRes = await getClusters(
      new NextRequest("http://localhost:3000/api/clusters?page=1&limit=5")
    );
    expect(clRes.status).toBe(200);
    const clBody = await clRes.json();
    expect(clBody.clusters.length).toBeLessThanOrEqual(5);
    expect(clBody.pagination.page).toBe(1);

    const notFound = await getClusterDetail(
      new NextRequest("http://localhost:3000/api/clusters/CL-99999"),
      { params: Promise.resolve({ id: "CL-99999" }) }
    );
    expect(notFound.status).toBe(404);
  });

  it("POST /api/interventions rejects invalid payloads with 400", async () => {
    const res = await postIntervention(
      new NextRequest("http://localhost:3000/api/interventions", {
        method: "POST",
        body: JSON.stringify({ cluster_id: "", action: "" }),
      })
    );
    expect(res.status).toBe(400);
  });

  it("POST /api/upload rejects empty payload with 400", async () => {
    const res = await postUpload(
      new NextRequest("http://localhost:3000/api/upload", {
        method: "POST",
        body: JSON.stringify({ rows: [] }),
      })
    );
    expect(res.status).toBe(400);
  });

  it("POST /api/v1/ai/chat rejects blank question and works in template mode when no key", async () => {
    const bad = await postAiChat(
      new NextRequest("http://localhost:3000/api/v1/ai/chat", {
        method: "POST",
        body: JSON.stringify({ question: "" }),
      })
    );
    expect(bad.status).toBe(400);

    const prevGemini = process.env.GEMINI_API_KEY;
    const prevLlm = process.env.LLM_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.LLM_API_KEY;

    const okRes = await postAiChat(
      new NextRequest("http://localhost:3000/api/v1/ai/chat", {
        method: "POST",
        body: JSON.stringify({ question: "Summarize active Bhopal clusters" }),
      })
    );
    expect(okRes.status).toBe(200);
    const data = await okRes.json();
    expect(data.template_mode).toBe(true);
    expect(data.message.text).toContain("Template Mode");

    if (prevGemini) process.env.GEMINI_API_KEY = prevGemini;
    if (prevLlm) process.env.LLM_API_KEY = prevLlm;
  });
});
