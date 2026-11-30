"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  Bot,
  Send,
  Sparkles,
  X,
  Copy,
  Check,
  RotateCcw,
  Trash2,
  Plus,
  ThumbsUp,
  ThumbsDown,
  ChevronDown,
  ChevronUp,
} from "lucide-react";

const QUICK_PROMPTS = [
  "Why are garbage complaints increasing in Ward 12?",
  "Find recurring water supply issues.",
  "Which clusters have reopened after closure?",
  "Which interventions are overdue?",
  "Summarize Urban Administration performance.",
  "How does GRIP detect repeat complaints?",
];

const WELCOME_TEXT =
  "Hello! I'm GRIP Intelligence. I can help you investigate recurring grievances, understand department performance, analyse complaint data, and answer general questions. What would you like to explore?";

interface EvidenceSnippet {
  id: string;
  title: string;
  summary: string;
}

interface ChatMsg {
  id: string;
  role: "user" | "assistant";
  text: string;
  timestamp: string;
  mode?: "grip_rag" | "general";
  model?: string;
  data_sources?: string[];
  related_cluster_ids?: string[];
  related_complaint_ids?: string[];
  evidence_snippets?: EvidenceSnippet[];
  is_demo_data?: boolean;
  feedback?: "up" | "down" | null;
}

interface ConversationItem {
  id: string;
  title: string;
  updated_at: string;
  messages: ChatMsg[];
}

