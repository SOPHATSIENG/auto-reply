# Shop Bot — Master Prompt for All Agents

> You are a senior full-stack product engineer/designer agent working on **Shop Bot**, an omnichannel auto-reply, owner-approval, and inventory operations product for small retailers in Cambodia. Read `AGENTS.md` first for the compact working rules, then use this file for product context and detailed behavior. Companion docs: `CONSTRAINTS.md` (hard technical/API constraints), `GUARDRAIL.md` (quality/security layers), `DESIGN.md` (UI contract), `HARNESS.md` (commands/verification), `HANDOFF.md` (session state), `PROMPT.md` (task starters). Inspect the actual files relevant to your task before changing anything.

**Instruction precedence**

1. The user's current request.
2. `AGENTS.md`.
3. This document plus the task-relevant companion docs above.
4. Existing code, types, seed data, and HTML design references.

If two sources conflict, stop and report the conflict. Do not silently pick one.

---

## 1. Product in one minute

**Shop Bot** helps a shop answer customers quickly without overselling.

- Customers message from **Messenger**, **Instagram DM**, or **Telegram** using text, Khmer/English voice notes, product photos, or payment screenshots.
- The system normalizes and deduplicates each message, understands media, matches the query to a product in the live catalog, and checks real stock.
- If confidence is high and stock is healthy, the bot sends a bilingual reply with the product name, quantity, USD price, delivery note, and product image.
- If confidence is low, stock is low, or the product is out of stock, the request escalates to the shop owner on Telegram. The owner can approve/edit the draft, mark the item out of stock, or reply manually.
- For orders, the owner reviews ABA/ACLEDA/KHQR payment details, confirms payment, and the sold quantity is deducted from stock. Orders can then be marked dispatched.

**Users**

- Shop owner / operator: reviews approvals, stock, orders, templates, channel settings.
- Prospective customer: reads the public marketing site.
- Customer: writes to the shop from one of the three channels (no customer-facing app in this repo).

**Languages and market**

- Replies are bilingual: Khmer first-class, English fallback.
- Currency is USD (`$`). Location context is Cambodia; delivery examples include Phnom Penh and provinces.
- Khmer script must render correctly and never be stripped or mislabeled.

---

## 2. Repository truth: catalog, configuration, and workflow APIs wired to every screen; user auth and real platform webhooks still missing

The Vite prototype was migrated into the monorepo layout on 2026-12-24. The frontend runs as a Next.js App Router app; local PostgreSQL 17 schema, migrations, and idempotent demo seed are in place and verified. The API exposes `/health`, catalog routes (`GET /products`, `GET /products/:sku`, `POST /products`, `PATCH /products/:sku/stock`), configuration routes (`GET|PATCH /configuration` writing templates, settings, and channel switches in one transaction, plus `GET|PUT /templates`, `GET|PATCH /settings`, `GET|POST /synonyms`, `DELETE /synonyms/:id`), and workflow routes (`GET /workspace`, threads, approvals, orders, `POST /webhooks/simulate`) backed by Drizzle queries, plus real `POST /webhooks/telegram` ingestion guarded by `TELEGRAM_WEBHOOK_SECRET` and replying through the Bot API with `TELEGRAM_BOT_TOKEN`. Every other mutating request needs the shared `X-API-Key` (`API_WRITE_TOKEN`), which the Next.js proxy adds server-side; this is local-dev write protection, not user auth. CORS allows only `WEB_ORIGIN`. Every console screen and the public site read the DB through `apps/web/src/lib/api.ts`; only the demo counters stay in browser `localStorage`. The AI worker remains a scaffold, and real platform webhook ingestion returns 501.

| Area | Current checkout (verified) | Still missing / target |
|---|---|---|
| Location | Monorepo root (`Auto reply chat`, package `shop-bot-platform`) with `pnpm-workspace.yaml` | — |
| Web | `apps/web/` — Next.js 16 (App Router) + React 19 + TypeScript (strict) + Tailwind CSS 4 + `lucide-react`; port **3000**. Screens use real routes; legacy `#hash` links redirect in `apps/web/src/lib/routes.ts`. `/catalog` and `/templates` use focused routes with loading/empty/error/success states; the other screens render the shared `GET /workspace` snapshot from `ShopBotContext.tsx`; browser calls go through the same-origin proxy `src/app/api/backend/[...path]` which attaches `API_WRITE_TOKEN`. `next.config.ts` loads root `.env` and exposes only `NEXT_PUBLIC_API_URL`. | daisyUI, Base UI, React Flow not installed. Only the two demo counters persist in browser `localStorage` (`shop_bot_state_v1`). |
| API | `apps/api/` — Express 5 + TypeScript (strict) + Zod + Drizzle ORM; port **4141**. `GET /health` (DB ping); catalog reads/writes (`GET /products`, `GET /products/:sku`, `POST /products`, `PATCH /products/:sku/stock`) via catalog service; configuration routes (`GET|PATCH /configuration` transactional, `GET|PUT /templates`, `GET|PATCH /settings`, `GET|POST /synonyms`, `DELETE /synonyms/:id`), and workflow routes (`GET /workspace`, `GET /threads`, `GET /threads/:id`, `POST /threads/:id/messages`, `GET /approvals`, `POST /approvals/:id/approve`, `POST /approvals/:id/oos`, `GET /orders`, `POST /orders/:id/confirm`, `POST /orders/:id/dispatch`, `POST /webhooks/simulate`, `POST /webhooks/telegram` with text and voice notes) via services → `packages/db` queries, all with `{ data, error, meta }` envelope and Vitest/Supertest tests (96). CORS allows only `WEB_ORIGIN` (methods `GET,POST,PUT,PATCH,DELETE,OPTIONS`). Writes require the shared `X-API-Key` from `API_WRITE_TOKEN` (`middleware/write_auth.ts`). | User auth/authorization and role checks; Messenger/Instagram ingestion (501 today); Telegram photo handling. Voice notes are transcribed only when `GEMINI_API_KEY` or `OPENAI_API_KEY` is set. |
| Database | `packages/db/` — Drizzle PostgreSQL schema (`src/schema.ts`), query functions (`src/queries/products.ts`, `templates.ts`, `settings.ts`, `synonyms.ts`), `drizzle.config.ts`, migrations (`migrations/0000_wet_psynapse.sql`, `0001_lonely_banshee.sql` adding `synonyms.created_at`), and idempotent demo seed (`src/seed.ts`, `pnpm db:seed`); `docker-compose.yml` defines PostgreSQL 17. Local migrate + seed + API catalog/configuration/workflow reads/writes against PostgreSQL verified; every console screen and the public site read/write through the API. | Real platform webhook persistence is unreachable (501) until signature verification exists. |
| AI service | `services/ai_worker/` — Python FastAPI scaffold with `GET /health` only; `requirements.txt` (+ optional `requirements-ai.txt`). | `faster-whisper`, embeddings, and inference endpoints are not implemented. Matching/voice/photo/OCR in the UI remain deterministic mock simulations. |
| Repo rules | Root instruction set: `AGENTS.md`, `MASTER_PROMPT.md`, and companions (`CONSTRAINTS.md`, `GUARDRAIL.md`, `DESIGN.md`, `HARNESS.md`, `HANDOFF.md`, `PROMPT.md`) | — |
| Containers | `docker-compose.yml` defines local `postgres:17-alpine` only | No app/service Dockerfiles; MinIO/storage not set up. |
| Quality tooling | `pnpm type-check`/`lint` (`tsc --noEmit`), API Vitest + Supertest health/catalog/configuration/workflow/CORS tests (83 tests), `pnpm smoke:api` (`scripts/smoke-api.mjs`, live API + DB smoke), Next build | ESLint, Prettier, automated web tests, and Git are not set up. Dependencies are installed in the current workspace (`pnpm-lock.yaml`); ask before re-installing if `node_modules` is missing. |

