# Shop Bot

Omnichannel auto-reply, owner approvals, catalog/stock, order payment verification, and bilingual Khmer/English reply templates for small retailers in Cambodia (Messenger, Instagram DM, Telegram).

This repository is a **pnpm monorepo**. Read `AGENTS.md` and `MASTER_PROMPT.md` for working rules and product behavior.

## Structure

```text
apps/
  web/          Next.js 16 App Router + React 19 + Tailwind CSS 4 (:3000)
  api/          Express 5 + TypeScript + Zod + Drizzle (:4141; /health + catalog + templates/settings/synonyms)
packages/
  db/           Drizzle PostgreSQL schema + migrations + demo seed
services/
  ai_worker/    FastAPI scaffold (GET /health only)
design/         Original static HTML design references
docker-compose.yml  Local PostgreSQL 17
```

## Current status

- Every console screen and the public site read PostgreSQL through the API; `ShopBotContext` loads one `GET /workspace` snapshot and keeps only the demo counters in browser `localStorage` (`shop_bot_state_v1`). `/catalog` and `/templates` use their own focused routes with loading, empty, error/retry, and success states.
- Browsers call the same-origin proxy `apps/web/src/app/api/backend/[...path]/route.ts`, which attaches `API_WRITE_TOKEN` server-side as `X-API-Key`; the token never reaches the browser bundle.
- `apps/api` exposes `GET /health` (database ping), catalog read/write endpoints (`GET /products`, `GET /products/:sku`, `POST /products`, `PATCH /products/:sku/stock`), and configuration endpoints (`GET|PUT /templates`, `GET|PATCH /settings`, `GET|POST /synonyms`, `DELETE /synonyms/:id`) workflow endpoints (`GET /workspace`, `GET /threads`, `GET /threads/:id`, `POST /threads/:id/messages`, `GET /approvals`, `POST /approvals/:id/approve`, `POST /approvals/:id/oos`, `GET /orders`, `POST /orders/:id/confirm`, `POST /orders/:id/dispatch`, `POST /webhooks/simulate`, real `POST /webhooks/telegram` (text and voice notes; voice is transcribed Khmer-first with Gemini or OpenAI), and a transactional `GET|PATCH /configuration`) using the `{ data, error, meta }` envelope, with 96 tests. CORS allows only the configured `WEB_ORIGIN` and methods `GET,POST,PUT,PATCH,DELETE,OPTIONS`. Mutating requests require the shared `X-API-Key` (`API_WRITE_TOKEN`) and are local-development only — there is no user auth yet.
- `packages/db` has migrations `0000_wet_psynapse.sql` and `0001_lonely_banshee.sql` applied to local PostgreSQL 17 plus an idempotent demo seed script; all API routes and web screens use it.
- `services/ai_worker` only exposes `GET /health`; voice transcription/photo embeddings are not implemented.
- daisyUI, React Flow, ESLint, Prettier, and Git are not set up yet.

## Setup

Requirements: Node.js 22+ LTS, pnpm (v11), Docker (for local PostgreSQL).

```sh
pnpm install
cp .env.example .env   # set local-only POSTGRES_PASSWORD / DATABASE_URL values
docker compose up -d   # PostgreSQL 17 on localhost:5432
pnpm db:migrate        # apply generated Drizzle migrations (0000 initial + 0001 synonyms.created_at exist)
pnpm db:seed           # upsert idempotent demo data (safe to re-run)
```

Run `pnpm db:generate` only after changing `packages/db/src/schema.ts`.

Run apps:

```sh
pnpm dev:web           # http://localhost:3000
pnpm dev:api           # http://localhost:4141/health and catalog/configuration endpoints
```

`apps/web/next.config.ts` loads the root `.env` and exposes only `NEXT_PUBLIC_API_URL` to the browser. The API allows CORS only for `WEB_ORIGIN`, so open the console at `http://localhost:3000/catalog` (or keep `WEB_ORIGIN` / `NEXT_PUBLIC_API_URL` aligned).

## API endpoints (current)

All responses use the `{ data, error, meta }` envelope.

