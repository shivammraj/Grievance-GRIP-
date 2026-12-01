/**
 * Structured JSON logger for server routes and operational diagnostics.
 */

type LogLevel = "info" | "warn" | "error";

function emit(level: LogLevel, event: string, meta?: Record<string, unknown>): void {
  const payload = JSON.stringify({
    timestamp: new Date().toISOString(),
    level,
    service: "grip-web",
    event,
    ...(meta || {}),
  });
  if (level === "error") {
    console.error(payload);
  } else if (level === "warn") {
    console.warn(payload);
  } else {
    console.info(payload);
  }
}

export function logInfo(event: string, meta?: Record<string, unknown>): void {
  emit("info", event, meta);
}

export function logWarn(event: string, meta?: Record<string, unknown>): void {
  emit("warn", event, meta);
}

export function logError(event: string, meta?: Record<string, unknown>): void {
  emit("error", event, meta);
}
