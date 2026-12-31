# CONSTRAINTS.md — Hard Project Constraints

> Non-negotiable boundaries for every agent. Read with `AGENTS.md` and `MASTER_PROMPT.md`.
> Current state: the Shop Bot monorepo exists (`apps/web`, `apps/api`, `packages/db`, `services/ai_worker`); the catalog and configuration APIs are backed by PostgreSQL and the `/catalog` + `/templates` web screens are API-backed, while workflow APIs, other web screens, and AI features remain scaffolds. Never describe planned or scaffolded behavior as finished.

## Technical Constraints

- **Package manager:** `pnpm` only across the workspace (`pnpm-workspace.yaml`, `packageManager: pnpm@11.5.3`). Never run `npm`/`yarn` or commit `package-lock.json`/`yarn.lock`. Root scripts delegate with `pnpm --filter` / `pnpm -r`.
- **Node.js:** LTS 22+ baseline (`engines.node >=22`). Do not rely on APIs unavailable in the supported LTS line.
- **TypeScript:** `strict: true` is enabled in `apps/web/tsconfig.json`, `apps/api/tsconfig.json`, and `packages/db/tsconfig.json`. Do not weaken compiler options to hide errors. `pnpm type-check` and `pnpm lint` are currently both `tsc --noEmit` (ESLint is not configured).
- **Infrastructure:** self-hosted/open-source only — PostgreSQL 17 via `docker-compose.yml` (requires `POSTGRES_PASSWORD` in `.env`); no MinIO/object storage is set up yet. No new vendor-locked SaaS (storage, auth, queues, AI providers) without explicit human approval.
- **Stack:**
  - `apps/web` — Next.js 16 App Router + React 19 + TypeScript + Tailwind CSS 4 + `lucide-react`; port **3000**. Uses real routes plus client-side legacy `#hash` redirects (`apps/web/src/lib/routes.ts`). all screens read/write PostgreSQL via `apps/web/src/lib/api.ts` (through the same-origin proxy `apps/web/src/app/api/backend/[...path]/route.ts`); `ShopBotContext.tsx` loads `GET /workspace` and keeps only demo counters in `localStorage` (`shop_bot_state_v1`); `/catalog` and `/templates` use their own focused routes with loading/empty/error/success states. `next.config.ts` loads root `.env` and exposes only `NEXT_PUBLIC_API_URL` to the browser; `API_WRITE_TOKEN` stays server-side.
  - `apps/api` — Express 5 + TypeScript + Zod + Drizzle ORM; port **4141**. `GET /health`, catalog reads (`GET /products`, `GET /products/:sku`) and writes (`POST /products` upsert, `PATCH /products/:sku/stock` set/adjust), configuration routes (`GET|PATCH /configuration` = one transactional write of templates/settings/channels, plus `GET|PUT /templates`, `GET|PATCH /settings`, `GET|POST /synonyms`, `DELETE /synonyms/:id`), and workflow routes (`GET /workspace`, `GET /threads`, `GET /threads/:id`, `POST /threads/:id/messages`, `GET /approvals`, `POST /approvals/:id/approve`, `POST /approvals/:id/oos`, `GET /orders`, `POST /orders/:id/confirm`, `POST /orders/:id/dispatch`, `POST /webhooks/simulate`; real platform webhooks return 501) exist with the `{ data, error, meta }` envelope, catalog/configuration/workflow services, and tests (83). CORS allows only the configured `WEB_ORIGIN` and methods `GET,POST,PUT,PATCH,DELETE,OPTIONS`. Every mutating request must send `X-API-Key` equal to `API_WRITE_TOKEN`; this is local-dev write protection only — there is no user auth or authorization.
  - `packages/db` — Drizzle PostgreSQL schema (`src/schema.ts`), query functions (`src/queries/products.ts`, `templates.ts`, `settings.ts`, `synonyms.ts`), `drizzle.config.ts`, migrations (`migrations/0000_wet_psynapse.sql`, `migrations/0001_lonely_banshee.sql` adding `synonyms.created_at`), and idempotent demo seed (`src/seed.ts`, `pnpm db:seed`). Local PostgreSQL 17 migrate + seed verified; catalog, configuration, and workflow API routes all use it, and every console screen plus the public site read it through the API.
  - `services/ai_worker` — Python FastAPI scaffold, only `GET /health`; `requirements.txt` core and optional `requirements-ai.txt` (`faster-whisper`, embeddings) are not implemented.
