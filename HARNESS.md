# HARNESS.md — Environment, Commands & Verification

> Exact commands and rules for starting the apps, running checks, and diagnosing failures in the Shop Bot monorepo. Run root commands from the repo root. Only run/claim commands that exist; missing tools or dependencies are blockers to report, not results to invent.

## 1. Local Environment & Setup

- **Package manager:** `pnpm` only (never `npm`/`yarn`); workspace = `apps/*`, `packages/*`. Current machine has pnpm 11.5.3 / Node v26.12.1.
- **Baseline status:** dependencies are installed in the current workspace (`node_modules`, `pnpm-lock.yaml`). If missing, ask the user before running `pnpm install`. Do not create npm/yarn lockfiles.
- **Ports:** web **3000**, API **4141**, AI worker **8000**.
- **Local env:** root `.env` is gitignored and loaded explicitly by `apps/api/src/server.ts`, `packages/db/drizzle.config.ts`, and `apps/web/next.config.ts` (which exposes only `NEXT_PUBLIC_API_URL` to the browser); never commit it. `pnpm dev:api`, `pnpm dev:web`, and the DB commands work from the repo root without copying `.env` into each package.

```sh
cp .env.example .env    # fill POSTGRES_PASSWORD / DATABASE_URL with local-only values
docker compose up -d    # start PostgreSQL 17
docker compose ps       # verify healthy
pnpm install            # only if node_modules is missing; ask first
```

```sh
pnpm dev:web            # Starts at 3000 and tries higher ports if busy. Use the printed URL.
pnpm dev:api            # Express API http://localhost:4141 (loads root .env)
pnpm db:migrate         # apply generated migrations in packages/db/migrations
pnpm db:seed            # upsert idempotent demo data from packages/db/src/seed.ts
pnpm db:generate        # generate a new Drizzle migration after schema changes
docker compose down     # stop DB (preserves volume)
```

- `apps/api/src/config/env.ts` validates env with Zod. `GET http://localhost:4141/health` returns `{ data, error, meta }` and pings PostgreSQL. Current endpoints: catalog (`GET /products` list + `meta.count`, `GET /products/:sku` 404 `product_not_found`, `POST /products` upsert 201 new / 200 existing, `PATCH /products/:sku/stock` set/adjust 409 `insufficient_stock`), configuration (`GET|PATCH /configuration` — one transactional write of templates, settings, and channel switches — plus `GET|PUT /templates` 404 `templates_not_found`, `GET|PATCH /settings` 404 `settings_not_found`, `GET|POST /synonyms` 404 `product_not_found`, `DELETE /synonyms/:id` 404 `synonym_not_found`), and workflow (`GET /workspace`, `GET /threads`, `GET /threads/:id` 404 `thread_not_found`, `POST /threads/:id/messages`, `GET /approvals`, `POST /approvals/:id/approve` 404 `approval_not_found`/409 `approval_already_resolved`, `POST /approvals/:id/oos`, `GET /orders`, `POST /orders/:id/confirm`, `POST /orders/:id/dispatch` 404 `order_not_found`/409 `order_already_dispatched`, `POST /webhooks/simulate` with `meta.deduplicated`; real platform paths return 501 `webhook_not_implemented`). Every mutating request needs `X-API-Key` equal to `API_WRITE_TOKEN` (401 `unauthorized` otherwise); the Next.js proxy `apps/web/src/app/api/backend/[...path]` adds it server-side. CORS allows only `WEB_ORIGIN` (default `http://localhost:3000`) with methods `GET,POST,PUT,PATCH,DELETE,OPTIONS`. All screens call the API through that proxy.
- Migrations `0000_wet_psynapse.sql` and `0001_lonely_banshee.sql` (adds `synonyms.created_at`) are generated and applied locally; demo seed upserts 8 products, 4 synonyms, 3 templates, 3 channels, 1 settings row, 4 threads, 8 messages, 3 approvals, and 4 orders. Re-running `pnpm db:seed` updates the same rows.
- `services/ai_worker`: Python FastAPI scaffold (`app/main.py`, `/health` only). Not wired; run manually later with e.g. `cd services/ai_worker && python -m venv .venv && . .venv/Scripts/activate && pip install -r requirements.txt && uvicorn app.main:app --port 8000` — never claim it ran.
- `design/*.html` are static reference mockups, not served at runtime.

