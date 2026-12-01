# Accessibility Conformance — GRIP (WCAG 2.2 Level AA)

GRIP is designed to meet **WCAG 2.2 Level AA** standards across English (`en`) and Hindi (`hi` / Devanagari) interfaces.

## Implemented Controls
- **Document & Multilingual Support:**
  - `<html lang>` dynamically updates when switching between English (`en`) and Hindi (`hi`).
  - Loads both `Inter` and `Noto Sans Devanagari` via `next/font/google` with sans-serif fallbacks.
  - Hindi text snippets include `lang="hi"` for accurate screen-reader pronunciation.
- **Landmarks, Headings & Navigation:**
  - Keyboard-accessible **"Skip to main content"** link targeting `<main id="main-content">`.
  - Semantic landmarks (`<aside>`, `<header>`, `<nav aria-label>`, `<main>`) and one `<h1>` per route without skipped heading levels.
- **Modals, Drawers & Live Announcements:**
  - Modal drawers (`AssistantDrawer`, `SettingsDrawer`, Audit Log drawer) expose `role="dialog"`, `aria-modal="true"`, `Escape`-key dismissal, focus trapping (`Tab`/`Shift+Tab`), and focus restoration to the triggering control.
  - Status notifications and live feedback use `aria-live="polite"` / `role="status"`.
- **Non-Colour Status Indicators:**
  - `StatusBadge` and `RiskBadge` always pair icons + text labels (never colour alone).
- **Tables, Charts & Maps:**
  - Data tables provide `<caption>`, `scope="col"`, and `aria-sort` where sortable.
  - Charts expose `role="img"`, descriptive `aria-label`, and an accessible data-table fallback view.
  - Interactive maps provide a skip-map link and a keyboard-reachable hotspot cluster list.
- **Zoom, Motion & Target Size:**
  - Responsive layout tested at `320px` mobile width and `200%` zoom without horizontal clipping.
  - `@media (prefers-reduced-motion: reduce)` disables non-essential transitions and animations.
  - Interactive controls maintain visible `:focus-visible` outlines and >=24px hit targets.

## Automated & Manual Verification
- `vitest` + `jest-axe` accessibility assertions on UI components and rendered page regions in English and Hindi.
- Verified keyboard-only navigation across Overview, Repeat Intelligence, Cluster Detail, Interventions, Analytics, and CSV Upload.