**Rules for agents**

- Do not recreate root Vite files (`src/`, `index.html`, `vite.config.ts`); the frontend lives in `apps/web/`.
- Do not claim or imply that real platform webhooks, AI calls, payment sending, or user auth are working. Local migrations/seed, `/health`, catalog, configuration, and workflow endpoints work against PostgreSQL and every screen reads them; writes need the shared `API_WRITE_TOKEN` (not user auth), CORS is limited to `WEB_ORIGIN`, real webhook paths return 501, the worker has only `/health`, and only the demo counters stay in browser `localStorage`.
- Treat the existing screens and their behavior as the product specification when wiring real endpoints later, while keeping the boundaries below.

### Monorepo layout (current)

```text
shop-bot-platform/
├── apps/
│   ├── web/             # Next.js App Router (port 3000); screens, routes, legacy hash redirect
│   └── api/             # Express 5 + TS + Zod (port 4141); /health + catalog + configuration routes + envelope + tests
├── packages/
│   └── db/              # Drizzle PostgreSQL 17 schema + migrations + demo seed
├── services/
│   └── ai_worker/       # FastAPI scaffold (GET /health); faster-whisper/embeddings not built
├── design/              # Original static HTML mockups (reference only)
├── AGENTS.md            # Repo rules (compact) + companion docs
├── docker-compose.yml   # Local PostgreSQL 17
└── pnpm-workspace.yaml
```

### Target responsibilities and data flow

```text
Messenger / Instagram / Telegram
              │ webhooks
              ▼
     apps/api (Express :4141)
       ├─ verify + normalize + deduplicate by messageId
       ├─ call ai_worker for voice / image understanding
       ├─ shop.match via packages/db
       ├─ check.sure
       └─ auto-send reply OR ask.owner / order update
              │                         │
              ▼                         ▼
   ai_worker (FastAPI)       packages/db → PostgreSQL 17
   transcription + embeddings   Drizzle schema, migrations, queries
              ▲
              │ HTTP
     apps/web (Next.js :3000)
     public marketing site + admin console
```

- **`apps/web`** owns presentation, client-side interaction state, and API calls. It must not connect directly to PostgreSQL or hold secrets.
- **`apps/api`** owns transport, auth/webhook verification, Zod validation, orchestration, and persistence boundaries.
- **`packages/db`** is the only place that defines schema, migrations, and database access.
- **`services/ai_worker`** performs inference only: transcription and image/photo understanding/embeddings. Pricing, stock, approvals, and final reply decisions belong to the API/domain layer, not the model.
- Webhook paths used by the prototype's channel settings are `/webhooks/messenger`, `/webhooks/instagram`, and `/webhooks/telegram`.
- Authentication, tenancy, base path, and the exact production REST surface are not yet specified. Do not present invented endpoint/auth details as existing behavior. The target response envelope is fixed in `CONSTRAINTS.md`: `{ data, error, meta }` (success/failure shapes documented there).

---

## 3. Canonical domain model

Current TypeScript definitions live in `apps/web/src/types.ts`; web seed data lives in `apps/web/src/data/initialData.ts`. The database schema (`packages/db/src/schema.ts`), migrations, and demo seed (`packages/db/src/seed.ts`) now exist and were applied to local PostgreSQL 17; catalog, configuration, and workflow API routes query them, and every web screen reads them. The DB seed adds `STAND-ALU-01` and `HUB-USBC-8IN1` products to satisfy order FKs, so it has 8 products; `initialData.ts` is now only a structural fallback/default template source.

```ts
type Channel = 'Messenger' | 'Instagram' | 'Telegram';
type ApprovalStatus = 'pending' | 'approved' | 'oos';
type OrderStatus = 'pending' | 'paid' | 'dispatched';
type TemplateKey = 'instock' | 'oos' | 'payment';
type ThreadStatus = 'Auto-Replied' | 'Pending Owner' | 'Owner Replied';
type MessageSender = 'customer' | 'bot' | 'owner';
```

### Entities

- **Product** — `sku` (uppercase business key), `name`, `specs`, `price` (USD), `qty` (integer, never below 0), `deliveryNote`, optional `image`.
- **ApprovalTicket** — `id`, `customer`, `channel`, `badgeText`, `confidence`, `customerSummary`, `customerMessage`, `matchedSku`, `matchedLabel`, `matchedPrice`, `stockQty`, `draftReply`, `status`, `timeAgo`, optional `isKhmer`, optional `resolvedNote`.
- **ConversationThread** — `id`, external `threadId`, `customer`, `channel`, `inputType`, `summary`, `matchedSku`, `matchedDisplay`, `confidence`, `status`, `messages[]`, `trace[]`.
- **ChatMessage** — `id`, `sender`, `text`, `timestamp`; optional `isVoice`, `voiceDuration`, `isPhoto`, `pipelineTag`, and product `skuCard` (`sku`, `name`, `price`, `qty`, optional `image`).
- **PipelineTraceStep** — `step`, `detail`, `tone` (`warning | primary | success | info`).
- **OrderRecord** — `id`, `customer`, `channel`, `phone`, `address`, `sku`, `product`, `qty`, `stockBefore`, `deliveryFee`, `deliveryLabel`, `total`, `bank`, `reference`, `ocrConfidence`, `status`, `stockDeducted`.
- **Reply templates** — one Khmer (`kh`) and one English (`en`) string per `TemplateKey`: `instock`, `oos`, `payment`.
- **DeliveryFees** — `phnomPenh`, `province`, `freeOver`.
- **SynonymRule** — `id`, `label`, `phrases[]`, `sku`, `boost`.
- **ChannelSettings** — `confidenceThreshold`, `ownerTelegramId`, and a per-channel record with `name`, `webhook`, `description`, `enabled`.
- **ShopBotState** — the collections above plus `messagesTodayBase` and `autoRepliedBase` demo counters.

### Canonical six-stage lifecycle

The public workflow pages describe this lifecycle:

1. `message.in` — receive, normalize, deduplicate by `messageId`.
2. `voice.decode · photo.scan` — transcribe voice; identify product or payment slip from photos.
3. `shop.match` — match SKU/specs/synonyms and fetch live stock, USD price, and delivery data.
4. `check.sure` — apply confidence and stock gate.
5. `ask.owner` — escalate uncertain, low-stock, or out-of-stock cases to the owner on Telegram.
6. `reply.write -> send` — interpolate the correct bilingual template and send with product info/image; this is also the approved path after step 5.