- **Dependencies:** current declared deps are in the four package files. Adding any dependency requires a clear need and user approval; ask before running `pnpm install` when `node_modules` is missing.

## Naming & API Constraints

- **Backend API filenames, DB tables/columns, and target JSON payload keys:** `snake_case` (e.g. `apps/api/src/routes/health_routes.ts`, `packages/db/src/schema.ts` columns `stock_qty`).
- **Frontend:** React components/files and types use `PascalCase`; variables/functions use `camelCase`. Python modules/functions use `snake_case`. Booleans prefix `is`/`has`/`can`/`should`. See `AGENTS.md`.
- **Validation:** validate every external input at the boundary with Zod before calling services or touching persistence — HTTP requests, webhooks, env config, and API-backed forms. `apps/api/src/config/env.ts` validates env; the two browser-only demo counters need no Zod ceremony.
- **API response shape:** consistent envelope.

  ```json
  { "data": null, "error": null, "meta": {} }
  ```

  - Success: `{ "data": ..., "error": null, "meta": {} }`
  - Failure: `{ "data": null, "error": { "code": "...", "message": "..." }, "meta": {} }`
  - Implemented in `apps/api/src/lib/api_response.ts` and covered by `apps/api/src/app.test.ts` for `/health`, `/products`, `/templates`, `/settings`, and `/synonyms` success/error envelopes.
- User auth, authorization, and tenancy are **not designed yet**; writes only require the shared local `API_WRITE_TOKEN`. Current endpoints: `GET /health`, `GET /products`, `POST /products`, `GET /products/:sku`, `PATCH /products/:sku/stock`, `GET|PATCH /configuration`, `GET|PUT /templates`, `GET|PATCH /settings`, `GET|POST /synonyms`, `DELETE /synonyms/:id`, `GET /workspace`, `GET /threads`, `GET /threads/:id`, `POST /threads/:id/messages`, `GET /approvals`, `POST /approvals/:id/approve`, `POST /approvals/:id/oos`, `GET /orders`, `POST /orders/:id/confirm`, `POST /orders/:id/dispatch`, `POST /webhooks/simulate` (documented in `MASTER_PROMPT.md` §6). Do not expose write endpoints publicly. Decide and document new endpoints before adding them; never present guesses as existing contracts.
- Business rules live in domain/service modules — not route handlers, UI components, or the AI worker.
- Backend invariants: stock changes are transactional and never go below zero (enforced by `PATCH /products/:sku/stock`, including a row lock on adjust); `PUT /templates` upserts all three templates in one transaction and accepts only the four supported `{{...}}` variables; synonym creation checks the target product exists and gets boost `0.15`; `/templates` save is two separate calls (`PUT /templates` then `PATCH /settings`) with a partial-failure retry path; approvals and order updates must be transactional/idempotent once wired; webhook dedupe by platform `messageId`; no direct DB access from `apps/web`.

## Forbidden

- No unapproved UI libraries or CSS frameworks. Current UI uses React, Next.js, Tailwind CSS 4, `lucide-react`. daisyUI/Base UI/React Flow are planned, not installed — do not import them yet.
- No hardcoded credentials, API keys, tokens, environment-specific URLs, or unexplained magic numbers. Use `.env` (from `.env.example`); repeated domain defaults belong in shared constants/config.
- No `package-lock.json`, `yarn.lock`, or other npm/yarn lockfiles. Only `pnpm-lock.yaml` once dependencies are installed.
- No secrets or provider keys in Next client code/bundles. Only `NEXT_PUBLIC_*` browser-safe values may be exposed; server-only values such as `DATABASE_URL` and `GEMINI_API_KEY` stay server-side.
- No `any`, `as unknown as`, `@ts-ignore`, or similar bypasses.
- No raw or concatenated SQL. No database access outside `packages/db`; use Drizzle parameterization. No destructive DB/infra commands without explicit confirmation.
- No real message sending, payment confirmation, customer PII, or external side effects in demos/tests unless explicitly requested with configured credentials. Seed/demo data must stay fictional.
