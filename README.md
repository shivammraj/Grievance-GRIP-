# GRIP — Grievance Root-Cause Intelligence & Repeat-Complaint Prevention

[![Live Demo](https://img.shields.io/badge/Live%20Demo-grievance--grip.vercel.app-D97732?style=for-the-badge)](https://grievance-grip.vercel.app/)
![Shadow Mode](https://img.shields.io/badge/Governance-Shadow%20Mode%20Pilot-0F9D8A?style=for-the-badge)
![Pilot Scope](https://img.shields.io/badge/MP%20CM%20Helpline%20181-5%20Districts-252525?style=for-the-badge)

> **Live Application:** [https://grievance-grip.vercel.app/](https://grievance-grip.vercel.app/)

---

## How GRIP Meets P1

- **The Problem:** Public grievances on MP CM Helpline 181 frequently recur within 30 days because tickets are closed with generic remarks (`closed ≠ solved`) without resolving underlying infrastructure or operational failures.
- **Why Repeat Reduction (Not Classification Speed):** Classifying tickets faster does not stop citizens from re-filing; GRIP shifts focus to **identifying systemic repeat clusters, verifying root-cause hypotheses, and confirming 28-day post-intervention drops**.

| P1 Success Measure | Definition | Where It Appears in GRIP |
| :--- | :--- | :--- |
| **Taxonomy Classification Macro F1** | Hold-out Macro F1 across Garbage, Water, Drainage, and Streetlight (`data/model_metrics.json`) | **Analytics** (`/analytics` — Model Quality & Confusion Matrix) |
| **Root-Cause Acceptance Rate** | Share of AI-generated hypotheses accepted or edited by officers (`officer_decision`) | **Overview** (`/`) & **Cluster Detail** (`/clusters/[id]`) & **Analytics** (`/analytics`) |
| **Repeat Complaint Rate** | 30-day repeat and repeat-after-closure grievance share across pilot districts | **Overview** (`/`) & **Repeat Intelligence** (`/repeat-intelligence`) |
| **Time to Identify Emerging Issues** | Average days between first complaint in a cluster and surfacing as an emerging pattern | **Overview** (`/`) & **Analytics** (`/analytics`) |
| **Action Closure & 28-Day Impact** | Interventions reaching Closed with verified 28-day before/after complaint reduction | **Interventions** (`/interventions`) & **Analytics** (`/analytics`) |

---

## 6-Step Demo Flow

1. **Executive Overview (`/`):** Review the 30-day repeat-complaint rate KPI, 90-day trend with intervention markers, work queue, and ~1 km concentration map.
2. **Repeat Intelligence (`/repeat-intelligence`):** Filter recurring clusters by district, category, risk level, or search query.
3. **Cluster Investigation (`/clusters/[id]`):** Inspect the transparent risk-score breakdown, `closed ≠ solved` metrics, clickable redacted citations, and accept/edit/reject AI root-cause hypotheses.
4. **Corrective Intervention (`/interventions`):** Create an intervention (gated behind an accepted hypothesis) and track it across `Proposed → Approved → In Progress → Monitoring → Closed`.
5. **Impact & Shadow Mode (`/analytics`):** Compare 28-day before/after recurrence, run **"Simulate 2 weeks later"**, inspect F1/confusion matrix, and review the append-only `audit_log`.
6. **CSV Ingestion (`/upload`):** Upload CSV grievance batches with live PII redaction, ~1 km spatial bucketing, and multilingual classification preview.

---

## Product Preview

![GRIP Overview Dashboard](docs/screenshots/overview.jpg)

![GRIP Cluster Detail View](docs/screenshots/cluster-detail.jpg)

---

## Architecture & Folder Map

```mermaid
flowchart LR
  CSV["Raw Grievances CSV"] --> Ingest["worker/ingest.py (PII Redact + ~1km Grid)"]
  Ingest --> Classify["worker/classify.py (Multilingual Embeddings + F1)"]
  Classify --> Cluster["worker/cluster.py (Union-Find + Risk Score)"]
  Cluster --> Hyp["worker/hypothesize.py (Signals + Template/LLM)"]
  Hyp --> Store["data/ & Supabase Postgres (pgvector)"]
  Store --> Web["web/ Next.js App Router + API Routes"]
  Web --> Officer["Department Officer (Shadow Mode + audit_log)"]
```

- `web/` — Next.js App Router portal (`src/app`, `src/components`, `src/hooks`, `src/lib`, `tests/`, `e2e/`, `Dockerfile`)
- `worker/` — Python FastAPI & NLP pipeline (`ingest.py`, `classify.py`, `cluster.py`, `hypothesize.py`, `main.py`, `constants.py`, `tests/`, `Dockerfile`)
- `data/` — Postgres `schema.sql`, `taxonomy.json`, `settings.json`, `model_metrics.json`, and de-identified pilot artifacts
- `docs/` — [METHODOLOGY.md](docs/METHODOLOGY.md), [DECISIONS.md](docs/DECISIONS.md), and screenshots
- Root governance & quality docs: [SECURITY.md](SECURITY.md), [ACCESSIBILITY.md](ACCESSIBILITY.md), [AUDIT.md](AUDIT.md), [FINAL_REPORT.md](FINAL_REPORT.md)

---

## Quick Start (Fresh Clone)

### One-Command Setup & Run (Web Portal)
```bash
git clone https://github.com/shivammraj/Grievance-GRIP-.git && cd Grievance-GRIP-
cp .env.example .env
npm --prefix web ci
npm --prefix web run dev
```
Open `http://localhost:3000`. The portal works immediately with **no LLM key** (deterministic template mode) and **no Google Maps key** (OpenStreetMap/Leaflet fallback).

### Optional: Python NLP Worker
```bash
cd worker && python -m venv .venv && .\.venv\Scripts\activate && pip install -r requirements.txt
uvicorn main:app --host 0.0.0.0 --port 8000
```

### Cloud Run Container Build
```bash
docker build -f web/Dockerfile -t grip-web .
docker build -f worker/Dockerfile -t grip-worker .
```

### Useful Scripts (`web/`)
- `npm run dev` — Local development server
- `npm run lint` / `npm run typecheck` / `npm run format:check` — Code quality checks
- `npm run test` / `npm run test:coverage` — Vitest unit, API, and `jest-axe` accessibility suite
- `npm run test:e2e` — Playwright end-to-end journey
- `npm run build` — Production Next.js build

---

## Privacy & Governance Guardrails

- **Shadow Mode:** AI outputs carry `"Hypothesis — suggestion only"` and never alter official records automatically.
- **PII Redaction & Grid Generalization:** Raw names, phones, emails, 12-digit IDs, and exact GPS coordinates are redacted/bucketed (`~1 km` `grid_cell_id`) before storage or API output.
- **No Adverse Action:** No automated enforcement or per-officer scoring/ranking.
- **Append-Only Audit Log:** Every officer decision and configuration change writes to `audit_log`.

---

## Testing & Coverage

- **Web (`vitest` + React Testing Library + `jest-axe`):** Run `npm --prefix web run test:coverage` (covers shared utilities, Zod schemas, rate limiting, template fallbacks, API routes, and WCAG `jest-axe` checks; enforces >=85% coverage).
- **Worker (`pytest` + `pytest-cov`):** Run `pytest -v` in `worker/` (covers PII redaction, normalization, language detection, risk score monotonicity/breakdown, signal extraction, clustering, classification, and FastAPI validation/privacy endpoints; enforces >=85% coverage).
- **E2E (`playwright`):** Run `npm --prefix web run test:e2e` to verify the full Overview → Cluster → Hypothesis Accept → Interventions → Analytics Simulate journey.

---

## Limitations & Next Steps

1. **Synthetic Pilot Data:** Current datasets (4,000 grievances across 5 districts) and `Macro F1 = 1.0000` are evaluated on synthetic data; see [docs/METHODOLOGY.md](docs/METHODOLOGY.md).
2. **Real Data Shadow-Mode Trial:** Connect anonymized historical CM Helpline 181 exports to calibrate similarity (`0.75`) and duplicate (`0.92`) thresholds on real multilingual phrasing.
3. **Officer Feedback Loop:** Use recorded `audit_log` accept/edit/reject decisions and 28-day recurrence outcomes to fine-tune domain classifiers and threshold defaults.
