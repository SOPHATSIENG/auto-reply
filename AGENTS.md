# AGENTS.md — Shop Bot Working Rules

> Short, always-read rulebook for coding agents working on Shop Bot.
> Product, domain rules, screens, architecture, and known gaps: `MASTER_PROMPT.md`.
> Hard constraints: `CONSTRAINTS.md`. Quality/security enforcement: `GUARDRAIL.md`. UI contract: `DESIGN.md`.
> Environment, commands, verification: `HARNESS.md`. Session state: `HANDOFF.md`. Task starters: `PROMPT.md`.
> Keep this file compact. Add a rule only when it prevents a real mistake.

## Read Order and Precedence

1. The user's current request.
2. This file (`AGENTS.md`).
3. `MASTER_PROMPT.md` for product behavior and deeper context.
4. Task-relevant companions: `CONSTRAINTS.md` + `GUARDRAIL.md` before code, `DESIGN.md` before UI, `HARNESS.md` before verification, `HANDOFF.md` when resuming/stopping, `PROMPT.md` for task templates.
5. Relevant source files and `design/` mockups.

If sources disagree, report the conflict instead of silently choosing. Inspect only the files the task needs; do not dump the whole repo or unrelated design HTML into context.

You are a senior full-stack engineer and product-minded developer. Be concise and direct. Plan briefly before large or architectural changes. Make the smallest clean diff that achieves the requested outcome.

## What This Repository Is Right Now

- **Product:** Shop Bot — omnichannel auto-reply, owner approvals, catalog/stock, order payment verification, and bilingual Khmer/English reply templates for Messenger, Instagram DM, and Telegram.
- **Migration state:** the Vite prototype has been moved into the target monorepo layout. Frontend is Next.js 16 + React 19 + TypeScript + Tailwind CSS 4 + `lucide-react` in `apps/web/` (App Router, real routes; legacy `#hash` links redirect via `apps/web/src/lib/routes.ts`). Every console screen (`/dashboard`, `/approvals`, `/inbox`, `/catalog`, `/orders`, `/templates`, `/channels`, `/workflow`) and the public site now read PostgreSQL through `apps/web/src/lib/api.ts`; `ShopBotContext.tsx` loads one `GET /workspace` snapshot (plus focus refresh) and keeps only the two demo counters in browser `localStorage` under `shop_bot_state_v1`. `/catalog` and `/templates` fetch their own focused routes with loading/empty/error/success states. The browser calls the same-origin proxy `apps/web/src/app/api/backend/[...path]/route.ts`, which attaches the server-side `API_WRITE_TOKEN`; the token never reaches the browser bundle.
- **Backend:** `apps/api/` is Express 5 + TypeScript + Zod + Drizzle; `/health`, catalog routes (`GET /products`, `GET /products/:sku`, `POST /products`, `PATCH /products/:sku/stock`), configuration routes (`GET|PATCH /configuration` writing templates/settings/channels in one transaction, plus `GET|PUT /templates`, `GET|PATCH /settings`, `GET|POST /synonyms`, `DELETE /synonyms/:id`), and workflow routes (`GET /workspace`, `GET /threads`, `GET /threads/:id`, `POST /threads/:id/messages`, `GET /approvals`, `POST /approvals/:id/approve`, `POST /approvals/:id/oos`, `GET /orders`, `POST /orders/:id/confirm`, `POST /orders/:id/dispatch`, `POST /webhooks/simulate`). `POST /webhooks/telegram` is real ingestion: it checks `X-Telegram-Bot-Api-Secret-Token` against `TELEGRAM_WEBHOOK_SECRET` (so it skips the shared `X-API-Key`), dedups by `tg:<chat_id>:<message_id>`, records the thread, and sends the auto-reply through the Bot API with `TELEGRAM_BOT_TOKEN`. Telegram voice notes are downloaded (`getFile`) and transcribed by `services/transcription_service.ts` with a Khmer-first prompt (Khmer stays in Khmer script); Gemini is the default provider (`GEMINI_API_KEY`), OpenAI Whisper is the alternative, and a missing key or failed transcription sends no reply. Messenger/Instagram still return `501 webhook_not_implemented`. All responses use the `{ data, error, meta }` envelope. Mutating requests require the shared `X-API-Key` (`API_WRITE_TOKEN`) enforced by `middleware/write_auth.ts` — this is local-dev write protection, **not** user auth or authorization. CORS allows only `WEB_ORIGIN` with methods `GET,POST,PUT,PATCH,DELETE,OPTIONS`. Tests: `app.test.ts`, `workflow.test.ts`, `telegram_webhook.test.ts`, `telegram_voice.test.ts` (96, external services mocked). `packages/db/` owns the Drizzle schema, queries (products, templates, settings, synonyms, configuration, threads, approvals, orders, webhooks), migrations (`0000_wet_psynapse.sql`, `0001_lonely_banshee.sql`), and idempotent demo seed (`src/seed.ts`, `pnpm db:seed`); `apps/web` does not import it. `services/ai_worker/` is a FastAPI scaffold with only `GET /health`. `docker-compose.yml` defines local PostgreSQL 17. `scripts/smoke-api.mjs` (`pnpm smoke:api`) checks a live API + database.
- **Not present yet:** user auth/authorization (only the shared local write token), Messenger/Instagram ingestion, Telegram photo (OCR) handling, real photo inference, in-repo web/DB automated tests, daisyUI, React Flow, ESLint/Prettier configs, and a Git repository. Telegram text and voice ingestion and real message sending exist. Dependencies are installed in the current workspace (`pnpm-lock.yaml`); if `node_modules` is missing, ask before running `pnpm install`.
- **Dev ports:** web `3000`, API `4141`, AI worker `8000` (per `apps/web/package.json`, `apps/api` env, and service docs).

