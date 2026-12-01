/**
 * Server-only AI client supporting Coarena (OpenAI-compatible) and Google Gemini.
 * Implements 10s request timeout, single retry on transient failure, and rate limiting.
 */

import { logWarn } from "@/lib/logger";

const RATE_WINDOW_MS = 60_000;
const MAX_REQ_PER_WINDOW = 30;
const LLM_TIMEOUT_MS = 10_000;
const requestTimestamps: number[] = [];

export function isAiConfigured(): boolean {
  const coarenaKey = process.env.LLM_API_KEY || "";
  const geminiKey = process.env.GEMINI_API_KEY || "";
  return Boolean(
    (coarenaKey && !coarenaKey.includes("your-")) ||
    (geminiKey && !geminiKey.includes("your-gemini"))
  );
}

export function getActiveModel(): string {
  if (process.env.LLM_API_KEY && !process.env.LLM_API_KEY.includes("your-")) {
    return process.env.LLM_MODEL || "gemini-3-8-flash";
  }
  return process.env.GEMINI_MODEL || "gemini-flash-latest";
}

function checkRateLimit(): boolean {
  const now = Date.now();
  while (requestTimestamps.length > 0 && now - requestTimestamps[0] > RATE_WINDOW_MS) {
    requestTimestamps.shift();
  }
  if (requestTimestamps.length >= MAX_REQ_PER_WINDOW) {
    return false;
  }
  requestTimestamps.push(now);
  return true;
}

export interface GeminiResult {
  ok: boolean;
  text?: string;
  model: string;
  responseId?: string;
  error?: string;
  statusCode?: number;
}

async function runWithSingleRetry(fn: () => Promise<GeminiResult>): Promise<GeminiResult> {
  const first = await fn();
  if (first.ok) return first;
  if (first.statusCode && first.statusCode < 500 && first.statusCode !== 429) {
    return first;
  }
  logWarn("llm_retry_attempt", { model: first.model, statusCode: first.statusCode });
  return fn();
}

async function callCoarena(
  systemInstruction: string,
  userPrompt: string,
  maxOutputTokens: number
): Promise<GeminiResult> {
  const baseUrl = (process.env.LLM_BASE_URL || "https://coarena.ai/api/v1").replace(/\/$/, "");
  const apiKey = process.env.LLM_API_KEY!;
  const model = process.env.LLM_MODEL || "gemini-3-8-flash";

  return runWithSingleRetry(async () => {
    try {
      const resp = await fetch(`${baseUrl}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        body: JSON.stringify({
          model,
          temperature: 0.25,
          max_tokens: maxOutputTokens,
          messages: [
            { role: "system", content: systemInstruction },
            { role: "user", content: userPrompt.slice(0, 18000) },
          ],
        }),
        signal: AbortSignal.timeout(LLM_TIMEOUT_MS),
      });

      if (!resp.ok) {
        const errBody = await resp.text();
        return {
          ok: false,
          model,
          statusCode: resp.status,
          error: `Coarena API returned ${resp.status}: ${errBody.slice(0, 220)}`,
        };
      }

      const data = (await resp.json()) as {
        id?: string;
        choices?: Array<{ message?: { content?: string } }>;
      };
      const text = data.choices?.[0]?.message?.content?.trim() || "";
      if (!text) {
        return { ok: false, model, statusCode: 502, error: "Coarena returned an empty response." };
      }
      return { ok: true, text, model, responseId: data.id };
    } catch (err) {
      return {
        ok: false,
        model,
        statusCode: 504,
        error: err instanceof Error ? err.message : "Coarena request failed.",
      };
    }
  });
}

async function callGoogleGeminiSingle(
  model: string,
  apiKey: string,
  systemInstruction: string,
  userPrompt: string,
  maxOutputTokens: number
): Promise<GeminiResult> {
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent`;

  try {
    const resp = await fetch(endpoint, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "X-goog-api-key": apiKey,
      },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: systemInstruction }] },
        contents: [{ role: "user", parts: [{ text: userPrompt.slice(0, 18000) }] }],
        generationConfig: { temperature: 0.25, maxOutputTokens },
      }),
      signal: AbortSignal.timeout(LLM_TIMEOUT_MS),
    });

    if (!resp.ok) {
      const errBody = await resp.text();
      return {
        ok: false,
        model,
        statusCode: resp.status,
        error: `Gemini API returned ${resp.status}: ${errBody.slice(0, 220)}`,
      };
    }

    const data = (await resp.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text =
      data.candidates?.[0]?.content?.parts
        ?.map((p) => p.text || "")
        .join("")
        .trim() || "";

    if (!text) {
      return { ok: false, model, statusCode: 502, error: "Gemini returned an empty response." };
    }
    return { ok: true, text, model };
  } catch (err) {
    return {
      ok: false,
      model,
      statusCode: 504,
      error: err instanceof Error ? err.message : "Gemini request failed.",
    };
  }
}

export async function callGemini(
  systemInstruction: string,
  userPrompt: string,
  maxOutputTokens = 900
): Promise<GeminiResult> {
  if (!isAiConfigured()) {
    return {
      ok: false,
      model: getActiveModel(),
      statusCode: 503,
      error: "AI key not configured — template mode active.",
    };
  }

  if (!checkRateLimit()) {
    return {
      ok: false,
      model: getActiveModel(),
      statusCode: 429,
      error: "Rate limit reached. Please wait a few seconds before sending another AI request.",
    };
  }

  if (process.env.LLM_API_KEY && !process.env.LLM_API_KEY.includes("your-")) {
    const coarenaRes = await callCoarena(systemInstruction, userPrompt, maxOutputTokens);
    if (coarenaRes.ok) return coarenaRes;
    if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY.includes("your-gemini")) {
      return coarenaRes;
    }
  }

  const configuredModel = process.env.GEMINI_MODEL || "gemini-flash-latest";
  const candidateModels = Array.from(
    new Set([
      configuredModel,
      "gemini-flash-latest",
      "gemini-2.5-flash",
      "gemini-flash-lite-latest",
    ])
  );
  const apiKey = process.env.GEMINI_API_KEY!;

  let lastError: GeminiResult = {
    ok: false,
    model: configuredModel,
    statusCode: 502,
    error: "Gemini request failed.",
  };

  for (const model of candidateModels) {
    const res = await runWithSingleRetry(() =>
      callGoogleGeminiSingle(model, apiKey, systemInstruction, userPrompt, maxOutputTokens)
    );
    if (res.ok) return res;
    lastError = res;
    if (res.statusCode === 503 || res.statusCode === 404 || res.statusCode === 429) {
      continue;
    }
    return res;
  }

  return lastError;
}