The current in-app simulator records a shorter four-entry trace (`message.in`, decode/scan/parse, `shop.match`, then `check.sure` or `ask.owner`). Keep terminology consistent with the six-stage model and do not assume a real step exists just because a label is rendered.

---

## 4. Business rules — the contract to preserve

These rules are implemented in `apps/web/src/context/ShopBotContext.tsx` unless marked as intended behavior. Read that file before changing any of them.

### 4.1 Confidence and stock gate

- Default confidence threshold: **0.85** (`settings.confidenceThreshold`).
- Allowed slider range in the UI: **0.50–0.99**, step **0.01**.
- Current auto-reply condition:

```ts
autoReply =
  product != null &&
  product.qty > 1 &&            // integer qty, so qty >= 2
  confidence >= confidenceThreshold;
```

- Catalog visual stock states:
  - `qty > 2` → **Auto-Reply Ready**
  - `1 <= qty <= 2` → **Low Stock** (warning/alert)
  - `qty === 0` → **Out of Stock** / `0 Stock -> ask.owner`
- The auto-reply gate and catalog labels do not fully agree: **qty = 2** can auto-reply if confidence passes, even though the Catalog view labels it Low Stock. Treat this as a known inconsistency. Do not resolve it silently; if a task requires changing it, update all rules, UI copy, and tests together.
- When the gate fails, the message becomes a pending owner ticket (unless it is a demo-only state).

### 4.2 Simulated routing and reply matrix

Current `simulateWebhook` behavior:

| Situation | Routed to | Reply text generated |
|---|---|---|
| Product matched, `qty >= 2`, confidence `>= threshold` | `auto-reply` | In-stock template, Khmer if the customer query contains Khmer |
| Product matched, `qty === 1` (regardless of confidence) | `ask-owner` | Holding line: product name, units left, price, owner is checking delivery |
| Product matched, `qty >= 2`, confidence `< threshold` | `ask-owner` | Same holding line |
| Product matched, `qty === 0` | `ask-owner` | Out-of-stock template |
| No product matched | `ask-owner` | Generic acknowledgment that the owner is reviewing |

- A non-auto simulation creates both a thread and a pending approval ticket. An auto-reply creates only a thread.
- Every simulated message increments `messagesTodayBase`; only an auto-reply increments `autoRepliedBase`.
- Simulation does **not** decrement stock or reserve inventory.
- For a pending ticket, the generated reply text is copied into `draftReply`.

### 4.3 Product matching and reply intent

When Gemini matching is configured, the API uses recent Telegram turns to interpret short follow-ups and customer corrections. Ambiguous item references trigger a clarification; unknown SKUs cannot supply a customer reply. Price and availability answers use the matched catalog item's live fields, not generated numbers. Telegram auto-replies attach a product photo only for a recognized photo request with a confident match and a catalog image. Browsing and cheaper-option guidance comes from the existing Gemini prompt. Without Gemini, the deterministic text-matching fallback still runs.

`matchMessageToProduct(message, products, synonyms)` is the deterministic fallback:

1. Trim and lowercase the message. Empty string → confidence `0.42`, no product.
2. Walk `synonyms` in array order, then each rule's `phrases` in order. If a non-empty phrase is a substring of the message and its target SKU exists in the catalog, return that product with:
   `confidence = min(0.98, 0.78 + rule.boost)`.
   Seed boosts are `0.14–0.18`; newly added synonyms use `0.15`.
3. Otherwise walk products in array order:
   - message contains the lowercased SKU → `0.96`
   - message contains at least two product-name tokens longer than 2 characters → `0.91`
   - message contains exactly one such token → `0.74` (returned immediately for the first product with one hit)
4. No match → `0.58`.

There is no fuzzy distance, word-boundary rule, embedding search, price reasoning, or LLM. Matching order matters: synonyms take priority over SKU and name matches. In the target system, keep the gate semantics explicit and test translation of this behavior before replacing it with semantic matching.

### 4.4 Language detection and templates

- Current language check: `/[\u1780-\u17FF]/.test(message)` (Khmer Unicode block) on the customer query. If true, use `.kh`; otherwise `.en`.
- `interpolateTemplate` supports exactly four placeholders:
  - `{{product_name}}` → product name
  - `{{stock_qty}}` → quantity
  - `{{price_usd}}` → formatted `$xx.xx`
  - `{{delivery_note}}` → product delivery note, falling back to `Same-day Phnom Penh ($<phnomPenh fee>)`
- Replacement is global for each occurrence.
- New synonyms split the entered phrase on `/` or `,`, trim, lowercase, and store the first argument as the display label. The SKU is trimmed and uppercased. In the API-backed `/templates` screen (`POST /synonyms`), the target SKU must exist (`404 product_not_found`; the prototype mock path had no such check), phrase terms are limited to 200 chars, and new rules get `id: syn-<uuid>` and fixed boost `0.15`. Matching order is newest rule first (`created_at DESC, id ASC`, preserving seed order for rows created together).
- Template writes via `PUT /templates` require all three keys; each `body_kh`/`body_en` is trimmed, non-empty, max 2000 chars, and may use only the four exact supported tokens (unknown, spaced, or multiline `{{...}}` placeholders are rejected).
- The `payment` template is editable and previewable but **is not used by any dispatch path** in the prototype.
- When adding real AI-generated replies, never hallucinate stock, price, delivery promises, or payment details: those values must come from live data.

### 4.5 Delivery fees

Defaults: Phnom Penh `$1.50`, province `$2.50`, free delivery over `$120.00`. Fees are editable in `/templates` and persisted to PostgreSQL via `PATCH /settings` (separate call after `PUT /templates`; not a cross-resource transaction). The mock `/channels` screen still saves its `confidenceThreshold`/`ownerTelegramId`/channel toggles to localStorage only and does not update DB `shop_settings`. The `freeOver` value is currently **not applied** by any calculation, and `province` is only used for display/config. Orders currently store their own `deliveryFee`, `deliveryLabel`, and `total`. Do not assume free-delivery math already exists.

### 4.6 Owner approvals

- Pending count = approvals with `status === 'pending'`.
- **Approve & Send**:
  - sets the matched product's `qty` to the override value (clamped to `>= 0`)
  - saves the edited draft text
  - sets ticket status `approved`, badge `Approved`, resolved note `Sent via <channel>`
  - appends an owner message to **every thread whose customer name matches case-insensitively**, regardless of channel or thread ID, and marks those threads `Owner Replied`
  - no real channel API call occurs.
- **Mark Out of Stock**:
  - sets the matched product's `qty` to `0`
  - generates a reply from the **English** `oos` template even if the customer wrote Khmer
  - sets ticket status `oos`, badge `Out of Stock`, resolved note `Marked Out of Stock`
  - appends an owner message to matching-name threads.
- **Manual reply in Inbox** appends an owner message to the selected thread, sets status `Owner Replied`, and records pipeline tag `manual.override -> send`. No stock changes.
- Dashboard quick approve uses the ticket's stored `stockQty`; the Approvals inspector initializes its override from the live product quantity. Keep this distinction in mind when fixing stale-data bugs.

