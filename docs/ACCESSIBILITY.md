# Accessibility Approach — SmogSync AI

SmogSync AI targets **WCAG 2.2 AA** across desktop and mobile viewports.

## Implemented Accessibility Controls

- **Semantic Landmarks & Headings:** `<aside>`, `<header>`, `<nav>`, `<main id="main-content" tabIndex={-1}>`, `<footer>`, `<section>`, `<article>`, and logical `h1`–`h4` hierarchy.
- **Keyboard Navigation:** Skip-to-content link, visible `:focus-visible` outlines (`2px solid #0F766E`), keyboard-focusable PM2.5 chart bars (`tabIndex={0}`, `role="button"`, descriptive `aria-label` + `aria-live="polite"` readout), accessible dialogs (`role="dialog"`, `aria-modal="true"`).
- **Non-Color-Only Status Communication:** Every severity, FairAir decision, and data state pairs semantic color with explicit text labels and icons.
- **Chart Textual Equivalents:** Both `Pm25ForecastChart` (toggleable hourly HTML table) and `CompatibilityGraph` (expandable compatibility matrix table) provide full screen-reader-accessible tabular alternatives.
- **Reduced Motion & Responsive Targets:** Global `@media (prefers-reduced-motion: reduce)` rule disables animations/transitions; mobile controls maintain comfortable tap targets (`>= 40–44px`) and compact sticky header (`64px`, well under 15% of mobile viewport height).
- **Internationalization:** Full English (`en`) and Hindi (`hi`) interface labels and SyncMind explanation language support.

## Verification Scope & Honesty

Automated `axe-core` checks are executed on representative rendered views during browser verification. Passing automated `axe-core` checks is necessary but not sufficient for claiming full legal WCAG 2.2 AA conformance; full screen-reader (NVDA/VoiceOver) and assistive-device manual audits are recommended prior to public municipal rollout.
