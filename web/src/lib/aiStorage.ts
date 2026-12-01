import fs from "fs";
import os from "os";
import path from "path";
import { DATA_DIR } from "@/lib/gripStore";

const TMP_DATA_DIR = path.join(os.tmpdir(), "grip-data");

export interface StoredMessage {
  id: string;
  role: "user" | "assistant";
  text: string;
  timestamp: string;
  mode?: "grip_rag" | "general";
  model?: string;
  template_mode?: boolean;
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

export interface FeedbackRecord {
  id: number;
  message_id: string;
  conversation_id?: string;
  response_id?: string;
  rating: "up" | "down";
  note?: string;
  coarena_feedback_status: string;
  created_at: string;
}

function resolvePath(filename: string): string {
  const tmpPath = path.join(TMP_DATA_DIR, filename);
  if (fs.existsSync(tmpPath)) return tmpPath;
  return path.join(DATA_DIR, filename);
}

function safeRead<T>(filename: string, fallback: T): T {
  try {
    const p = resolvePath(filename);
    if (!fs.existsSync(/*turbopackIgnore: true*/ p)) return fallback;
    return JSON.parse(fs.readFileSync(/*turbopackIgnore: true*/ p, "utf-8")) as T;
  } catch {
    return fallback;
  }
}

function safeWrite(filename: string, data: unknown): void {
  const raw = JSON.stringify(data, null, 2);
  try {
    fs.writeFileSync(path.join(DATA_DIR, filename), raw, "utf-8");
  } catch {
    try {
      fs.mkdirSync(TMP_DATA_DIR, { recursive: true });
      fs.writeFileSync(path.join(TMP_DATA_DIR, filename), raw, "utf-8");
    } catch {
      // Ignore if neither DATA_DIR nor os.tmpdir is writable
    }
  }
}

export function readConversations(): ConversationRecord[] {
  return safeRead<ConversationRecord[]>("ai_conversations.json", []);
}

export function writeConversations(items: ConversationRecord[]): void {
  safeWrite("ai_conversations.json", items);
}

export function readFeedbackLog(): FeedbackRecord[] {
  return safeRead<FeedbackRecord[]>("ai_feedback.json", []);
}

export function writeFeedbackLog(items: FeedbackRecord[]): void {
  safeWrite("ai_feedback.json", items);
}
