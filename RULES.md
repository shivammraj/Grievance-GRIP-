# GRIP — Global Rules

**PROJECT:** GRIP — Grievance Root-Cause Intelligence & Repeat-Complaint Prevention  
**GOAL:** Fewer REPEAT complaints on MP CM Helpline 181 — NOT just faster ticket classification.  
**PILOT:** One department (Urban Administration: garbage, water supply, drainage, streetlight), 5 districts (Bhopal, Indore, Jabalpur, Gwalior, Ujjain), shadow mode.

## STACK
- `/web`: Next.js (App Router, TypeScript), Tailwind, Recharts, Leaflet + OpenStreetMap (load Leaflet client-side only, `ssr:false`)
- `/worker`: Python 3.11, FastAPI, `sentence-transformers` (`paraphrase-multilingual-MiniLM-L12-v2`), `scikit-learn`
- DB: Supabase Postgres (+ `pgvector`)
- LLM: any OpenAI-compatible endpoint via env vars `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` (e.g. Coarena `https://coarena.ai/api/v1`)

## HARD RULES
1. All data is synthetic + de-identified. Footer on every page: `"Demonstration data"`.
2. Never show names, phones or exact GPS. Location = ~1 km grid cell or ward/village only.
3. AI only SUGGESTS. Every AI output carries the chip `"Hypothesis — suggestion only"`. No automated action against complainants or officers. No per-officer scores or rankings.
4. Every officer decision (accept / edit / reject / create intervention) writes to `audit_log`.
5. Show evidence as `"supported by X of N complaints"`. Never fake percentage confidence.
6. Status is never colour-only: always icon + text.
7. No login system. Hardcode the role: `"Department Officer, Urban Administration"`.
8. Build ONLY what the current prompt asks. After each prompt, update `PROGRESS.md` (what's done, how to run).

## DESIGN TOKENS
- Font: `Inter`
- Background: `#F8FAFC`
- Sidebar navy: `#0F172A`
- Text: `#1F2937`
- Primary indigo: `#4F46E5`
- Teal: `#0F9D8A`
- Warning: `#F59E0B`
- Critical: `#DC4545`
- Cards: `rounded-xl`, `1px` borders, soft shadows. No gradients, no glassmorphism.
