# GRIP — Grievance Root-Cause Intelligence & Repeat-Complaint Prevention

Pilot system for **MP CM Helpline 181** (Urban Administration: Garbage, Water, Drainage, Streetlight across Bhopal, Indore, Jabalpur, Gwalior, and Ujjain) running in **shadow mode**.

## Quick Start

### 1. Environment
Copy `.env.example` to `.env` (and `web/.env.local` if using Supabase):
```bash
cp .env.example .env
```
Configured by default to use Coarena's OpenAI-compatible API (`https://coarena.ai/api/v1`).

### 2. Python Worker & Demo Data Pipeline
```bash
cd worker
.\.venv\Scripts\python.exe run_pipeline.py
```
To run the FastAPI worker (needed for live CSV upload & re-clustering):
```bash
.\.venv\Scripts\uvicorn.exe main:app --reload --port 8000
```
To run unit tests:
```bash
.\.venv\Scripts\pytest.exe -v
```

### 3. Next.js Web App
```bash
cd web
npm install
npm run dev
```
Open `http://localhost:3000`.

### 4. Optional: Seed Supabase Postgres
Run `data/schema.sql` in your Supabase SQL Editor, set `NEXT_PUBLIC_SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` in `.env`, then run:
```bash
cd worker
.\.venv\Scripts\python.exe seed.py
```

## Privacy & Guardrails
- **Demonstration data** footer on every page; **Shadow mode** banner on every view.
- Raw text, exact GPS coordinates, and raw `citizen_id` never enter `complaints_clean.csv`, the DB, or any API response.
- Every AI output carries `"Hypothesis — suggestion only"` and `"supported by X of N complaints"`.
- Every officer action writes to `audit_log`.
# Grievance-GRIP- 