## 2. Verification Commands (Run in Order, Once Dependencies Exist)

```sh
pnpm type-check         # tsc --noEmit in apps/web, apps/api, packages/db (strict true)
pnpm lint               # currently alias for tsc --noEmit; ESLint is NOT configured
pnpm test               # API Vitest + Supertest: health + catalog + configuration + workflow + CORS (83 tests)
pnpm smoke:api          # in-repo smoke check against a live API + Postgres (needs docker compose up)
pnpm build              # Next.js production build for apps/web
```

- Prettier `format:check`, ESLint, web unit/E2E tests, DB integration tests, and API tests against a live database are not set up yet. Do not claim them.
- API `build` is `tsc --noEmit` and `start` runs `tsx src/server.ts`; no compiled API bundle yet. `services/ai_worker` has no automated tests.
- Missing `node_modules` → ask before `pnpm install`; do not report type/build failures as code bugs. Record actual results in `HANDOFF.md`.

**Manual Play check (required for behavior/UI changes):**

- Run `pnpm dev:web`; open `/`, `/features`, `/how-it-works`, `/site/channels`, `/site/workflow`, `/dashboard`, `/approvals`, `/inbox`, `/catalog`, `/orders`, `/templates`, `/channels`, `/workflow`.
- For `/catalog` (API-backed), start `pnpm dev:api` and PostgreSQL too, open `http://localhost:3000/catalog`, and verify: initial loading + 8 seeded rows; stock +/- persists via API; add form creates/upserts a SKU (clean up test row afterward); 409/validation error is shown; API-down shows the error banner with Retry; search filter empty state; browser console clean; 1280px and 390px have no page overflow while the table scrolls inside its container.
- For `/templates` (API-backed), with `pnpm dev:api` and PostgreSQL up, open `http://localhost:3000/templates` and verify: loads the 3 seeded templates, 4 seeded synonyms in order, fees, and DB `MX-MASTER-3` preview; Save persists templates + fees in one `PATCH /configuration` and survives reload (restore seed values afterward with `pnpm db:seed` or the API); invalid placeholder / >2-decimal fee shows a readable error, preserves drafts, and writes nothing; add synonym normalizes phrase/SKU, rejects unknown SKU preserving inputs, delete removes it; empty-synonyms state; loading state; blocked API shows error + Retry; 1280px and 390px have no page overflow (wide synonym table scrolls inside its container).
- For the remaining screens (Dashboard, Approvals, Inbox, Orders, `/channels`, Workflow, public site), verify they render the `GET /workspace` snapshot: unsaved `/channels` toggle/threshold edits do not persist until Save, Save then reload shows the saved values, the simulator reply uses the DB templates/threshold, and an API outage shows the shared load error instead of demo data. Also check direct route load, refresh, back/forward, unknown non-hash path (`not-found`), and legacy hash redirect (e.g. `/#approvals` → `/approvals`, `/#landing` → `/`, unknown `/#nope` → `/dashboard`).
- Check **390px phone** and **1280px desktop**; no page-level horizontal overflow.
- Check browser console for hydration errors (localStorage state loads after mount by design) or missing assets (`/assets/images/...`).
- Verify affected Shop Bot rules: stock `0 / 1 / 2 / >2`, Khmer/English replies, approval vs auto-reply, stock override, order deduction, template save/reload/reset, legacy localStorage key `shop_bot_state_v1`.
- Stop temporary dev servers when done.

**API / DB checks (with Postgres up and root `.env` set):**

