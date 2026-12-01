# Security Policy — GRIP (MP CM Helpline 181 Pilot)

## Data Handling & Privacy Guardrails
- **Synthetic & De-identified Data Only:** All pilot datasets are synthetic or de-identified before leaving the ingestion boundary (`worker/ingest.py`, `web/src/app/api/upload/route.ts`).
- **Automated Redaction:** Phone numbers (`+91` / 10-digit), 12-digit Aadhaar-like IDs, email addresses, and Hindi/English/Hinglish honorific names (`Shri`, `Smt`, `Mr`, `Ms`, `श्री`, `श्रीमती`, `सुश्री`) are replaced with `[PHONE]`, `[ID]`, `[EMAIL]`, and `[NAME]`.
- **Location Generalization:** Exact GPS coordinates (`lat`, `lng`) are converted to ~1 km `grid_cell_id` buckets (`CELL_<lat2>_<lng2>`). Raw coordinates and raw `citizen_id` never enter `complaints_clean.csv`, database tables, or API JSON responses.
- **Citizen Hashing:** Citizen identifiers are irreversibly hashed with SHA-256 (`CITIZEN_HASH_SALT`).
- **Shadow Mode & Human-in-the-Loop:** AI outputs are advisory hypotheses (`"Hypothesis — suggestion only"`). GRIP performs **zero automated adverse actions** against citizens or field officers and maintains no per-officer rankings.
- **Append-Only Audit Trail:** Every officer decision (`accept`, `edit`, `reject`, `create_intervention`, `update_settings`, `toggle_shadow_mode`) is appended to `audit_log`; no API route exposes update or delete operations for audit history.

## Application Security Controls
- **Input Validation:** Strict runtime schema validation using `zod` (`web/src/lib/schemas.ts`) and `pydantic` (`worker/main.py`).
- **CSV Injection Defense:** Exported CSV cells neutralize leading formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`) via `escapeCsvCell`, and ingested CSVs cap uploads at 5,000 rows / 10 MB.
- **HTTP Security Headers:** `Strict-Transport-Security`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, and `Permissions-Policy`.
- **Rate Limiting & CORS:** Sliding-window per-IP rate limiting on web API routes and worker ingestion endpoints; worker CORS restricted to the configured `WEB_ORIGIN`.
- **Secrets Management:** `.env` and `.env.local` are gitignored. Production secrets (`GEMINI_API_KEY`, `LLM_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`) are injected via Cloud Run / Vercel environment variables or Secret Manager.

## Reporting a Security Issue
Please report suspected vulnerabilities privately to the repository maintainer (`shivammraj.in@gmail.com`) rather than opening a public issue. We aim to acknowledge reports within 48 hours.
