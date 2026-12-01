// Server-only AI client supporting Coarena (OpenAI-compatible) and Google Gemini.
// Never import this in client components.

const RATE_WINDOW_MS = 60_000;
const MAX_REQ_PER_WINDOW = 30;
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

async function callCoarena(
  systemInstruction: string,
  userPrompt: string,
  maxOutputTokens: number
): Promise<GeminiResult> {
  const baseUrl = (process.env.LLM_BASE_URL || "https://coarena.ai/api/v1").replace(/\/$/, "");
  const apiKey = process.env.LLM_API_KEY!;
  const model = process.env.LLM_MODEL || "gemini-3-8-flash";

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
      signal: AbortSignal.timeout(20_000),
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
      error:
        "AI is not configured. Add LLM_API_KEY (Coarena) or GEMINI_API_KEY to the backend environment.",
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

  // Prefer Coarena if LLM_API_KEY is configured, fall back to Google Gemini if GEMINI_API_KEY is configured
  if (process.env.LLM_API_KEY && !process.env.LLM_API_KEY.includes("your-")) {
    const coarenaRes = await callCoarena(systemInstruction, userPrompt, maxOutputTokens);
    if (coarenaRes.ok) return coarenaRes;
    if (!process.env.GEMINI_API_KEY || process.env.GEMINI_API_KEY.includes("your-gemini")) {
      return coarenaRes;
    }
  }

  const configuredModel = process.env.GEMINI_MODEL || "gemini-flash-latest";
  const candidateModels = Array.from(
    new Set([configuredModel, "gemini-flash-latest", "gemini-2.5-flash", "gemini-flash-lite-latest"])
  );
  const apiKey = process.env.GEMINI_API_KEY!;

  let lastError: GeminiResult = {
    ok: false,
    model: configuredModel,
    statusCode: 502,
    error: "Gemini request failed.",
  };

  for (const model of candidateModels) {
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
        signal: AbortSignal.timeout(20_000),
      });

      if (!resp.ok) {
        const errBody = await resp.text();
        lastError = {
          ok: false,
          model,
          statusCode: resp.status,
          error: `Gemini API returned ${resp.status}: ${errBody.slice(0, 220)}`,
        };
        if (resp.status === 503 || resp.status === 404 || resp.status === 429) continue;
        return lastError;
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
        lastError = { ok: false, model, statusCode: 502, error: "Gemini returned an empty response." };
        continue;
      }
      return { ok: true, text, model };
    } catch (err) {
      lastError = {
        ok: false,
        model,
        statusCode: 504,
        error: err instanceof Error ? err.message : "Gemini request failed.",
      };
    }
  }

  return lastError;
}