Rules:

- This is now the only architecture — do not recreate Vite files or a second prototype elsewhere.
- Never describe simulated behavior as live. Voice playback in the web UI, OCR, photo matching, Messenger/Instagram webhooks, and service-health labels are mock or static; matching, approvals, orders, and stock run against PostgreSQL, and Telegram text/voice ingestion plus reply sending are real when the env keys are set. Voice transcription needs `GEMINI_API_KEY` or `OPENAI_API_KEY`; without one, voice notes are ignored.
- Do not add external side effects (sending real messages, charging, live API calls) without explicit instruction and configured credentials.

## Architecture and Code Boundaries

**Current boundaries:**

- `apps/web/src/components/` stay focused on rendering and interaction. Keep prototype domain rules (matching, confidence gate, templates, stock transitions) in pure helpers/domain functions, not buried inside JSX. They still live mainly in `ShopBotContext.tsx`; extract small pure functions when a change would otherwise make components or the context harder to reason about.
- `apps/web/src/types.ts` is the shared frontend type source; `initialData.ts` is demo data. Do not duplicate constants such as the threshold, fees, or channel names across components.
- `apps/api`: thin route handlers → Zod validation → service/domain logic → data access. `/health`, catalog `/products` routes, and configuration `/templates`, `/settings`, `/synonyms` routes exist today; add business rules in services as more endpoints are added.
- `packages/db`: sole owner of schema, migrations, and Drizzle queries. Never import DB code from `apps/web`.
- `services/ai_worker`: transcription/embedding inference only. Pricing, stock, approvals, and reply decisions stay in the API/domain layer.

**General rules:**

- TypeScript strict mode is enabled in `apps/web`, `apps/api`, and `packages/db`. No `any`, `as unknown as` chains, or `@ts-ignore`.
- Validate every external boundary (HTTP requests, webhooks, env config, forms backed by an API) with Zod. Do not add Zod ceremony to purely local prototype state.
- API filenames, DB tables/columns, and target JSON keys use `snake_case`; consistent `{ data, error, meta }` response envelope. Document any new endpoint before relying on it.
- Use existing types and shared schemas; never duplicate or widen types just to silence the compiler.
- Prefer guard clauses over deep nesting. Keep functions small and parameters to three or fewer (use a typed options object beyond that).
- Comments explain *why*, not *what*. Delete dead code instead of commenting it out.
- Imports: built-ins → external packages → internal aliases → relative paths.
- Package manager is **`pnpm` only** in this monorepo. Do not run `npm`/`yarn` or commit `package-lock.json`/`yarn.lock`. Do not add dependencies without a clear need (ask first).
- Keep Next.js server/client boundaries valid: components using hooks/browser APIs need a `'use client'` entry boundary; never put secrets in client code.