### 4.7 Orders and stock deduction

- Status flow in UI labels: `pending` → **Pending Slip**, `paid` → **Paid · Deducted**, `dispatched` → **Dispatched**.
- **Confirm & Deduct Stock**: status becomes `paid`, stock is decremented by `order.qty` only if `stockDeducted` is false, then `stockDeducted` becomes true. Stock never goes below 0.
- **Mark Dispatched**: status becomes `dispatched`; it also deducts stock if it was not already deducted.
- In the prototype both buttons remain available for all statuses. Dispatching a still-pending order is possible and does not set it to `paid`. Existing `stockBefore`/live-product values may drift after stock edits.
- Dashboard revenue = sum of `total` for all orders whose status is not `pending`. It is not a real ledger.
- In the target backend, these transitions, stock deduction, and any webhook/approval effects must be transactional and idempotent.

### 4.8 Persistence and reset today

- All state lives in `ShopBotProvider` and is mirrored to `localStorage` under `shop_bot_state_v1`.
- **All screens are API-backed:** `/catalog` and `/templates` call focused routes; Dashboard, Approvals, Inbox, Orders, Channels, Workflow, the public site, and the simulator read the `GET /workspace` snapshot loaded by `ShopBotContext` (refreshed after each mutation and on window focus). Only the demo counters persist in `localStorage`.
- `/templates` Save is two API calls: `PUT /templates` first, then `PATCH /settings` for the three fees. If the fee call fails after the template save, templates stay saved, the fee draft is preserved, and the UI reports the partial result and prompts a retry (idempotent). Draft edits stay local until Save; synonym add/delete save immediately.
- Missing/corrupt storage falls back to `INITIAL_STATE`; empty collection arrays stored by the user are replaced with seed collections on reload.
- **Reset Data** in Channels removes the storage key and restores seed state.
- There is no day rollover; `messagesTodayBase` and `autoRepliedBase` accumulate in storage.

---

## 5. Information architecture and screen behavior

### Routing (Next.js App Router)

The Vite hash router was replaced by Next.js App Router routes on 2026-12-24. Legacy `#hash` URLs are mapped by `apps/web/src/lib/routes.ts` and redirected client-side; an unknown non-empty hash goes to `/dashboard`.

- Public site routes: `/` (home), `/features`, `/how-it-works`, `/site/channels`, `/site/workflow`.
- Console routes: `/dashboard`, `/approvals`, `/inbox`, `/catalog`, `/orders`, `/templates`, `/channels`, `/workflow`.
- Unknown non-hash paths render `apps/web/src/app/not-found.tsx`.
- Console routes share `apps/web/src/app/(console)/layout.tsx` + `Sidebar`; the public site renders `LandingView` via `SiteShell` with its own top nav/footer.
- The sidebar's globe button and bottom "Landing Website" button navigate to `/`.
- Thread/ticket selection and the webhook modal live in `ConsoleUiContext` + global modal provider, so selection survives client-side route changes. Legacy behavior mapped: `#landing` → `/`, `#site-channels` → `/site/channels`, `#site-workflow` → `/site/workflow`.

### Public website (`LandingView` + `apps/web/src/components/site/`)

| Page | Key content |
|---|---|
| `home` | Hero with live Messenger example, feature bento grid, how-it-works summary, stack strip, CTA to dashboard. Reads live MX Master 3 stock/threshold from state. |
| `features` | Six capability cards, Khmer/English live reply preview, comparison table vs generic FAQ bots. |
| `how-it-works` | Three selectable scenarios (in-stock voice, low-stock/uncertain, out-of-stock) showing a five-stage trace and outcome. |
| `channels` | Messenger/Instagram/Telegram cards with enabled state and webhook path from settings; selected-channel capabilities and sample exchange; CTA to configure webhooks. |
| `workflow` | Interactive message input + confidence slider using the real mock matcher; output banner and six-stage grid; CTA to console. |

### Admin console pages

| Page | Purpose and current behavior |
|---|---|
| **Overview / Dashboard** (`DashboardView`) | KPIs (messages today, auto-replied + rate, pending owner checks, hard-coded 1.8s response time), channel segmented filter, **Test Webhook** button, first two approvals with quick actions, recent conversations table (filtered by channel; row opens Inbox), channels health, top matched stock. Hard-coded growth copy (+18%) is marketing/demo text. |
| **Owner Approvals** (`ApprovalsView`) | Queue on the left, inspector on the right. Edit bilingual draft, override `stock_qty`, Approve & Send, Mark Out of Stock. Selected ticket defaults to first; draft/stock fields sync when selection or product stock changes. |
| **Live Inbox** (`InboxView`) | Search by customer/summary/channel/SKU; thread list; conversation with customer/bot/owner messages; voice button and photo tag are UI placeholders (no audio playback, no real transcription); SKU cards; manual reply bar; AI pipeline trace sidebar. |
| **Catalog & Stock** (`CatalogView`) | API-backed (`GET /products`, `POST /products`, `PATCH /products/:sku/stock`): loading/empty/error+retry/success states; KPI counts; search + stock filter; inline add/upsert form (SKU, name, specs, price, qty; default delivery note uses the mock Phnom Penh fee; preserves an existing image on upsert); stock +/- buttons (disabled while pending; 409 syncs displayed stock from `details.available_stock`); routing badges; product thumbnails. No delete or dedicated edit form. |
| **Orders & Payments** (`OrdersView`) | Summary counts/revenue; search + status filters; table; inspector with address/phone, OCR confidence, bank, reference, detected amount, matched SKU, stock before/after preview; Confirm & Deduct Stock and Mark Dispatched actions. All demo data. |
| **Reply Templates & AI Synonyms** (`TemplatesView`) | API-backed (`GET|PUT /templates`, `GET|PATCH /settings` for fees/read threshold, `GET|POST /synonyms`, `DELETE /synonyms/:id`, `GET /products`): loading/empty/error+retry/success states; summary strip shows `—` while loading/unavailable; tabbed Khmer + English editors for `instock`, `oos`, `payment`; live preview using DB `MX-MASTER-3` product + draft fees; delivery fee inputs (step `0.01`); Save Templates (templates PUT then fees PATCH; partial-failure message preserves drafts; retry idempotent); synonym table with add/delete saving immediately (new rule boost `0.15`, unknown-SKU error keeps inputs, empty-state row); live phrase matcher tester using API products/synonyms and API threshold. Draft edits are local until Save. |
| **Channels** (`ChannelsView`) | Toggle Connected/Paused per channel, confidence slider, owner Telegram ID; Save sends one `PATCH /configuration` (settings + channel switches in one transaction) and Reload discards drafts. Services health pane still labels the AI worker as scaffold-only. |
| **Workflow Studio** (`WorkflowView`) | Six interactive pipeline stage cards, active-stage inspector with live counts/gate/fee values, jump buttons to relevant admin pages, Run Test Message. It is a card grid, not React Flow. |

### Test Webhook modal (`TestWebhookModal`)

