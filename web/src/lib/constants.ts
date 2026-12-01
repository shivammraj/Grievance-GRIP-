/**
 * Shared GRIP configuration constants: clustering thresholds, windows,
 * transparent risk weights, pilot geography, and operational bounds.
 */

export const FIXED_DEMO_REF_DATE = "2026-11-30T23:59:59Z";
export const FIXED_SIMULATION_BASE_DATE = "2026-12-01T10:00:00Z";

export const DEFAULT_THRESHOLDS = {
  /** Minimum cosine similarity to link grievances into the same pattern. */
  similarity_threshold: 0.75,
  /** Cosine similarity threshold to flag near-duplicate 48h reports. */
  duplicate_threshold: 0.92,
  /** Time window in days for repeat & repeat-after-closure linkage. */
  repeat_window_days: 30,
  /** Spatial bucket radius in km (~1 km grid cells). */
  matching_radius_km: 1.0,
  /** Shadow mode enabled by default so AI only suggests actions. */
  shadow_mode_enabled: true,
} as const;

export const THRESHOLD_BOUNDS = {
  similarity: { min: 0.5, max: 0.95 },
  duplicate: { min: 0.8, max: 0.99 },
  windowDays: { min: 7, max: 60 },
  radiusKm: { min: 0.5, max: 3.0 },
} as const;

/** Transparent risk score weights (sum = 100 points). */
export const RISK_WEIGHTS = {
  volumeMax: 30,
  reopenRateMax: 25,
  repeatAfterClosureMax: 20,
  recencyMax: 15,
  durationMax: 10,
} as const;

export const RISK_BANDS = {
  highMin: 65,
  mediumMin: 40,
} as const;

export const PILOT_DISTRICTS = ["Bhopal", "Indore", "Jabalpur", "Gwalior", "Ujjain"] as const;

export const PILOT_SERVICES = ["Garbage", "Water", "Drainage", "Streetlight"] as const;

export const OFFICER_ROLE = "Department Officer, Urban Administration";
export const UPLOAD_MAX_ROWS = 5000;
export const API_RATE_LIMIT_MAX_REQ = 120;
export const API_RATE_LIMIT_WINDOW_MS = 60_000;