| Method | Path | Result |
|---|---|---|
| `GET` | `/health` | `200` when PostgreSQL is reachable; `503` `database_unavailable` otherwise |
| `GET` | `/products` | Products ordered by name; `meta.count`; product fields `sku`, `name`, `specs`, `price_usd`, `stock_qty`, `delivery_note`, `image_url` |
| `POST` | `/products` | Upsert product by `sku`: `{ sku, name, specs, price_usd, stock_qty?, delivery_note, image_url? }`. `201` `meta.created: true` for a new SKU, `200` `meta.created: false` for an update. Omitting `stock_qty` defaults to `0` on create and preserves current stock on update. `400 validation_error` / `400 invalid_json` on invalid input |
| `GET` | `/products/:sku` | Single product; `404` `product_not_found` when absent; `400` `validation_error` for invalid SKU |
| `PATCH` | `/products/:sku/stock` | Body `{ "mode": "set", "stock_qty": n }` or `{ "mode": "adjust", "delta": n }`; returns updated product. `404` `product_not_found`; `409` `insufficient_stock` if adjustment would go below zero (stock unchanged, `details.available_stock`); `409` `stock_limit_exceeded` above int4 max; `400` `validation_error` |
| `GET` | `/templates` | Keyed map `{ instock, oos, payment }`; each `{ body_kh, body_en, updated_at }`. `404` `templates_not_found` if any template row is missing |
| `PUT` | `/templates` | Full replacement requiring all three keys with `{ body_kh, body_en }`; bodies trimmed, non-empty, max 2000 chars, and only `{{product_name}}`, `{{stock_qty}}`, `{{price_usd}}`, `{{delivery_note}}` placeholders allowed. Transactionally upserts all three and returns the full map; `400` `validation_error` |
| `GET` | `/settings` | `{ confidence_threshold, owner_telegram_id, phnom_penh_fee_usd, province_fee_usd, free_over_usd, updated_at }`; `404` `settings_not_found` |
| `PATCH` | `/settings` | Partial update of those five fields (at least one required). Threshold `0.50–0.99` in `0.01` steps; fees `0–99999999.99` max 2 decimals; owner Telegram ID trimmed 1–64 chars. Returns full settings; `400` `validation_error`; `404` `settings_not_found` |
| `GET` | `/synonyms` | Synonym rules ordered newest-first (`created_at DESC, id ASC`; seed order preserved); `meta.count`; items `{ id, label, phrases, sku, boost }` |
| `POST` | `/synonyms` | Body `{ phrase, sku }`: phrase trimmed (kept as label), split on `/` or `,`, trimmed, lowercased; SKU trimmed/uppercased and must exist in products. New rules get `id: syn-<uuid>` and fixed boost `0.15`. `201` created rule; `404` `product_not_found`; `400` `validation_error` |
| `DELETE` | `/synonyms/:id` | Deletes the rule and returns the removed row; `404` `synonym_not_found`; `400` `validation_error` for invalid id |

Every mutating request (`POST /products`, `PATCH /products/:sku/stock`, `PATCH /configuration`, `PUT /templates`, `PATCH /settings`, `POST /synonyms`, `DELETE /synonyms/:id`, approval/order/thread actions, `POST /webhooks/simulate`) requires the shared `X-API-Key` matching `API_WRITE_TOKEN`; this is local-dev write protection, not user auth. The exception is `POST /webhooks/telegram`, which authenticates with `X-Telegram-Bot-Api-Secret-Token` = `TELEGRAM_WEBHOOK_SECRET` and replies through the Bot API using `TELEGRAM_BOT_TOKEN`. Voice notes are downloaded with `getFile`, transcribed to text (Khmer kept in Khmer script) with `GEMINI_API_KEY` or `OPENAI_API_KEY`, and then follow the same match/reply rules; without a key, voice notes are acknowledged and ignored. Do not expose these endpoints publicly until auth is added. `price_usd` is serialized as a JSON number from the DB numeric column (stored with 2 decimals). `image_url` is `null` when absent; empty string is normalized to `null` on write. CORS allows only the configured `WEB_ORIGIN` origin.

Configuration limits to keep in mind:

- `/templates` loads templates, settings, synonyms, and products from the API. Saving templates + delivery fees is a single `PATCH /configuration` request that writes both in one transaction, so a bad fee cannot leave templates saved.
- `/channels` writes the threshold, owner Telegram ID, and channel toggles through the same `PATCH /configuration` transaction, and the webhook simulator and public site read the same DB-backed workspace snapshot.

Checks:

```sh
pnpm type-check
pnpm lint              # currently tsc --noEmit; ESLint not configured yet
pnpm test              # API Vitest + Supertest (health + catalog + configuration + workflow + CORS, 83 tests)
pnpm smoke:api         # live API + Postgres smoke (scripts/smoke-api.mjs; needs docker compose up)
pnpm build             # Next.js production build
```

Routes: public `/`, `/features`, `/how-it-works`, `/site/channels`, `/site/workflow`; console `/dashboard`, `/approvals`, `/inbox`, `/catalog`, `/orders`, `/templates`, `/channels`, `/workflow`. Legacy `#hash` links (e.g. `#approvals`) redirect to the real route.