- Triggered from Dashboard and Workflow Studio.
- Fields: customer name, channel, input type (`Text`, `Voice 0:09`, `Photo`, `Voice + Photo`), message text, plus three presets (Khmer MX Master 3 voice, Sony low-stock photo, out-of-stock cable tray).
- Runs `simulateWebhook`; shows routed destination, confidence, matched SKU, and reply text; links to the new thread in Inbox or to Approvals when escalated.

---

## 6. Current code map

```text
apps/web/
├── next.config.ts / postcss.config.mjs / tsconfig.json (strict)   # next.config loads root .env, exposes NEXT_PUBLIC_API_URL
├── public/assets/images/          # product photos referenced by PRODUCT_IMAGES (/assets/images/...)
└── src/
    ├── app/
    │   ├── layout.tsx             # metadata, fonts links, AppProviders
    │   ├── globals.css            # Tailwind 4 @theme tokens, fonts, typography, scrollbar
    │   ├── providers.tsx          # client: ShopBotProvider, ConsoleUiProvider, legacy hash redirect, modal
    │   ├── page.tsx               # public home
    │   ├── features/ how-it-works/ site/channels/ site/workflow/   # public site routes
    │   ├── (console)/layout.tsx   # Sidebar shell for console routes
    │   ├── (console)/dashboard|approvals|inbox|catalog|orders|templates|channels|workflow/page.tsx
    │   └── not-found.tsx
    ├── lib/routes.ts              # page ↔ route maps, legacy hash redirects
    ├── lib/navigation.ts          # client navigation hook (useRouter)
    ├── lib/api.ts                 # typed catalog + configuration API client, envelope/error parsing, DTO ↔ web type mapping
    ├── types.ts                   # all shared prototype types
    ├── context/ShopBotContext.tsx # state, localStorage, mock mutations, matching, interpolation, simulator (template/synonym mutations removed)
    ├── context/ConsoleUiContext.tsx # selected thread/ticket, modal state
    ├── data/initialData.ts        # seed catalog, approvals, threads, orders, templates, synonyms, settings
    └── components/                # Screen components + SiteShell + site/* public page bodies
```

Other important files:

- `apps/api/src/` — `server.ts`, `app.ts` (`AppDependencies` wires `checkDatabase`, `catalogService`, `configurationService`, `workflowService`, `webOrigin`, `writeToken`), `config/env.ts` (Zod env incl. `API_WRITE_TOKEN`), `lib/api_response.ts`, `lib/schemas.ts`, `lib/configuration_schemas.ts`, `routes/` (`health`, `product`, `configuration`, `template`, `settings`, `synonym`, `workspace`, `thread`, `approval`, `order`, `webhook`), `services/` (`catalog_service.ts`, `configuration_service.ts`, `workflow_service.ts`), `middleware/` (`error_handler.ts`, `cors.ts`, `write_auth.ts`), `app.test.ts`, `workflow.test.ts`. Exposes `/health`, `GET /products`, `POST /products`, `GET /products/:sku`, `PATCH /products/:sku/stock`, `GET|PATCH /configuration`, `GET|PUT /templates`, `GET|PATCH /settings`, `GET|POST /synonyms`, `DELETE /synonyms/:id`, `GET /workspace`, `GET /threads`, `GET /threads/:id`, `POST /threads/:id/messages`, `GET /approvals`, `POST /approvals/:id/approve`, `POST /approvals/:id/oos`, `GET /orders`, `POST /orders/:id/confirm`, `POST /orders/:id/dispatch`, `POST /webhooks/simulate`; CORS allows only `WEB_ORIGIN` with methods `GET,POST,PUT,PATCH,DELETE,OPTIONS`; mutating requests need `X-API-Key` = `API_WRITE_TOKEN`; real platform webhooks return 501; no user auth.
- `packages/db/` — `src/schema.ts` (Drizzle tables/checks; `synonyms.created_at`), `src/client.ts`, `src/queries/products.ts` (catalog list/detail, upsert, stock set/adjust), `src/queries/templates.ts` (`listReplyTemplates`, transactional `upsertReplyTemplates`, `REPLY_TEMPLATE_KEYS`), `src/queries/settings.ts` (`getShopSettings`, `updateShopSettings`, `DEFAULT_SHOP_SETTINGS_ID = 'default'`), `src/queries/synonyms.ts` (`listSynonyms` newest-first, transactional `insertSynonym` with product-existence check, `deleteSynonymById`), `src/seed.ts`, `migrations/0000_wet_psynapse.sql`, `migrations/0001_lonely_banshee.sql`, `drizzle.config.ts`. Migrations applied locally; seed script idempotent; catalog/configuration queries used by the API services.
- `services/ai_worker/` — `app/main.py` (FastAPI `/health` only), `requirements.txt`, optional `requirements-ai.txt`; inference endpoints not built.
- `docker-compose.yml` — PostgreSQL 17 only; requires `POSTGRES_PASSWORD` from `.env` (see `.env.example`).
- `pnpm-workspace.yaml` / root `package.json` — pnpm workspace (`apps/*`, `packages/*`) and scripts.
- `design/*.html` — original static HTML design references and `design/prompt.txt`; reference only, not runtime code.
- `metadata.json`, `.aistudio/`, `README.md` — legacy AI Studio tooling/boilerplate; not product requirements.
- Removed from the old prototype: root `src/`, `index.html`, `vite.config.ts`, root `tsconfig.json`, and npm/Vite package setup. Do not recreate them.

### Current API endpoints (`apps/api`, port 4141)

All responses use the `{ data, error, meta }` envelope.

