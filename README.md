# GRIP — Grievance Root-Cause Intelligence & Repeat-Complaint Prevention

**Live Demo:** [https://grievance-grip.vercel.app/](https://grievance-grip.vercel.app/)

A shadow-mode pilot for **MP CM Helpline 181** (Urban Administration across Bhopal, Indore, Jabalpur, Gwalior, and Ujjain) focused on reducing **repeat complaints** rather than just classifying tickets faster.

## What It Does

- **De-identify & Classify:** Redacts PII (names, phones, IDs), generalizes coordinates to ~1 km grid cells, and classifies multilingual (`hi`, `hinglish`, `en`) grievances across Garbage, Water, Drainage, and Streetlight.
- **Detect Repeat Clusters & Root Causes:** Groups recurring complaints into actionable clusters and generates evidence-backed root-cause suggestions (`"Hypothesis — suggestion only"`).
- **Track Interventions & Impact:** Manages officer-approved fixes through a 5-stage workflow (`Proposed → Approved → In Progress → Monitoring → Closed`) and measures 28-day repeat-complaint reduction with full `audit_log` tracking.

## Tech Stack

- **Frontend (`/web`):** Next.js (App Router, TypeScript), Tailwind CSS, Recharts, Leaflet + OpenStreetMap
- **ML & API Worker (`/worker`):** Python 3.11, FastAPI, `sentence-transformers` (`paraphrase-multilingual-MiniLM-L12-v2`), `scikit-learn`
- **Database & AI:** Supabase Postgres (`pgvector`), OpenAI-compatible LLM endpoint

## Project Structure

- `web/` — Next.js dashboard (Overview, Repeat Intelligence, Cluster Detail, Interventions, Analytics, CSV Upload)
- `worker/` — Synthetic data generator, de-identification, classification, clustering, hypothesis generation, and FastAPI service
- `data/` — Schema (`schema.sql`), taxonomy, metrics, and demonstration datasets

## Privacy & Guardrails

- Runs in **shadow mode** on synthetic, de-identified demonstration data.
- AI only suggests; every officer decision is logged to `audit_log` with evidence citations (`"supported by X of N complaints"`).