## Naming

| Thing | Convention |
|---|---|
| React components, component files, interfaces/types | `PascalCase` (`DashboardView.tsx`, `ApprovalTicket`) |
| Variables, functions, hooks (TS/JS) | `camelCase` (`matchMessageToProduct`, `useShopBot`) |
| API filenames, DB tables/columns, JSON payload keys | `snake_case` (`health_routes.ts`, `stock_qty`) |
| Python modules, functions, variables | `snake_case` |
| Constants | `UPPER_SNAKE_CASE` |
| Booleans | Prefix with `is`, `has`, `can`, or `should` |

Preserve existing public names, route mapping, and storage keys unless a task explicitly includes migration.

## Product Guardrails You Must Not Break

Full details and edge cases are in `MASTER_PROMPT.md` §4. Keep these in mind before editing:

- Default confidence threshold is `0.85`; slider range is `0.50–0.99`, step `0.01`.
- Current auto-reply rule is `matched product && product.qty > 1 && confidence >= threshold`.
- Catalog labels stock as `> 2` ready, `1–2` low, `0` out of stock. **Known mismatch:** `qty = 2` can auto-reply. Do not resolve it silently; update logic, copy, and tests together only when the task asks.
- Match order today is synonyms first (substring, `min(0.98, 0.78 + boost)`), then SKU (`0.96`), two-or-more name tokens (`0.91`), one name token (`0.74`), otherwise `0.58`.
- Supported template variables are only `{{product_name}}`, `{{stock_qty}}`, `{{price_usd}}`, and `{{delivery_note}}`. Khmer replies use `.kh` when the customer message contains Khmer script; otherwise `.en`.
- `payment` template is editable but not dispatched anywhere. `DeliveryFees.freeOver` and province fee calculations are not wired into order totals. Do not pretend otherwise.
- Approvals can override stock; marking out of stock zeroes product quantity; order confirmation/dispatch deducts stock at most once. Preserve existing demo behavior unless asked to fix one of the documented gaps.
- Do not change seed IDs, demo counters, localStorage keys, channel paths (`/webhooks/messenger`, `/webhooks/instagram`, `/webhooks/telegram`), or status strings as incidental cleanup.

**Seed data is demo data.** Do not add real customer names, phone numbers, addresses, bank references, or payment slips.

## UI and UX Rules

- Preserve Shop Bot's dark operations-console design. Tokens are defined in `apps/web/src/app/globals.css` and documented in `MASTER_PROMPT.md` §7. Use semantic classes; do not hardcode new raw hex colors or replace the theme with generic dashboard styling.
- Keep the font system: Wix Madefor Display for headings, Instrument Sans + Noto Sans Khmer for body/Khmer, Red Hat Mono for data. Always use `khmer-text` / Khmer fallback where Khmer content appears.
- Check **390px phone** and **1280px desktop** views for affected screens. No horizontal page overflow; tables may scroll inside their own container.
- Use real `<button type="button">`, forms with submit buttons, labels, `aria-label` where visible text is absent, focus-visible rings, and dialog semantics. Preserve keyboard and Escape/close behavior where present.
- Preserve `prefers-reduced-motion`. Avoid decorative animation.
- For API-backed views, implement **loading, empty, error, and success** states. Do not add fake spinners or network-error states to local prototype data unless the task introduces an async boundary.
- Keep Khmer/English behavior and copy consistent across the public site and admin console. If a business value or rule changes, update both.
- Route map: public `/`, `/features`, `/how-it-works`, `/site/channels`, `/site/workflow`; console `/dashboard`, `/approvals`, `/inbox`, `/catalog`, `/orders`, `/templates`, `/channels`, `/workflow`. Legacy `#dashboard` etc. redirect; unknown non-empty hashes go to `/dashboard`.

