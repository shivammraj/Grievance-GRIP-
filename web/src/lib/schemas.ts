import { z } from "zod";
import { THRESHOLD_BOUNDS, UPLOAD_MAX_ROWS } from "@/lib/constants";

export const SettingsUpdateSchema = z.object({
  similarity_threshold: z
    .number()
    .min(THRESHOLD_BOUNDS.similarity.min)
    .max(THRESHOLD_BOUNDS.similarity.max)
    .optional(),
  duplicate_threshold: z
    .number()
    .min(THRESHOLD_BOUNDS.duplicate.min)
    .max(THRESHOLD_BOUNDS.duplicate.max)
    .optional(),
  repeat_window_days: z
    .number()
    .int()
    .min(THRESHOLD_BOUNDS.windowDays.min)
    .max(THRESHOLD_BOUNDS.windowDays.max)
    .optional(),
  matching_radius_km: z
    .number()
    .min(THRESHOLD_BOUNDS.radiusKm.min)
    .max(THRESHOLD_BOUNDS.radiusKm.max)
    .optional(),
  shadow_mode_enabled: z.boolean().optional(),
  rerun: z.boolean().optional(),
});

export const HypothesisDecisionSchema = z.object({
  decision: z.enum(["accepted", "edited", "rejected"]),
  note: z.string().max(1000).optional(),
  edited_label: z.string().max(300).optional(),
});

export const CreateInterventionSchema = z.object({
  cluster_id: z.string().trim().min(1).max(64),
  hypothesis_id: z.string().trim().max(64).nullable().optional(),
  action: z.string().trim().min(1).max(500),
  owner_unit: z.string().trim().max(200).optional(),
  priority: z.enum(["low", "medium", "high", "critical"]).optional(),
  due_date: z.string().max(32).nullable().optional(),
});

export const UpdateInterventionSchema = z.object({
  status: z.enum(["Proposed", "Approved", "In Progress", "Monitoring", "Closed"]).optional(),
  work_note: z.string().max(1000).optional(),
  reopen: z.boolean().optional(),
});

export const UploadRowSchema = z.object({
  complaint_id: z.string().max(100).optional().default(""),
  description: z.string().max(4000).optional().default(""),
  category: z.string().max(100).optional(),
  department: z.string().max(120).optional(),
  ward: z.string().max(120).optional(),
  district: z.string().max(100).optional(),
  latitude: z.string().max(40).optional(),
  longitude: z.string().max(40).optional(),
  submitted_at: z.string().max(64).optional(),
  status: z.string().max(64).optional(),
  closed_at: z.string().max(64).optional(),
  reopened_count: z.string().max(16).optional(),
  citizen_reference: z.string().max(120).optional(),
});

export const UploadPayloadSchema = z.object({
  rows: z.array(UploadRowSchema).min(1).max(UPLOAD_MAX_ROWS),
  filename: z.string().max(255).optional(),
});

export const AiChatSchema = z.object({
  question: z.string().trim().min(1).max(4000),
  conversation_id: z.string().max(80).optional(),
  context: z
    .object({
      page: z.string().max(200).optional(),
      cluster_id: z.string().max(64).optional(),
      district: z.string().max(80).optional(),
      service: z.string().max(80).optional(),
    })
    .optional(),
});

export const AiFeedbackSchema = z.object({
  message_id: z.string().trim().min(1).max(80),
  conversation_id: z.string().max(80).optional(),
  response_id: z.string().max(120).optional(),
  rating: z.enum(["up", "down"]),
  note: z.string().max(500).optional(),
});

export const AiClusterRequestSchema = z.object({
  cluster_id: z.string().trim().min(1).max(64),
});

export const AiComplaintRequestSchema = z.object({
  text: z.string().trim().min(1).max(4000),
});