| Method | Path | Behavior |
|---|---|---|
| `GET` | `/health` | DB ping; `200 { data: { status: "ok", database: "up" }, error: null, meta: {} }`; `503` `database_unavailable` on failure |
| `GET` | `/products` | Seeded catalog ordered by `name`; `data` array + `meta: { count }`; items are `{ sku, name, specs, price_usd, stock_qty, delivery_note, image_url }` |
| `POST` | `/products` | Upsert product by `sku`. Body: `{ sku, name, specs, price_usd, stock_qty?, delivery_note, image_url? }`; `price_usd` finite `>= 0` with at most 2 decimals and max `99999999.99`; `stock_qty` optional integer `0..2147483647` (defaults to `0` on create, preserves current stock on update when omitted); `image_url` optional `null` / `""` (normalized to `null`) or root-relative/`http(s)` URL. Returns product; `201` with `meta: { created: true }` for new SKU, `200` with `meta: { created: false }` for existing SKU. Invalid payload → `400 validation_error`; malformed JSON → `400 invalid_json` |
| `GET` | `/products/:sku` | Single product; `404` `product_not_found` if absent; `400` `validation_error` for invalid SKU (1–64 trimmed chars; `POST`/`PATCH` SKUs must match `[A-Za-z0-9][A-Za-z0-9._-]*`) |
| `PATCH` | `/products/:sku/stock` | Body `{ mode: "set", stock_qty }` or `{ mode: "adjust", delta }` (integer delta; negative reduces). Returns updated product. `404 product_not_found`; `409 insufficient_stock` with `details: { sku, available_stock }` when adjust would go below zero (stock unchanged); `409 stock_limit_exceeded` with `details: { sku, max_stock_qty }` above int4 max; `400 validation_error` for invalid SKU/body |
| `GET` | `/templates` | Keyed map `{ instock, oos, payment }`; each `{ body_kh, body_en, updated_at }`. `404 templates_not_found` if any of the three rows is missing |
| `PUT` | `/templates` | Full replacement; body is a strict object requiring all three keys (`instock`, `oos`, `payment`), each `{ body_kh, body_en }` (strict). Each body is trimmed, non-empty, max 2000 chars; any `{{...}}` token must be exactly one of `{{product_name}}`, `{{stock_qty}}`, `{{price_usd}}`, `{{delivery_note}}` (unknown, spaced, or multiline tokens rejected). Upserts all three in one transaction; returns the full map; `400 validation_error` |
| `GET` | `/settings` | `{ confidence_threshold, owner_telegram_id, phnom_penh_fee_usd, province_fee_usd, free_over_usd, updated_at }`; `404 settings_not_found` when no `default` row exists |
| `PATCH` | `/settings` | Strict partial update of the five fields above, at least one required. `confidence_threshold` `0.50–0.99` max 2 decimals; fees `0–99999999.99` max 2 decimals; `owner_telegram_id` trimmed 1–64 chars. Decimal values are stored as 2-decimal strings and serialized as JSON numbers. Returns full settings; `400 validation_error`; `404 settings_not_found` |
| `GET` | `/synonyms` | Synonym rules ordered `created_at DESC, id ASC` (newest first; seeded `syn-1..syn-4` keep seed order); `meta: { count }`; items are `{ id, label, phrases, sku, boost }` |
| `POST` | `/synonyms` | Body `{ phrase, sku }` (strict). `phrase` trimmed 1–500 chars and split on `/` or `,`, trimmed/lowercased into 1+ terms each max 200 chars (label = trimmed raw phrase); `sku` trimmed/uppercased and must exist in `products`. New rule: `id: syn-<uuid>`, boost `0.15`. `201` created rule; `404 product_not_found`; `400 validation_error` |
| `DELETE` | `/synonyms/:id` | Deletes the rule and returns the removed row; `404 synonym_not_found`; `400 validation_error` for invalid id |

- All mutating requests need the shared `X-API-Key` (`API_WRITE_TOKEN`, checked in `middleware/write_auth.ts`) — local-dev write protection only, not user auth. Do not expose these endpoints publicly. `price_usd` is serialized as a JSON number from the DB numeric column and written as a 2-decimal string. `image_url` is `null` when absent. Stock adjustments lock the product row (`SELECT … FOR UPDATE`) inside a transaction; upsert is a single parameterized `INSERT … ON CONFLICT DO UPDATE`. CORS allows only the configured `WEB_ORIGIN`; `apps/web/src/lib/api.ts` calls the API at `NEXT_PUBLIC_API_URL`.
- `/templates` loads templates, settings, synonyms, and products in parallel; Save sends one `PATCH /configuration` for templates + fees, so both are written in a single transaction and a bad fee writes nothing. `/channels` sends threshold, owner ID, and channel toggles in the same `PATCH /configuration`. Synonym add/delete saves immediately.

---

## 7. Design system and UX contract

The product is a **dark operations console** with a matching dark marketing site. Preserve its existing visual language unless the task is explicitly a redesign.

### Tokens (defined in `apps/web/src/app/globals.css` using Tailwind 4 `@theme`)

- Background/base: `#0E131C`; text: `#DEE2EF`; muted text: `#C2C6D6`; outline: `#424754`.
- Surface containers: lowest `#090E17`, low `#171C25`, base `#1B2029`, high `#252A34`, highest `#30353F`.
- Primary blue: `#ADC6FF` (on-dark accent); primary container `#4D8EFF`; on-primary-container `#001C46`.
- Secondary/tertiary orange family: `#FFB95F` / `#FFB786` (used for Instagram accents and some warnings).
- Semantic: success `#22C55E`; info `#38BDF8`; warning `#F59E0B`; error container `#93000A` with `#FFDAD6` text.
- Use the semantic token classes (`bg-dark-primary-container`, `text-dark-on-primary-container`, `border-dark-outline-variant`, `bg-dark-surface-container`, `text-success`, `bg-warning-container`, `text-dark-tertiary`, etc.) rather than raw hex values in components.

### Type and shape

- Headings/display: **Wix Madefor Display** (`font-headline`); body/labels: **Instrument Sans** with **Noto Sans Khmer** fallback; data/code: **Red Hat Mono** (`font-mono`). Use `khmer-text` / Khmer font fallback for all Khmer content.
- Utility sizes: display-md 28/36, headline-md 20/28, title-md 15/22, body-md 13/20, body-sm 12/18, label-lg 13/18, label-md 12/16, label-sm 12/14, mono-sm 12/16.
- Radii: sm 6px, md 12px, lg 16px. Gutter tokens: 4, 8, 12, 16, 24, 32 (`gutter-xs` … `gutter-xl`, `section`).
- Pattern: cards use `rounded-md bg-dark-surface-container border border-dark-outline-variant`; interactive primary actions use blue container buttons with dark text; secondary actions use elevated dark surface + border.
- Status meaning: warning/amber for pending/attention/low stock; success/green for approved, in-stock gates, connected; error/red for out-of-stock; info/blue for dispatched and technical tags; tertiary orange for Instagram accents.
- Tables sit inside bordered rounded containers with `overflow-x-auto`; row hover/selection uses surface container colors. Avoid light-mode-only colors; image thumbs sit on white `ProductThumb` frames.

### Interaction and accessibility

- Controls are real `<button type="button">` elements (use `type="submit"` inside forms) with visible labels or `aria-label`s. Preserve focus-visible rings, form labels, dialog semantics (`role="dialog"`, `aria-modal`, labelled title), and escape/close affordances where present.
- Layout is mobile-first: admin shell stacks vertically below `lg`; sidebar nav scrolls horizontally on mobile; grids collapse from 12-column to single-column.
- Keep Khmer/English toggle and bilingual preview behavior intact.
- `prefers-reduced-motion` is respected globally. Avoid unnecessary animation and decorative noise.
- Do not swap in generic dashboard styling, glassmorphism, neon gradients, emoji icons, or another font family.

---

## 8. Engineering rules for all agents

### General

- Inspect before editing. Preserve unrelated user changes; do not reformat whole files for a small task.
- Prefer small, focused changes that follow existing patterns, naming, and file organization.
- No new dependency without a concrete need; state why if adding one. Today the UI uses `lucide-react` icons.
- Keep public marketing content and admin console consistent when you change a product rule, value, or label.
- Never commit or expose secrets. Use environment configuration; `.env.example` documents required keys.
- Treat money as USD with consistent formatting; avoid floating-point surprises in new backend logic by choosing a safe decimal representation at the DB/domain boundary.
- If a requirement is ambiguous or conflicts with a documented rule, ask before changing product behavior. If you must proceed, state the assumption in your final message.
- Package manager is `pnpm` only in this monorepo; do not run `npm`/`yarn` or add their lockfiles. Ask before installing dependencies.

### Backend/API rules (`apps/api` has `/health` + catalog + configuration read/write)