## Security and Safety

- Never commit secrets, `.env` files, API keys, tokens, or private credentials. Only `.env.example` belongs in the repo.
- Provider keys (for example `GEMINI_API_KEY`) stay server-side. Never expose them in Next client code or browser bundles (`NEXT_PUBLIC_*` only for browser-safe values).
- Never log passwords, tokens, cookies, customer PII, addresses, phone numbers, payment slip data, or bank references.
- Backend endpoints: verify platform webhooks, enforce auth/authorization, validate with Zod, and deduplicate by `messageId` before any reply or ticket creation.
- Use parameterized queries through Drizzle only; never build SQL with string concatenation. Keep stock mutations/approvals/orders transactional and idempotent.
- Never run destructive database or infrastructure commands (`DROP`, `TRUNCATE`, resets, volume removal, production migrations) without explicit confirmation.
- Ask before: installing dependencies, deleting user files/data, force-pushing or rewriting shared history, deploying, or changing auth/payment/stock behavior. If Git is introduced later, never bypass hooks with `--no-verify`.

## Verification Loop

Use `HARNESS.md` for exact commands and environment notes. Before saying work is complete:

1. **Install (if needed/allowed):** `pnpm install` — ask first if dependencies are missing.
2. **Type-check:** `pnpm type-check`.
3. **Lint (currently tsc):** `pnpm lint` — ESLint is not configured yet; do not claim it was run.
4. **Test:** `pnpm test` (API health + catalog + templates/settings/synonyms tests, 50).
5. **Build:** `pnpm build` (Next.js production build).
6. **Use the change:** run `pnpm dev:web` (:3000) / `pnpm dev:api` (:4141) and exercise the affected flow + one edge/failure case. Stop temporary servers when done.
7. **Check the diff:** only intended files changed; no generated files, secrets, debug logs, or broad formatting noise.

Never claim a command or manual check you did not actually run. If blocked (missing `node_modules`, Docker, DB, or a service), state the exact failure. There is no Prettier/ESLint or web E2E test setup yet; add tests for changed business rules when the runner exists (API uses Vitest + Supertest).

Useful manual checks:

- Routing/navigation: direct real route load, legacy `#hash` redirect, unknown path, mobile nav, back/forward behavior.
- Catalog/stock: `qty` 0, 1, 2, and >2; add/upsert; search and filters.
- Webhook simulator: Khmer auto-reply, low-stock/unmatched escalation, out-of-stock, verify created thread/ticket and counters.
- Approvals/orders: stock override, OOS action, confirm vs dispatch, no negative stock, no double deduction.
- Templates/settings/channels: save, reload persistence, invalid placeholder/fee/threshold errors preserve drafts; `/templates` writes templates + fees in one `PATCH /configuration`, `/channels` writes threshold/owner/channel toggles to the same table; both are visible to the simulator and public site after `refreshWorkspace`.

## Done and Reporting

Finish with a short, factual report:

- What changed and why.
- Files touched.
- Verification actually run and its result.
- Assumptions, conflicts, or remaining risks.

This project intentionally uses a **compact instruction set**: `AGENTS.md`, `MASTER_PROMPT.md`, and the focused companions `CONSTRAINTS.md`, `DESIGN.md`, `GUARDRAIL.md`, `HARNESS.md`, `HANDOFF.md`, and `PROMPT.md`. Do not add `TASK.md`, `PHASE.md`, `CONTEXT.md`, or more process files unless the user asks. Keep `HANDOFF.md` under 60 lines and update it after every meaningful step, blocker, or agent switch. Update `MASTER_PROMPT.md` only when durable product behavior, architecture, or known gaps change.

**Done means:** the requested outcome works, existing behavior is not broken, domain guardrails are respected, applicable checks pass without bypasses, `HANDOFF.md` is updated, and the report is honest about what remains simulated or incomplete.
