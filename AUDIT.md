# GRIP Repository Audit (`AUDIT.md`)

Audit conducted across `web/`, `worker/`, `data/`, `.github/`, and root configuration before hardening.

## 0. Tooling Inventory
- **Available:** `node` (`v24.14.1`), `npm`, `npx`, `python` (`3.15.2` + `worker/.venv`), `git`.
- **Missing locally (to install or document in CI/Docker):** `vitest`, `@testing-library/react`, `jest-axe`, `@playwright/test`, `prettier`, `zod` (in `web/`); `pytest-cov`, `ruff`, `black`, `mypy` (in `worker/.venv`); `docker`, `gitleaks` (unavailable in this Windows host environment; Dockerfiles and CI configs provided and verified where runnable).

---

## 1. Runtime & Reliability Issues
1. **No `/api/health` endpoint in Next.js** (`web/src/app/api/health/route.ts` missing).
2. **Missing Next.js boundary & skeleton files:** No `web/src/app/error.tsx`, `web/src/app/global-error.tsx`, `web/src/app/not-found.tsx`, or route `loading.tsx` skeletons.
3. **Read-only filesystem crashes on Vercel/Cloud Run:** `web/src/lib/gripStore.ts` (`writeJsonFile`, `appendSimulatedComplaints`) and `web/src/app/api/v1/ai/feedback/route.ts` write directly to `../data`, which throws `EROFS` in read-only serverless containers.
4. **LLM timeout/retry/fallback gaps:** `web/src/lib/gemini.ts` uses a 20s timeout with no 1-retry policy; `/api/v1/ai/analyse-complaint`, `/api/v1/ai/recommend-intervention`, `/api/v1/ai/summarize-cluster`, and `/api/v1/ai/chat` return 503 when no LLM key is configured instead of a deterministic template fallback with a visible `"Template mode"` indicator.
5. **Missing Cloud Run container setup:** No `web/Dockerfile`, `worker/Dockerfile`, or `.dockerignore`.
6. **Worker lifecycle & logging:** `worker/main.py` lacks structured JSON logging and FastAPI lifespan startup/shutdown hooks.

## 2. Code Quality Issues
1. **Oversized files (>250 lines):**
   - `web/src/app/analytics/page.tsx` (780 lines)
   - `web/src/components/AssistantDrawer.tsx` (591 lines)
   - `web/src/app/page.tsx` (560 lines)
   - `web/src/app/repeat-intelligence/page.tsx` (515 lines)
   - `web/src/app/upload/page.tsx` (502 lines)
   - `web/src/components/AppShell.tsx` (470 lines)
   - `web/src/app/clusters/[id]/page.tsx` (~571 lines)
   - `web/src/app/interventions/page.tsx` (398 lines)
   - `web/src/lib/gripStore.ts` (307 lines), `web/src/app/api/overview/route.ts` (304 lines)
   - `worker/generate.py` (637 lines), `worker/hypothesize.py` (331 lines), `worker/cluster.py` (287 lines)
2. **Threshold/weight duplication:** Thresholds and risk weights are duplicated across `worker/cluster.py`, `web/src/lib/gripStore.ts`, `web/src/components/SettingsDrawer.tsx`, and `data/schema.sql` instead of shared constants modules (`web/src/lib/constants.ts`, `worker/constants.py`).
3. **Missing formatting & Python quality tooling:** No `.editorconfig`, `.prettierrc`, `.pre-commit-config.yaml`, `worker/pyproject.toml` (`ruff`, `black`, `mypy`), or `docs/DECISIONS.md`.
4. **Broad exception catches:** `worker/classify.py:39`, `worker/cluster.py:40`, `worker/hypothesize.py:262` catch bare `Exception` without logging.
5. **Missing explicit return types** on exported Next.js API route handlers (`GET`, `POST`, `PATCH`, `DELETE`).