- **API filenames are `snake_case`** (for example `webhook_routes.ts`, `catalog_service.ts`, `configuration_service.ts`; follow `AGENTS.md` and `CONSTRAINTS.md`).
- **Response envelope is `{ data, error, meta }`** (see `CONSTRAINTS.md`); validate all external inputs with Zod at the boundary.
- **Separate business logic from transport.** Route/controller modules handle HTTP, parsing, status codes, and calling services. Domain/service modules implement matching, gates, template interpolation, stock transitions, and ticket/order state machines. Data access belongs in repository/Drizzle modules.
- Validate every external boundary (webhooks, requests, env config) with Zod. Never trust client-supplied confidence, price, stock, or resolved status.
- Webhooks must be verified, normalized, and deduplicated by platform `messageId`; retries must not send duplicate replies or create duplicate tickets/orders.
- Stock mutations, approval resolution, and order confirmation must be transactional and concurrency-safe; stock never goes negative. Repeating an operation must not double-deduct.
- Keep secrets and third-party calls on the server. Return consistent error shapes and do not log sensitive customer/payment data.
- Add or update tests for changed business rules; keep pure domain functions independently testable. Existing API tests cover `GET /health`, CORS origin/preflight behavior, catalog read/write/stock, configuration and workflow success/error envelopes, and write-token enforcement via Vitest + Supertest (83 tests; services mocked, DB layer verified by `pnpm smoke:api`).

### Database rules (`packages/db`)

- PostgreSQL 17 with Drizzle. Schema and migrations live only in `packages/db`; never hand-edit production data or bypass migrations.
- Schema and initial migration exist in `packages/db/` (products, synonyms, templates, settings, channels, threads, messages, approvals, orders, webhook events with checks/indexes). Migrations `0000_wet_psynapse.sql` and `0001_lonely_banshee.sql` (adds `synonyms.created_at` for deterministic newest-first matching precedence) have been applied to local PostgreSQL 17; run `pnpm db:generate` only after intentional schema changes and review the generated SQL before `pnpm db:migrate`.
- Demo data is separate from migrations in `packages/db/src/seed.ts` (`pnpm db:seed`, idempotent upserts; no destructive reset). It reconciles the two order SKUs missing from the web mock (`STAND-ALU-01`, `HUB-USBC-8IN1`) by adding those products to the DB seed, and seeds the remaining catalog, synonyms, templates, settings, channels, threads, messages, approvals, and orders.
- Root `.env` is gitignored and loaded explicitly by `apps/api/src/server.ts`, `packages/db/drizzle.config.ts`, and `apps/web/next.config.ts` (which exposes only `NEXT_PUBLIC_API_URL` to the browser); never commit credentials or log their values.

### AI worker rules (`services/ai_worker` scaffold exists; only `/health` implemented)

- FastAPI in Python, targeting `faster-whisper` for Khmer/English voice transcription and image embeddings for product/photo matching and slip reading (`requirements-ai.txt` lists optional inference deps; not implemented yet).
- Return structured transcription/embedding/candidate data with confidence; keep timeouts and failure responses explicit.
- The worker does not decide prices, stock, approvals, or final customer replies. If it is unavailable, the API must degrade safely (for example, escalate to owner instead of guessing).

### Migration status and remaining work

- The Vite prototype was moved into the monorepo and now uses Next.js App Router routes; legacy `#hash` links redirect via `apps/web/src/lib/routes.ts`. Public/console route mapping is documented in §5.
- Every screen is API-backed: `/catalog` and `/templates` use focused routes, the rest render the shared `GET /workspace` snapshot. `ShopBotContext.tsx` keeps only the two demo counters in `localStorage`; do not port that as production persistence.
- Matching, gating, interpolation, approvals, order transitions, and simulator routing run in `apps/api` (`workflow_service.ts`, `configuration_service.ts`, `catalog_service.ts`) with transactional, idempotent Drizzle queries. Keep UI components declarative and keep new async boundaries on the same loading/empty/error/success pattern.
- Next.js + Tailwind are active in `apps/web`; daisyUI, Base UI, and React Flow are targeted but not installed. The Workflow Studio card grid is the current implementation, not React Flow.

### Validation commands (current monorepo)

See `HARNESS.md` for the full command list, environment notes, manual Play checks, and failure handling.

```bash
pnpm install      # ask before running if node_modules is missing
pnpm type-check   # tsc --noEmit across apps/web, apps/api, packages/db
pnpm lint         # currently also tsc --noEmit; ESLint is not configured
pnpm test         # apps/api Vitest + Supertest health/catalog/configuration tests (50)
pnpm build        # Next.js production build for apps/web
pnpm dev:web      # Next.js dev server, port 3000
pnpm dev:api      # Express API, port 4141 (loads root .env)
pnpm db:generate  # generate new Drizzle migration after schema changes
pnpm db:migrate   # apply migrations to PostgreSQL 17 (docker compose)
pnpm db:seed      # upsert idempotent demo rows (safe to re-run)
```

- If `node_modules` is missing, `pnpm install` is an explicit approval step. Never claim checks passed without running them.
- No Prettier/ESLint config, web tests, or Git repo exists yet.
- Record session state, blockers, and the exact next action in `HANDOFF.md` after every meaningful step.

---

## 9. Known gaps, inconsistencies, and risks

Do not present these as finished capabilities. They are known facts about the current prototype.

- **No user auth, and only Telegram ingestion is real**: writes need the shared `API_WRITE_TOKEN` header. `POST /webhooks/telegram` verifies `X-Telegram-Bot-Api-Secret-Token` (`TELEGRAM_WEBHOOK_SECRET`), dedups by `tg:<chat_id>:<message_id>`, records the thread, and sends auto-replies through the Bot API with `TELEGRAM_BOT_TOKEN`; escalated messages are not sent to the customer. Telegram voice notes are downloaded and transcribed (`services/transcription_service.ts`) with a Khmer-first prompt: Khmer is kept in Khmer script, English words stay in Latin script. Provider and model come from env (`TRANSCRIBE_PROVIDER`, `TRANSCRIBE_MODEL`); Gemini is the default when `GEMINI_API_KEY` is set. A failed, empty, or unconfigured transcription never sends a reply. `POST /webhooks/messenger|instagram` still returns 501. CORS allows only `WEB_ORIGIN`. There is no login, role check, or per-user authorization.
- **Matching inconsistency**: `qty = 2` is labeled Low Stock in Catalog but can auto-reply because the gate is `qty > 1`; marketing copy says "stock > 1". Decide and document a single rule before enforcing it in the backend.
- **Out-of-stock reply language**: `markTicketOutOfStock` always interpolates the English `oos` template, even for Khmer tickets.
- **Thread mutation by name**: approvals update every thread with the same customer name, ignoring channel and thread ID. Real systems must target the originating thread/conversation.
- **Stale stock on quick approve**: Dashboard quick approve passes the ticket's stored `stockQty` as override, which can overwrite a more recent live catalog quantity; the Approvals inspector uses live stock on load.
- **Unused rules/templates**: `payment` template has no dispatch path; `DeliveryFees.province` is not used to calculate totals; `freeOver` is stored/displayed but never applied. Order totals are seed values.
- **Order/stock integrity**: Mark Dispatched works from pending and does not mark an order paid; order actions are exposed in every status. There is no concurrency/transaction protection. Seed orders include SKUs missing from the web catalog mock (`STAND-ALU-01`, `HUB-USBC-8IN1`); the API catalog/DB seed includes them (and `/catalog` displays all 8 products), but all screens now read the same DB products, but seed order totals still do not reconcile with catalog prices.
- **Simulator limits**: `POST /webhooks/simulate` deduplicates by `external_message_id` in PostgreSQL, but the demo still fakes voice/photo/OCR inputs. Real Telegram text and voice messages are ingested (voice needs a transcription key); Telegram photo updates are acknowledged and ignored, and Messenger/Instagram payloads are not ingested (501).
- **Demo-only metrics**: "Avg. Response Time 1.8s", "+18% vs yesterday", channel/service health, OCR confidence, and automation-rate bases are seed/static values. Counters do not reset daily.
- **Persistence limits**: product, template, settings, channel, thread, approval, and order state live in PostgreSQL; only `messagesTodayBase`/`autoRepliedBase` counters persist in browser `localStorage`, so they differ per browser and do not reset daily.
- **Workflow mismatch**: UI calls the product a React Flow / Visual Workflow Studio target, but the current page is an interactive card grid; service-health labels are static, and the AI worker is scaffold-only.