- Start Postgres (`docker compose up -d`), apply migrations (`pnpm db:migrate`), and seed demo rows (`pnpm db:seed`) when DB setup is in scope. Do not use destructive resets (`down -v`) without confirmation.
- Run `pnpm dev:api`, call `GET /health` (200 envelope when DB reachable; 503 `{ data: null, error: { code: "database_unavailable", ... }, meta: {} }` when DB is stopped).
- Verify CORS: `OPTIONS /products/MX-MASTER-3/stock` with `Origin: http://localhost:3000` and `Access-Control-Request-Method: PATCH` returns `204` with `Access-Control-Allow-Origin: http://localhost:3000`; allow-methods includes `PUT`/`DELETE`; another origin gets no `Access-Control-Allow-Origin` header.
- Verify catalog reads against seeded rows: `GET /products` returns 8 products + `meta.count`; `GET /products/MX-MASTER-3` returns product detail; unknown SKU returns 404 `product_not_found`.
- Verify catalog writes with a temporary SKU and clean up only your own test row: `POST /products` returns 201 (`meta.created: true`) then 200 (`meta.created: false`) on repeat; omitting `stock_qty` on update preserves it; `PATCH /products/:sku/stock` supports `{ "mode": "set", "stock_qty": n }` and `{ "mode": "adjust", "delta": n }`; below-zero adjust returns 409 `insufficient_stock` and leaves stock unchanged; invalid payloads return 400 `validation_error`; malformed JSON returns 400 `invalid_json`; unknown SKU returns 404 `product_not_found`. Re-check product count afterward and delete only test rows you created (or restore modified demo rows via `pnpm db:seed`).
- Verify seed idempotency by running `pnpm db:seed` twice and checking row counts; never log credentials or `.env` contents.
- Verify configuration reads/writes against seeded rows: `GET /templates` returns the keyed map; `PUT /templates` rejects missing keys, empty bodies, and unsupported/spaced placeholder tokens with 400 `validation_error` without partially updating; `GET /settings` returns threshold `0.85` and fees `1.5/2.5/120`; `PATCH /settings` updates only provided fields and rejects empty/out-of-range payloads (threshold `0.50–0.99` step `0.01`, fees `>= 0` max 2 decimals); `GET /synonyms` returns the 4 seeded rules in order (`syn-1..syn-4`); `POST /synonyms` normalizes phrase/SKU, gives boost `0.15`, lists the new rule first, and returns 404 `product_not_found` for an unknown SKU; `DELETE /synonyms/:id` removes it and returns 404 `synonym_not_found` on repeat. Restore any edited templates/fees and delete only test synonyms afterward (or re-run `pnpm db:seed` for config defaults).
- `pnpm smoke:api` runs `scripts/smoke-api.mjs`: health, 401 without `X-API-Key`, workspace/configuration shape, an out-of-range `PATCH /configuration` leaving data intact, webhook dedup by `external_message_id`, 501 real webhooks, and 404s for unknown approvals/orders/threads. It is safe to repeat: the only writes are a no-op settings round-trip and one deduplicated simulated webhook.
- Verify workflow transitions by hand against seeded rows: approve with a stock override, mark out of stock, confirm then dispatch an order (no negative stock, no double deduction on repeat, 409 `order_already_dispatched`), and check that stock changes appear on `/catalog`. There is still no user auth/authorization — only the shared local write token.

## 3. Failure Handling

- **`pnpm: command not found`:** pnpm is required; report it; do not switch to npm/yarn.
- **Missing deps / `Cannot find package` / `next: not found`:** `node_modules` missing; ask before `pnpm install`.
- **Next/TypeScript errors after edits:** fix root causes; never add `any`, `@ts-ignore`, or weaken tsconfig.
- **API won't start / `DATABASE_URL` Zod error:** check `.env` exists and matches `.env.example`; do not hardcode credentials in source.
- **Postgres health fails / port 5432 busy:** check `docker compose ps` and `.env`; report exact error; do not run destructive volume removal without confirmation.
- **Missing Git:** this workspace has no `.git`. Skip Git checks; do not run `git init`, force-push, or add hooks unless asked.
- **AI worker not installed:** report it as scaffold-only; do not claim inference works.
- **Dev server/port issue:** stop stale servers before restarting; report port state if it still fails.
- Before stopping or switching agents, update `HANDOFF.md` with command run, observed result, blocker, and exact next step.
