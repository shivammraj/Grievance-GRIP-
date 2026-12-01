import { NextRequest, NextResponse } from "next/server";
import { appendAuditLog } from "@/lib/gripStore";
import { callGemini } from "@/lib/gemini";
import { isGripQuery, retrieveGripContext } from "@/lib/rag";
import { AiChatSchema } from "@/lib/schemas";
import { checkApiRateLimit, safeErrorResponse } from "@/lib/security";
import {
  ConversationRecord,
  readConversations,
  StoredMessage,
  writeConversations,
} from "@/lib/aiStorage";
import { buildTemplateChatReply } from "@/lib/aiTemplates";

export async function POST(req: NextRequest): Promise<NextResponse> {
  const limited = checkApiRateLimit(req, "ai-chat", 40);
  if (limited) return limited;

  try {
    const parsed = AiChatSchema.safeParse(await req.json());
    if (!parsed.success) {
      return safeErrorResponse("Invalid chat request payload.", 400);
    }

    const { question, conversation_id, context } = parsed.data;
    const gripMode = isGripQuery(question, context);
    const nowIso = new Date().toISOString();

    let systemPrompt =
      "You are GRIP Intelligence operating in General AI Assistant mode. Answer clearly and concisely. Never invent GRIP grievance data.";
    let userPrompt = question;
    let ragResult: ReturnType<typeof retrieveGripContext> | null = null;

    if (gripMode) {
      ragResult = retrieveGripContext(question, context);
      systemPrompt = [
        "You are GRIP Intelligence for the GRIP Urban Administration platform.",
        "Answer using ONLY the retrieved GRIP context below.",
        "Cite exact Cluster IDs, Complaint IDs, and Intervention IDs.",
        "Present root causes as AI-generated hypotheses requiring officer verification.",
        "Never invent records or blame individual officers or citizens.",
      ].join(" ");
      userPrompt = JSON.stringify({
        question,
        page_context: context || {},
        retrieved_documents: ragResult.docs.map((d) => ({
          id: d.id,
          source: d.source,
          title: d.title,
          content: d.content,
        })),
      });
    }

    const gemini = await callGemini(systemPrompt, userPrompt, 900);
    const templateMode = !gemini.ok || !gemini.text;
    const replyText = templateMode
      ? buildTemplateChatReply(
          question,
          gripMode,
          ragResult?.docs || [],
          ragResult?.dataSources || ["GRIP Template Fallback"]
        )
      : gemini.text!;
    const usedModel = templateMode ? "deterministic-template-mode" : gemini.model;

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
      template_mode: templateMode,
      data_sources: ragResult
        ? ragResult.dataSources
        : [templateMode ? "Template Fallback" : "General Knowledge (Gemini)"],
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

    const convs: ConversationRecord[] = readConversations();
    const convId = conversation_id || `CONV-${Date.now()}`;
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

    appendAuditLog("ai_chat", "ai_conversations", convId, null, {
      mode: assistantMsg.mode,
      model: usedModel,
      template_mode: templateMode,
      question_preview: question.slice(0, 80),
      related_clusters: assistantMsg.related_cluster_ids,
    });

    return NextResponse.json({
      conversation_id: convId,
      message: assistantMsg,
      template_mode: templateMode,
    });
  } catch {
    return safeErrorResponse("Invalid chat request.", 400);
  }
}