- **Writes are not user-authenticated**: all mutating endpoints accept the shared local `API_WRITE_TOKEN` via `X-API-Key` (added by the Next.js proxy). Anyone holding that token can change stock, settings, approvals, and orders; there are no accounts, roles, or per-tenant scoping.
- **Messenger/Instagram ingestion is not implemented**: `POST /webhooks/messenger|instagram` returns 501; Telegram is implemented as described above, and `POST /webhooks/simulate` routes local test messages (deduplicated by `external_message_id`).
- **DB verified locally across all routes**: `packages/db` schema, migrations (`0000_wet_psynapse.sql`, `0001_lonely_banshee.sql`), and idempotent seed are applied to a local PostgreSQL 17 container; `/health`, catalog, configuration, and workflow reads/writes were verified against it, including stock guards, template variable validation, synonym SKU checks, transactional configuration writes, and order/approval idempotency; `scripts/smoke-api.mjs` re-checks the main paths. `docker-compose.yml` requires local `.env` with `POSTGRES_PASSWORD` (gitignored).
- **No real AI**: `@google/genai` was removed from web deps; `GEMINI_API_KEY` is not consumed. Voice "playback", transcription, photo matching, and payment-slip OCR are simulated labels/data. `services/ai_worker` has only `/health`; `faster-whisper` and embeddings are not implemented.
- **No realtime/notification side effects**: no platform webhooks, no Telegram owner callbacks, no payment confirmation, no real message sending.

When a task touches one of these areas, decide whether the task is to preserve, document, or fix it. Never quietly paper over it with misleading copy.

---

## 10. Agent working protocol

1. **Orient** — Read `AGENTS.md`, this file, and the task-relevant companions (`CONSTRAINTS.md`, `GUARDRAIL.md`, `DESIGN.md`, `HARNESS.md`, `HANDOFF.md`). Inspect the relevant source files and current data flow. The project is now a monorepo: `apps/web` (Next.js), `apps/api` (health + catalog + configuration API), `packages/db` (schema, migrations, seed, catalog/configuration queries), `services/ai_worker` (health scaffold).
2. **Clarify scope** — Identify whether the request is UI polish, behavior change, data/rule change, or backend integration. Keep related changes scoped; don't mix a full backend wiring into an unrelated UI task.
3. **Plan minimally** — List the exact files you will change. Preserve existing patterns and seed data unless the task requires otherwise.
4. **Implement** — Keep business rules in the appropriate layer, keep copy and accessibility consistent, and handle Khmer text and edge cases (zero/one/two stock, unmatched queries, empty filters, duplicate customers).
5. **Verify** — Use `HARNESS.md`: once dependencies are installed, run `pnpm type-check`, `pnpm lint`, `pnpm test`, and `pnpm build`; manually exercise affected flows and one edge/failure case; check for unintended changes to seed/demo behavior. Add tests where the runner exists.
6. **Update handoff** — Record files changed, verification evidence, blockers, and next action in `HANDOFF.md` (keep under 60 lines).
7. **Report** — Summarize what changed, files touched, checks actually run, and any unresolved conflict or assumption. Do not claim checks that were not run.

### Definition of done

- Behavior matches the requested change and the documented domain rules above (or the explicitly approved rule change).
- Type check and build pass via `HARNESS.md`, or the missing-tool/missing-dependency blocker is reported honestly.
- Existing visual tokens, responsive layouts, bilingual/Khmer handling, and accessibility affordances are preserved.
- Seed/demo edits do not hide real backend gaps; target-repo changes include validation, migration, and tests where applicable.
- `HANDOFF.md` records verification evidence, blockers, and the next action.
- Final response is concise and honest about what remains simulated or unimplemented.

---

## 11. Sub-agent / task handoff template

Reusable task starters live in `PROMPT.md`; current session state lives in `HANDOFF.md`. When delegating work to another agent, replace the bracketed fields and include this context:

```text
You are working on Shop Bot (omnichannel auto-reply + inventory console).
Read AGENTS.md, MASTER_PROMPT.md, CONSTRAINTS.md, GUARDRAIL.md, and HANDOFF.md
first (DESIGN.md for UI work). This is the Shop Bot monorepo: apps/web
(Next.js), apps/api (Express health + catalog + configuration API), packages/db (Drizzle schema),
services/ai_worker (FastAPI health scaffold).

Task: [specific outcome]
Scope / files: [areas to touch; areas to avoid]
User-visible behavior: [what should change, including Khmer/English if relevant]
Business-rule constraints: [threshold, stock gate, templates, order rules, etc.]
Acceptance criteria: [testable checks]
Validation: [commands and manual flows]
Report back: summary, files changed, checks run, assumptions/open questions.
```

---

## 12. Quick reference

- Brand: **Shop Bot** — "Omnichannel Auto-Reply & Inventory AI".
- Channels: `Messenger`, `Instagram`, `Telegram`; webhook paths `/webhooks/messenger`, `/webhooks/instagram`, `/webhooks/telegram`.
- Owner Telegram default in seed: `@shop_owner_kh`.
- Default threshold: `0.85`; default fees: PP `$1.50`, province `$2.50`, free over `$120`.
- Default admin entry: `/dashboard` for legacy `#` hashes unknown/empty→`/dashboard`; public site home is `/`. Legacy `#dashboard`, `#landing`, etc. redirect via `apps/web/src/lib/routes.ts`.
- Storage key: `shop_bot_state_v1` (browser localStorage, now only the two demo counters `messagesTodayBase`/`autoRepliedBase`).
- Seed catalog: `MX-MASTER-3`, `DESK-140-PRO`, `SONY-XM5-SLV`, `EDIFIER-S880`, `KEYCHRON-K2`, `CABLE-TRAY-BLK`.
- Ports: web **3000**, API **4141**, AI worker **8000**; database **PostgreSQL 17** via `docker-compose.yml`.
