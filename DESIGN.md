# DESIGN.md — UI/UX Contract

> Read before any UI work. Current visual truth is `apps/web/src/app/globals.css` plus existing components in `apps/web/src/components/`; full token values and screen details are in `MASTER_PROMPT.md` §5–§7. Standards below apply to the existing Next.js app; they do not authorize a redesign.

## Visual System

- **UI stack (current):** Next.js 16 App Router + React 19 + TypeScript + Tailwind CSS 4 + `lucide-react` in `apps/web`. Tailwind is configured via `postcss.config.mjs` (`@tailwindcss/postcss`) and `@theme` tokens in `apps/web/src/app/globals.css`. daisyUI, Base UI, and React Flow are planned/not installed — do not import them.
- **Typography:**
  - **Current / approved:** Wix Madefor Display for headings, Instrument Sans + Noto Sans Khmer for body/labels/Khmer, Red Hat Mono for data/code. Fonts are loaded in `apps/web/src/app/layout.tsx`.
  - **Planned greenfield default:** Inter (English), Kantumruy Pro / Noto Sans Khmer (Khmer), monospace for technical data. A font change is a deliberate redesign across the public site and console, not incidental cleanup.
  - Always apply Khmer font fallback (`khmer-text` / Noto Sans Khmer) to Khmer content. Never strip, transliterate, or force-uppercase Khmer text.
- **Theme:** dark only — `dark` class on `<html>`, background `#0E131C`, text `#DEE2EF`. Do not add a light theme or theme toggle unless explicitly requested.
- **Visual identity:** dark retail-operations console with a matching marketing site. Deep navy surfaces, blue primary actions, amber warnings, green success, sky-blue technical/info accents, orange Instagram accents.
- **Color usage:** use semantic tokens/classes in `apps/web/src/app/globals.css` (`bg-dark-surface-container`, `text-dark-on-primary-container`, `border-dark-outline-variant`, `text-success`, `bg-warning-container`, etc.) rather than raw hex values in components.
- **Surface hierarchy:** cards use `rounded-md bg-dark-surface-container border border-dark-outline-variant`; nested panels use `bg-dark-surface-container-low`; selected/active surfaces use `bg-dark-surface-container-high` or `-highest`. Avoid glassmorphism, neon gradients, generic dashboard styling, and emoji icons.

## Layout & Responsive Rules

- Design mobile-first. During verification, check **390px (phone)** and **1280px (desktop)**, plus any intermediate breakpoint affected by the change.
- No horizontal page overflow: `document.documentElement.scrollWidth <= window.innerWidth`. Wide tables must live inside an `overflow-x-auto` container.
- Use the consistent 4px spacing scale / Tailwind units and existing gutter tokens (`gutter-xs` … `gutter-xl`, `section`). Avoid arbitrary `[Npx]` values unless there is a concrete reason.
- Admin console shell: Sidebar component stacks above content below `lg`; multi-column split workspaces and 12-column grids collapse below `xl`; primary actions wrap instead of overflowing.
- Public site: persistent top navigation with mobile drawer; max-width content sections; no admin sidebar.

## Interaction States

Every interactive view backed by async/API data must handle all four:

- **Loading:** layout-stable skeleton or spinner; no content jump.
- **Empty:** clear message plus the next useful action (never a blank panel).
- **Error:** human-readable explanation plus retry; no stack traces, secrets, or raw provider errors.
- **Success:** visible confirmation (inline status, badge, or toast); preserve user input when an action fails.

Current implementation notes:

- Every screen is API-backed. `/catalog` and `/templates` fetch their own focused routes and implement loading, empty, error/retry, and success states (including pending/disabled actions and form errors that preserve drafts); `/templates` saves templates and fees in one `PATCH /configuration`, so there is no partial-success path. The remaining screens render the shared `GET /workspace` snapshot from `ShopBotContext`, show `isLoading`/`loadError` states, and refresh on window focus — do **not** add fake spinners or invented network errors where no request is made.
- Keep existing empty states, search fallbacks, and confirmation messages when editing those views.
- When wiring an API call, add all four states in the same task.

## Routing & Accessibility

- Current Next.js routes: public `/`, `/features`, `/how-it-works`, `/site/channels`, `/site/workflow`; console `/dashboard`, `/approvals`, `/inbox`, `/catalog`, `/orders`, `/templates`, `/channels`, `/workflow`. Legacy `#hash` links redirect via `apps/web/src/lib/routes.ts`; unknown non-hash paths show `not-found.tsx`.
- Use real `<button type="button">` elements and `type="submit"` inside forms. Every control needs a visible label or an `aria-label`.
- Preserve focus-visible rings, form labels, dialog semantics (`role="dialog"`, `aria-modal`, labelled title), close controls, and keyboard reachability.
- Respect `prefers-reduced-motion`; keep motion minimal and purposeful.
- Use concise, plain bilingual copy. Khmer first-class, English fallback. Keep public marketing claims consistent with actual behavior — never imply simulated features are live.
- Money is USD; keep price, stock count, confidence, and fee formatting consistent with existing screens.

## Shop Bot UI Specifics

- Stock status colors: out of stock = error; low stock = warning; healthy/auto-reply ready = success.
- Workflow/approval/order status colors: pending/attention = warning; approved/connected = success; dispatched/info tags = info; Instagram accents = tertiary orange.
- Product images use `ProductThumb` on a white frame with a `Package` icon fallback for missing/broken images. Current image URLs are `/assets/images/...` served from `apps/web/public/assets/images/`.
- Full screen map, tokens, and domain-specific display rules live in `MASTER_PROMPT.md`.
