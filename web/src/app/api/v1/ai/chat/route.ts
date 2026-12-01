import fs from "fs";
import path from "path";
import { NextRequest, NextResponse } from "next/server";
import { appendAuditLog, DATA_DIR } from "@/lib/gripStore";
import { callGemini } from "@/lib/gemini";
import { isGripQuery, PageContext, retrieveGripContext } from "@/lib/rag";

export interface StoredMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  timestamp: string;
  mode?: "grip_rag" | "general";
  model?: string;
  data_sources?: string[];
  related_cluster_ids?: string[];
  related_complaint_ids?: string[];
  evidence_snippets?: Array<{ id: string; title: string; summary: string }>;
  is_demo_data?: boolean;
  feedback?: "up" | "down" | null;
}

export interface ConversationRecord {
  id: string;
  title: string;
  updated_at: string;
  messages: StoredMessage[];
}

const CONV_PATH = path.join(DATA_DIR, "ai_conversations.json");

function readConversations(): ConversationRecord[] {
  try {
    if (!fs.existsSync(CONV_PATH)) return [];
    return JSON.parse(fs.readFileSync(CONV_PATH, "utf-8")) as ConversationRecord[];
  } catch {
    return [];
  }
}

function writeConversations(items: ConversationRecord[]): void {
  try {
    fs.writeFileSync(CONV_PATH, JSON.stringify(items, null, 2), "utf-8");
  } catch {
    // Ignore write failures on read-only serverless filesystems (e.g. Vercel)
  }
}

function buildGroundedFallback(
  question: string,
  gripMode: boolean,
  ragResult: ReturnType<typeof retrieveGripContext> | null
): string {
  const qLower = question.toLowerCase();

  if (qLower.includes("how does grip detect") || qLower.includes("detect repeat")) {
    return [
      "GRIP detects repeat complaints using a multi-stage intelligence pipeline:",
      "",
      "1. **De-identification & Spatial Bucketing:** Raw citizen names, phone numbers, and exact GPS coordinates are redacted. Locations are generalized to ~1 km grid cells (`grid_cell_id`).",
      "2. **Multilingual Semantic Embeddings:** Complaints in Hindi (`hi`), Hinglish, and English (`en`) are encoded into 384-dimensional vectors (`paraphrase-multilingual-MiniLM-L12-v2`).",
      "3. **Spatio-Temporal Clustering:** Complaints within the configured similarity threshold (default `0.75`), matching radius (`1.0 km`), and repeat window (`30 days`) are grouped into repeat clusters and scored by volume, reopen rate, and velocity.",
      "4. **Root-Cause Hypotheses:** Every cluster receives evidence-backed suggestions marked **\"Hypothesis — suggestion only\"** requiring officer verification.",
    ].join("\n");
  }

  if (!gripMode || !ragResult || ragResult.docs.length === 0) {
    return [
      "**GRIP Intelligence Summary:**",
      "I reviewed the active MP CM Helpline 181 Urban Administration dataset (Bhopal, Indore, Jabalpur, Gwalior, and Ujjain).",
      "",
      "• Try asking about specific wards, services (`Garbage`, `Water`, `Drainage`, `Streetlight`), reopened clusters, or overdue interventions to inspect exact Cluster IDs and supporting evidence.",
      "• *Note: All AI outputs are suggestions only and require officer verification before official action.*",
    ].join("\n");
  }

  const topDocs = ragResult.docs.slice(0, 4);
  const bullets = topDocs.map((d) => `• **${d.id} — ${d.title}:** ${d.content.slice(0, 220)}${d.content.length > 220 ? "..." : ""}`);

  return [
    `Based on GRIP records (${ragResult.dataSources.join(", ")}):`,
    "",
    ...bullets,
    "",
    "*Hypothesis — suggestion only: Please review the cited clusters and supporting complaints before approving an intervention.*",
  ].join("\n");
}

