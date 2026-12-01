import { NextRequest, NextResponse } from "next/server";
import { API_RATE_LIMIT_MAX_REQ, API_RATE_LIMIT_WINDOW_MS } from "@/lib/constants";
import { logWarn } from "@/lib/logger";

const rateBuckets = new Map<string, number[]>();

/**
 * Extracts a client key from request headers for sliding-window rate limiting.
 */
function getClientKey(req: NextRequest): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "local";
}

/**
 * Enforces an in-memory sliding-window rate limit per client IP and route bucket.
 */
export function checkApiRateLimit(
  req: NextRequest,
  bucketPrefix = "api",
  maxRequests = API_RATE_LIMIT_MAX_REQ,
  windowMs = API_RATE_LIMIT_WINDOW_MS
): NextResponse | null {
  const key = `${bucketPrefix}:${getClientKey(req)}`;
  const now = Date.now();
  const timestamps = (rateBuckets.get(key) || []).filter((t) => now - t <= windowMs);
  if (timestamps.length >= maxRequests) {
    logWarn("rate_limit_exceeded", { bucketPrefix });
    return NextResponse.json(
      { error: "Rate limit exceeded. Please wait before retrying." },
      { status: 429, headers: { "Retry-After": String(Math.ceil(windowMs / 1000)) } }
    );
  }
  timestamps.push(now);
  rateBuckets.set(key, timestamps);
  return null;
}

/**
 * Neutralizes leading formula characters in untrusted user/CSV text.
 */
export function sanitizeFormulaPrefix(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
}

/**
 * Returns a sanitized client error response without leaking stack traces or internal paths.
 */
export function safeErrorResponse(message: string, status = 400): NextResponse {
  return NextResponse.json({ error: message }, { status });
}
