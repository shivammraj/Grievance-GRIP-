# Architecture & Design Decisions (`docs/DECISIONS.md`)

## ADR-001: Reducing Repeat Complaints Instead of Ticket Speed
- **Decision:** Optimize the platform around repeat-complaint rate, reopen-after-closure rate (`closed ≠ solved`), and 28-day post-intervention recurrence rather than average ticket closing speed.
- **Rationale:** MP CM Helpline 181 tickets closed with generic remarks (`"disposed"`, `"निस्तारित"`) frequently return within 30 days. Tracking recurrence prevents premature closures.

## ADR-002: ~1 km Spatial Grid Bucketing Instead of Exact GPS Storage
- **Decision:** Quantize latitude/longitude to 2 decimal places (`CELL_<lat>_<lng>`, ~1 km²) during ingestion (`worker/ingest.py`, `web/src/app/api/upload/route.ts`) and drop raw coordinates.
- **Rationale:** Protects citizen privacy while preserving neighborhood-level spatial clustering accuracy.

## ADR-003: Connected-Component Clustering Over Unbounded Topic Modeling
- **Decision:** Group complaints using thresholded cosine similarity (`>= 0.75`), matching category, ~1 km cell proximity, and a 30-day window via Union-Find (`worker/cluster.py`).
- **Rationale:** Deterministic, explainable grouping where every cluster exposes exact threshold provenance (`Why GRIP grouped these`) and minimizes false clustering of unrelated noise complaints (`0.57%` noise rate on benchmark data).

## ADR-004: Shadow Mode + Mandatory Officer Approval
- **Decision:** Require explicit `accepted` or `edited` officer decision on at least one root-cause hypothesis before an intervention can be created (`/api/interventions`), logging every mutation to `audit_log`.
- **Rationale:** Ensures human accountability, blocks autonomous adverse actions, and measures AI usefulness via officer acceptance rate.

## ADR-005: Deterministic Template Fallbacks for Zero-Key & Offline Resilience
- **Decision:** Wrap external LLM calls (`web/src/lib/gemini.ts`) with a 10s timeout, one retry, and deterministic template-mode fallbacks (`web/src/lib/aiTemplates.ts`), plus `/tmp/grip-data` fallback writes in `gripStore.ts`.
- **Rationale:** Guarantees the portal runs cleanly in read-only cloud containers (Vercel / Cloud Run) and without requiring live LLM keys for core workflows.
