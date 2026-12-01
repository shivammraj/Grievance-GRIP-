# GRIP — Grievance Root-Cause Intelligence & Repeat-Complaint Prevention

[![Live Demo](https://img.shields.io/badge/Live%20Demo-grievance--grip.vercel.app-D97732?style=for-the-badge)](https://grievance-grip.vercel.app/)
![Shadow Mode](https://img.shields.io/badge/Governance-Shadow%20Mode%20Pilot-0F9D8A?style=for-the-badge)
![Pilot Scope](https://img.shields.io/badge/MP%20CM%20Helpline%20181-5%20Districts-252525?style=for-the-badge)

> **Live Application:** [https://grievance-grip.vercel.app/](https://grievance-grip.vercel.app/)

GRIP is a shadow-mode civic intelligence pilot for **MP CM Helpline 181** (Urban Administration across **Bhopal, Indore, Jabalpur, Gwalior, and Ujjain**) designed to **reduce repeat complaints** by uncovering systemic root causes—rather than merely closing tickets faster.

---

## What GRIP Does

1. **De-identify & Classify:** Automatically redacts PII (names, phone numbers, Aadhaar/email IDs), generalizes GPS coordinates to ~1 km grid cells (`grid_cell_id`), and classifies multilingual (`hi`, `hinglish`, `en`) grievances across **Sanitation (Garbage)**, **Water Supply**, **Drainage**, and **Street Lighting**.
2. **Detect Repeat Clusters & Root Causes:** Groups recurring complaints across ~1 km spatial cells and 30-day windows into risk-scored clusters, surfacing evidence-backed root-cause suggestions marked **`"Hypothesis — suggestion only"`**.
3. **Track Interventions & 28-Day Impact:** Enables officers to accept/edit/reject AI suggestions, drive corrective actions through a 5-stage workflow (`Proposed → Approved → In Progress → Monitoring → Closed`), and verify 28-day recurrence drops with full `audit_log` traceability.

---

## Product Preview

### 1. Executive Overview & Concentration Map
Tracks total vs. repeat complaint trends, intervention pipeline breakdown, high-priority repeat clusters, and ~1 km grid-cell hotspots across all 5 pilot districts.

![GRIP Overview Dashboard](docs/screenshots/overview.jpg)

### 2. Cluster Root-Cause Investigation (`closed ≠ solved`)
Reveals transparent risk-score breakdowns, spatial clustering rationale, reopen rates after closure, and ~1 km grid-cell boundaries without exposing citizen GPS.

![GRIP Cluster Detail View](docs/screenshots/cluster-detail.jpg)

---

## Platform Overview

| Layer | Technologies | Purpose |
| :--- | :--- | :--- |
| **Web Portal (`/web`)** | Next.js (App Router, TypeScript), Tailwind CSS, Recharts, Google Maps / Leaflet | Overview, Repeat Intelligence, Cluster Detail, Interventions Kanban, Analytics, CSV Upload, and GRIP AI Assistant |
| **ML & NLP Worker (`/worker`)** | Python, FastAPI, `sentence-transformers` (`paraphrase-multilingual-MiniLM-L12-v2`), `scikit-learn` | PII redaction, multilingual classification, connected-component clustering, and signal-backed hypothesis generation |
| **Data & Governance (`/data`)** | Supabase Postgres (`pgvector`), `schema.sql`, `audit_log` | De-identified storage, clustering thresholds, officer decision audit trails, and 28-day post-fix verification |

---

## Privacy & Governance Guardrails

- **Shadow Mode by Default:** AI only suggests (`"Hypothesis — suggestion only"`); every officer action requires human approval and writes to `audit_log`.
- **Zero Raw PII Exposure:** Raw citizen IDs, phone numbers, names, and exact GPS coordinates never appear in cleaned datasets, APIs, or UI views.
- **Evidence-First Decisions:** Every insight cites supporting counts (`"supported by X of N complaints"`) rather than synthetic confidence percentages.