## 3. Security Issues
1. **Missing schema validation:** Next.js API routes cast `await req.json()` with `as` instead of validating with `zod`; `worker/main.py` `/recluster` accepts untyped `dict[str, Any]`.
2. **Missing rate limiting:** API routes in `web/src/app/api/**` and `worker/main.py` `/ingest` & `/pipeline` have no rate limiting (only `gemini.ts` had an in-memory window).
3. **Missing HSTS & nonce-based CSP:** `web/next.config.ts` lacks `Strict-Transport-Security` and `web/src/middleware.ts` does not generate per-request nonce-based `Content-Security-Policy`.
4. **Missing `SECURITY.md` & `.github/dependabot.yml`.**
5. **CSV upload input validation:** `web/src/app/api/upload/route.ts` lacks explicit CSV-cell formula neutralization on stored text and strict row schema validation; `worker/main.py` lacks content-type/extension verification on uploaded files.

## 4. Efficiency Issues
1. **Missing DB composite/status indexes** in `data/schema.sql` (e.g. `complaints(cluster_id, created_at, district, category)`, `complaints(status)`, `hypotheses(officer_decision)`, `work_log(intervention_id)`).
2. **Missing server-side pagination** in `web/src/app/api/clusters/route.ts` (returns full cluster array and filters client-side).
3. **Static Recharts imports** in `web/src/app/page.tsx`, `web/src/app/analytics/page.tsx`, and `web/src/app/repeat-intelligence/page.tsx` inflate first-load JS instead of `next/dynamic` lazy loading.
4. **Un-debounced search input** in `web/src/components/AppShell.tsx` triggers `/api/overview` and `/api/clusters` on every keystroke.
5. **Missing aggregate response caching** on `GET /api/overview` and `GET /api/analytics`.
6. **Worker model preloading:** `worker/main.py` does not preload the embedding model once at FastAPI startup.

## 5. Testing Issues
1. **No React/component/route unit tests in `web/`:** Only 7 static `node --test` assertions in `web/tests/grip.test.mjs`; no `Vitest`, `@testing-library/react`, `jest-axe`, or coverage threshold enforcement.
2. **No Playwright E2E suite** testing the full `Overview -> Cluster -> Accept Hypothesis -> Create Intervention -> Monitoring -> Simulate 2 weeks later` flow.
3. **Incomplete `worker` test coverage:** Missing `pytest-cov`, missing FastAPI `/health` / `/ingest` error cases (bad CSV, oversize, wrong file type), missing risk-score monotonicity & breakdown-sum tests, missing hypothesis evidence `<= total` and no-PII tests, and missing LLM failure fallback tests.

## 6. Accessibility (WCAG 2.2 AA) Issues
1. **Hindi font & language attributes:** `web/src/app/layout.tsx` loads `Inter` only (missing `Noto_Sans_Devanagari`), `<html lang="en">` never updates when toggled to Hindi (`hi`), and Hindi snippets lack `lang="hi"`.
2. **Modal focus management & live regions:** `AssistantDrawer.tsx` and `SettingsDrawer.tsx` lack focus trapping and focus restoration to the trigger element; status updates lack `aria-live="polite"` toast feedback.
3. **Table semantics:** Tables in `web/src/app/page.tsx`, `repeat-intelligence/page.tsx`, `clusters/[id]/page.tsx`, and `analytics/page.tsx` lack `<caption>`, `scope="col"`, and `aria-sort`.
4. **Chart & map non-visual alternatives:** Recharts containers lack `role="img"`, `aria-label`, and visible data-table fallbacks; `GridMap.tsx` lacks a skip-map link and keyboard-reachable hotspot list.
5. **Motion & CSS:** `web/src/app/globals.css` lacks `@media (prefers-reduced-motion: reduce)` and `ACCESSIBILITY.md` does not exist.

## 7. Problem Statement Alignment & Documentation Issues
1. `README.md` lacks `"How GRIP meets P1"` success-measure mapping table, 6-step demo flow, architecture diagram, folder map, testing coverage summary, and `"Limitations and Next Steps"`.
2. `docs/METHODOLOGY.md` and `docs/DECISIONS.md` do not exist.