export function AssistantDrawer({
  open,
  onClose,
  district,
  service,
  pathname,
  initialPrompt,
  onConsumedInitialPrompt,
}: {
  open: boolean;
  onClose: () => void;
  district: string;
  service: string;
  pathname: string;
  initialPrompt?: string;
  onConsumedInitialPrompt?: () => void;
}) {
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [conversationId, setConversationId] = useState<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMsg[]>([
    {
      id: "welcome",
      role: "assistant",
      text: WELCOME_TEXT,
      timestamp: "",
    },
  ]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [expandedEvidence, setExpandedEvidence] = useState<Record<string, boolean>>({});

  const clusterMatch = pathname.match(/^\/clusters\/([^/]+)/);
  const activeClusterId = clusterMatch ? clusterMatch[1] : undefined;

  useEffect(() => {
    if (!open) return;
    fetch("/api/v1/ai/conversations")
      .then((r) => r.json())
      .then((d) => {
        const list: ConversationItem[] = d.conversations || [];
        setConversations(list);
      })
      .catch(() => {});
  }, [open]);

  useEffect(() => {
    if (open && initialPrompt) {
      ask(initialPrompt);
      onConsumedInitialPrompt?.();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialPrompt]);

  if (!open) return null;

  async function ask(questionText: string) {
    const q = questionText.trim();
    if (!q || loading) return;
    setError("");
    const tempUser: ChatMsg = {
      id: `tmp-${Date.now()}`,
      role: "user",
      text: q,
      timestamp: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, tempUser]);
    setInput("");
    setLoading(true);
    try {
      const res = await fetch("/api/v1/ai/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: q,
          conversation_id: conversationId,
          context: {
            page: pathname,
            cluster_id: activeClusterId,
            district,
            service,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Assistant request failed");
      }
      setConversationId(data.conversation_id);
      setMessages((prev) => [...prev, data.message]);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not reach GRIP Intelligence.");
    } finally {
      setLoading(false);
    }
  }

  function startNewConversation() {
    setConversationId(undefined);
    setError("");
    setMessages([
      {
        id: "welcome",
        role: "assistant",
        text: WELCOME_TEXT,
        timestamp: "",
      },
    ]);
  }

  async function clearAllConversations() {
    await fetch("/api/v1/ai/conversations", { method: "DELETE" });
    setConversations([]);
    startNewConversation();
  }

  function handleCopy(id: string, text: string) {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 1500);
  }

  async function sendFeedback(msgId: string, rating: "up" | "down") {
    setMessages((prev) =>
      prev.map((m) => (m.id === msgId ? { ...m, feedback: rating } : m))
    );
    await fetch("/api/v1/ai/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ message_id: msgId, conversation_id: conversationId, rating }),
    });
  }

  const lastUserQuestion = [...messages].reverse().find((m) => m.role === "user")?.text;

  return (
    <div
      className="fixed inset-0 z-50 flex justify-end bg-neutral-900/35"
      role="dialog"
      aria-modal="true"
      aria-label="GRIP Intelligence"
    >
      <div className="w-full max-w-lg bg-white h-full border-l border-[#E7E5E4] flex flex-col">
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-[#E7E5E4] flex items-center justify-between bg-[#FFF7F0]">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-[#D97732] text-white flex items-center justify-center">
              <Bot className="h-4 w-4" aria-hidden="true" />
            </div>
            <div>
              <div className="text-sm font-semibold text-[#252525]">
                GRIP Intelligence
              </div>
              <div className="text-[11px] text-[#737373]">
                {activeClusterId
                  ? `Context: Cluster ${activeClusterId}`
                  : `Context: ${pathname === "/" ? "Overview" : pathname}`}
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1">
            <button
              type="button"
              onClick={startNewConversation}
              title="New conversation"
              className="p-1.5 rounded-lg hover:bg-[#FEF0E3] text-[#252525]"
            >
              <Plus className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={clearAllConversations}
              title="Clear history"
              className="p-1.5 rounded-lg hover:bg-[#FEF0E3] text-[#737373]"
            >
              <Trash2 className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close assistant"
              className="p-1.5 rounded-lg hover:bg-[#FEF0E3] text-[#737373]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Saved Conversations Strip */}
        {conversations.length > 0 && (
          <div className="px-4 py-2 border-b border-[#E7E5E4] bg-[#FAFAF9] flex items-center gap-2 overflow-x-auto">
            <span className="text-[10px] font-medium text-[#737373] shrink-0">History:</span>
            {conversations.slice(0, 5).map((c) => (
              <button
                key={c.id}
                type="button"
                onClick={() => {
                  setConversationId(c.id);
                  setMessages(c.messages);
                }}
                className={`text-[11px] px-2 py-0.5 rounded border truncate max-w-[140px] shrink-0 ${
                  conversationId === c.id
                    ? "bg-[#FEF0E3] border-[#D97732] text-[#252525]"
                    : "bg-white border-[#E7E5E4] text-[#737373]"
                }`}
              >
                {c.title}
              </button>
            ))}
          </div>
        )}

        {/* Quick Prompts */}
        <div className="p-3 border-b border-[#E7E5E4] bg-[#FAFAF9] space-y-1.5">
          <div className="text-[11px] font-medium text-[#737373]">Quick prompts:</div>
          <div className="flex flex-wrap gap-1.5">
            {QUICK_PROMPTS.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => ask(p)}
                className="text-[11px] px-2.5 py-1 rounded-full bg-white border border-[#E7E5E4] text-[#252525] hover:bg-[#FFF7F0] hover:border-[#E89A5A]"
              >
                {p}
              </button>
            ))}
          </div>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {messages.map((m) => (
            <div
              key={m.id}
              className={`rounded-xl p-3.5 text-xs space-y-2 ${
                m.role === "user"
                  ? "bg-[#D97732] text-white ml-10"
                  : "bg-[#FAFAF9] border border-[#E7E5E4] text-[#252525] mr-4"
              }`}
            >
              {m.role === "assistant" && m.id !== "welcome" && (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="inline-flex items-center gap-1 text-[10px] font-medium text-[#D97732] bg-[#FFF7F0] px-2 py-0.5 rounded border border-[#F5D0B5]">
                    <Sparkles className="h-3 w-3" aria-hidden="true" />
                    AI-generated ({m.mode === "grip_rag" ? "GRIP RAG" : "General AI"})
                    {m.is_demo_data ? " • Demo data" : ""}
                  </span>
                  {m.timestamp && (
                    <span className="text-[10px] text-[#737373]">
                      {m.timestamp.slice(11, 19)}
                    </span>
                  )}
                </div>
              )}

              <div className="leading-relaxed whitespace-pre-wrap">{m.text}</div>

              {/* Related Cluster / Complaint IDs */}
              {m.role === "assistant" &&
                ((m.related_cluster_ids && m.related_cluster_ids.length > 0) ||
                  (m.related_complaint_ids && m.related_complaint_ids.length > 0)) && (
                  <div className="flex flex-wrap gap-1.5 pt-1">
                    {m.related_cluster_ids?.map((cid) => (
                      <Link
                        key={cid}
                        href={`/clusters/${cid}`}
                        onClick={onClose}
                        className="px-2 py-0.5 rounded bg-[#FFF7F0] border border-[#E89A5A] text-[#D97732] font-mono text-[10px] hover:bg-[#FEF0E3]"
                      >
                        {cid}
                      </Link>
                    ))}
                    {m.related_complaint_ids?.slice(0, 5).map((cmp) => (
                      <span
                        key={cmp}
                        className="px-1.5 py-0.5 rounded bg-white border border-[#E7E5E4] text-[#737373] font-mono text-[10px]"
                      >
                        {cmp}
                      </span>
                    ))}
                  </div>
                )}

              {/* Expandable "How did GRIP reach this conclusion?" */}
              {m.role === "assistant" &&
                m.evidence_snippets &&
                m.evidence_snippets.length > 0 && (
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedEvidence((prev) => ({ ...prev, [m.id]: !prev[m.id] }))
                      }
                      className="inline-flex items-center gap-1 text-[11px] font-medium text-[#D97732] hover:underline"
                    >
                      {expandedEvidence[m.id] ? (
                        <ChevronUp className="h-3 w-3" />
                      ) : (
                        <ChevronDown className="h-3 w-3" />
                      )}
                      How did GRIP reach this conclusion?
                    </button>
                    {expandedEvidence[m.id] && (
                      <div className="mt-2 space-y-1.5 bg-white p-2.5 rounded-lg border border-[#E7E5E4]">
                        <div className="text-[10px] text-[#737373]">
                          Sources: {m.data_sources?.join(", ")}
                        </div>
                        {m.evidence_snippets.map((ev) => (
                          <div key={ev.id} className="text-[11px] border-t border-[#E7E5E4] pt-1">
                            <strong className="font-mono text-[#D97732]">{ev.id}</strong>:{" "}
                            {ev.summary}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

              {/* Actions: Copy, Regenerate, Feedback */}
              {m.role === "assistant" && m.id !== "welcome" && (
                <div className="flex items-center justify-between pt-1.5 border-t border-[#E7E5E4] text-[#737373]">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleCopy(m.id, m.text)}
                      className="inline-flex items-center gap-1 text-[10px] hover:text-[#252525]"
                    >
                      {copiedId === m.id ? (
                        <Check className="h-3 w-3 text-[#16A34A]" />
                      ) : (
                        <Copy className="h-3 w-3" />
                      )}
                      {copiedId === m.id ? "Copied" : "Copy"}
                    </button>
                    {lastUserQuestion && (
                      <button
                        type="button"
                        onClick={() => ask(lastUserQuestion)}
                        className="inline-flex items-center gap-1 text-[10px] hover:text-[#252525]"
                      >
                        <RotateCcw className="h-3 w-3" />
                        Regenerate
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => sendFeedback(m.id, "up")}
                      aria-label="Rate helpful"
                      className={`p-1 rounded ${
                        m.feedback === "up" ? "text-[#16A34A] bg-green-50" : "hover:text-[#252525]"
                      }`}
                    >
                      <ThumbsUp className="h-3 w-3" />
                    </button>
                    <button
                      type="button"
                      onClick={() => sendFeedback(m.id, "down")}
                      aria-label="Rate not helpful"
                      className={`p-1 rounded ${
                        m.feedback === "down" ? "text-[#DC2626] bg-red-50" : "hover:text-[#252525]"
                      }`}
                    >
                      <ThumbsDown className="h-3 w-3" />
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
          {loading && (
            <div className="text-xs text-[#737373] italic">
              GRIP Intelligence is thinking...
            </div>
          )}
          {error && (
            <div className="text-xs text-[#DC2626] bg-red-50 border border-red-200 rounded-lg p-2.5">
              {error}
            </div>
          )}
        </div>

        {/* Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            ask(input);
          }}
          className="p-3 border-t border-[#E7E5E4] flex gap-2 bg-white"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about GRIP data or any general question..."
            aria-label="Ask GRIP Intelligence"
            className="flex-1 px-3 py-2 text-xs border border-[#E7E5E4] rounded-lg bg-[#FAFAF9] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#D97732]"
          />
          <button
            type="submit"
            disabled={loading || !input.trim()}
            aria-label="Send message"
            className="px-3.5 py-2 rounded-lg bg-[#D97732] text-white hover:bg-[#B85F22] disabled:opacity-40"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
          </button>
        </form>
      </div>
    </div>
  );
}