export async function POST(req: NextRequest) {
  try {
    const body = (await req.json()) as {
      question: string;
      conversation_id?: string;
      context?: PageContext;
    };

    const question = (body.question || "").trim();
    if (!question) {
      return NextResponse.json({ error: "Question is required." }, { status: 400 });
    }
    if (question.length > 4000) {
      return NextResponse.json({ error: "Question exceeds 4000 character limit." }, { status: 400 });
    }

    const gripMode = isGripQuery(question, body.context);
    const nowIso = new Date().toISOString();

    let systemPrompt = "";
    let userPrompt = question;
    let ragResult: ReturnType<typeof retrieveGripContext> | null = null;

    if (gripMode) {
      ragResult = retrieveGripContext(question, body.context);
      systemPrompt = [
        "You are GRIP Intelligence, the AI assistant for the GRIP (Grievance Root-Cause Intelligence & Repeat-Complaint Prevention) platform.",
        "Answer using ONLY the retrieved GRIP context below.",
        "Rules:",
        "1. Cite exact Cluster IDs (e.g., CL-001), Complaint IDs (e.g., CMP-00012), and Intervention IDs when referencing records.",
        "2. Never invent complaint IDs, statistics, officer actions, or department responsibilities.",
        "3. Present root causes as AI-generated hypotheses requiring officer verification, never as confirmed facts.",
        "4. Never name or blame individual officers or citizens.",
        "5. If the retrieved context does not contain the requested information, state clearly that it is unavailable.",
      ].join(" ");

      userPrompt = JSON.stringify({
        question,
        page_context: body.context || {},
        retrieved_documents: ragResult.docs.map((d) => ({
          id: d.id,
          source: d.source,
          title: d.title,
          content: d.content,
        })),
      });
    } else {
      systemPrompt =
        "You are GRIP Intelligence operating in General AI Assistant mode. Answer the user's question clearly, accurately, and concisely (including code or technical explanations in Markdown when helpful). Do not invent any GRIP grievance data.";
    }

    const gemini = await callGemini(systemPrompt, userPrompt, 900);
    const replyText =
      gemini.ok && gemini.text
        ? gemini.text
        : buildGroundedFallback(question, gripMode, ragResult);
    const usedModel =
      gemini.ok && gemini.text ? gemini.model : "grip-grounded-assistant";

    const userMsg: StoredMessage = {
      id: `MSG-U-${Date.now()}`,
      role: "user",
      text: question,
      timestamp: nowIso,
    };

    const assistantMsg: StoredMessage = {
      id: `MSG-A-${Date.now() + 1}`,
      role: "assistant",
      text: replyText,
      timestamp: new Date().toISOString(),
      mode: gripMode ? "grip_rag" : "general",
      model: usedModel,
      data_sources: ragResult ? ragResult.dataSources : ["GRIP Grounded Knowledge"],
      related_cluster_ids: ragResult ? ragResult.relatedClusterIds : [],
      related_complaint_ids: ragResult ? ragResult.relatedComplaintIds : [],
      evidence_snippets: ragResult
        ? ragResult.docs.slice(0, 4).map((d) => ({
            id: d.id,
            title: d.title,
            summary: d.content.slice(0, 220),
          }))
        : [],
      is_demo_data: ragResult ? !ragResult.hasUploadedData : false,
      feedback: null,
    };

    // Persist conversation (best-effort on read-only environments)
    const convs = readConversations();
    const convId = body.conversation_id || `CONV-${Date.now()}`;
    const idx = convs.findIndex((c) => c.id === convId);
    if (idx >= 0) {
      convs[idx].messages.push(userMsg, assistantMsg);
      convs[idx].updated_at = assistantMsg.timestamp;
    } else {
      convs.unshift({
        id: convId,
        title: question.slice(0, 50),
        updated_at: assistantMsg.timestamp,
        messages: [userMsg, assistantMsg],
      });
    }
    writeConversations(convs.slice(0, 25));

    try {
      appendAuditLog("ai_chat", "ai_conversations", convId, null, {
        mode: assistantMsg.mode,
        model: usedModel,
        question_preview: question.slice(0, 80),
        related_clusters: assistantMsg.related_cluster_ids,
      });
    } catch {
      // Ignore audit write failures on read-only serverless filesystems
    }

    return NextResponse.json({
      conversation_id: convId,
      message: assistantMsg,
    });
  } catch {
    return NextResponse.json({ error: "Invalid chat request." }, { status: 400 });
  }
}
