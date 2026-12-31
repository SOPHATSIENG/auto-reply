# HANDOFF.md

> Updated 2026-12-30. Keep under 60 lines. Workspace is not a Git repository; branch fields stay `None` until Git is initialized.

## Current State

- **Last Agent:** Buffy (Freebuff)
- **Branch:** None — workspace is not a Git repository
- **Status:** every console screen and the public site are API-backed. Writes need the shared `API_WRITE_TOKEN` via the Next.js proxy (local-dev protection, not user auth). **Telegram ingestion is real via long polling by default** (`TELEGRAM_MODE=polling`, no ngrok needed); `POST /webhooks/telegram` remains available for `TELEGRAM_MODE=webhook` (verifies `TELEGRAM_WEBHOOK_SECRET`). Messenger/Instagram still return 501.

## Done & Verified

- [x] Monorepo migration (`apps/web`, `apps/api`, `packages/db`, `services/ai_worker`) + docs.
- [x] DB: migrations `0000` + `0001` applied; idempotent seed `pnpm db:seed`. Docker Desktop + `docker compose up -d` (postgres:17 healthy on 5432).
- [x] API: catalog, configuration (`GET|PATCH /configuration` transactional), workflow (workspace, threads, approvals, orders, `POST /webhooks/simulate`), and real `POST /webhooks/telegram`.
- [x] Write protection: `X-API-Key` = `API_WRITE_TOKEN` on every mutating route, added server-side by `apps/web/src/app/api/backend/[...path]/route.ts`. Telegram webhook is exempt (`SIGNATURE_AUTHENTICATED_PATHS` in `middleware/write_auth.ts`) because it checks its own secret.
- [x] `apps/web/src/lib/server_env.ts` loads the root `.env` inside route handlers (next.config.ts loading does not reach them). Fixes `proxy_misconfigured`.
- [x] Telegram bot `@chatpt45_bot` (id 9069852410) switched from ngrok webhook to **long polling** (`getUpdates`): extracted shared `services/telegram_update_service.ts`, added `deleteTelegramWebhook`/`fetchTelegramUpdates` in `services/telegram_api.ts`, added `services/telegram_polling_service.ts`, added optional `TELEGRAM_MODE` (`polling` default / `webhook`) in `config/env.ts` and `.env.example`, and wired clean startup/shutdown in `server.ts`. On startup, polling clears any stale webhook with `drop_pending_updates: false` so queued messages are delivered without ngrok.
- [x] Live check after server reload: `getWebhookInfo` confirmed `url: ""` and `pending_update_count: 0` (ngrok webhook deleted, all queued updates drained); thread reached 16 messages including live Khmer voice transcription (`Voice 0:02`) -> Gemini AI match (`EDIFIER-S880`, score `1.00`) -> Auto-Reply.
- [x] Checks run: `pnpm type-check` (pass), `pnpm test` (104 passed, 5 files), `pnpm smoke:api` (14 passed / 0 failed).
- [x] Telegram **voice notes** are read: `POST /webhooks/telegram` downloads the audio with `getFile`, transcribes it (`services/transcription_service.ts`, Khmer-first prompt: Khmer stays in Khmer script), then runs the normal match/reply rules. Provider/model from `TRANSCRIBE_PROVIDER` + `TRANSCRIBE_MODEL`; Gemini default, OpenAI Whisper alternative. Failed/empty/unconfigured transcription sends no reply.
- [x] AI product matching enabled via `services/ai_matcher_service.ts` (Gemini structured JSON using `GEMINI_API_KEY` + optional `AI_MATCH_MODEL`): analyzes natural Khmer/English/voice-transcript typos and returns `{ sku, confidence, intent, reason }` validated against the live catalog, with automatic fallback to deterministic rules if unconfigured or failing. Pricing/stock/threshold gate remain in the API layer.
- [x] Escalated Telegram messages now send an immediate Khmer/English holding reply via Bot API (ticket stays pending in `/approvals`). Added 7 Khmer synonym rules (`syn-kh-*`). Merged old duplicate Telegram threads into `tg:6803915935`; removed the 5 demo/smoke-test threads.
- [x] Owner replies on Telegram now send via Bot API: `POST /approvals/:id/approve`, `POST /approvals/:id/oos`, and `POST /threads/:id/messages` call `deliverTelegramThreadReply` (returns `meta.reply_sent` / `telegram_message_id` / `reply_error`, keeps DB success if Bot API fails). Supports both new `tg:<chat_id>` and legacy `tg:<chat_id>:<message_id>` threads.
- [x] One thread per Telegram user: `POST /webhooks/telegram` passes `external_thread_id: tg:<chat_id>`, `recordSimulatedWebhook` reuses/updates existing `(channel, external_thread_id)` threads instead of creating duplicates, and `listThreads` sorts by `updatedAt DESC`.
- [x] Root `"dev"` script now runs both `@shop-bot/web` and `@shop-bot/api` in parallel via `pnpm --parallel --filter @shop-bot/web --filter @shop-bot/api dev`.
- [x] Real-time inbox/approval sync via Socket.IO (`socket.io` on `apps/api`, `socket.io-client` on `apps/web`). API emits `inbox:thread_updated`, `inbox:thread_deleted`, and `inbox:approval_updated` immediately after DB writes (before outbound Telegram Bot API calls). `/inbox` shows a live `Live` / `Reconnecting…` indicator and disables the 5s fallback poll while connected.
- [x] Improved CSV product importer: auto-detects `,`/`;`/`\t` delimiters, normalizes headers (spaces/currency/punctuation), parses formatted prices (`$1,299.50`), returns `detected_headers` and `skip_reasons`, and shows an error banner (instead of green success) when 0 items import.
- [x] Made `/approvals` and `ai_matcher_service.ts` dynamic for unmatched follow-ups (like Khmer "cheaper/other model" inquiries): AI prompt now suggests real lower-priced in-stock alternatives from the live catalog with 1 retry on transient network error; `/approvals` hides `$0.00` / `stock_qty` and disables Mark Out of Stock when no SKU is matched, adds a live catalog alternative dropdown sorted lowest price first, and updates stale Telegram delivery copy.
- [x] Upgraded `/catalog`: fixed-height desktop layout where only the product table body scrolls (sticky header), select-all/indeterminate & per-row checkboxes, bulk delete (`POST /products/bulk-delete`), single edit (`Pencil` → inline form with SKU locked) and single delete (`DELETE /products/:sku`, returns `409 product_in_use` when referenced by orders/approvals).
- [x] Checkout/QR owner approval flow + pasted/QR image delivery wired: checkout details or payment/QR requests queue a `pending` `ABA / KHQR` ticket in `/approvals` with the saved `payment` template, alert live via Socket.IO + `Sidebar.tsx` pending badge (and numeric `owner_telegram_id` DM), and forbid invented bank numbers. `ApprovalsView.tsx` supports Ctrl+V image paste + upload (PNG/JPEG/WebP, max 5 MB) with preview/remove; `POST /approvals/:id/approve` sends the attached image first (via `8mb` scoped JSON limit + `sendTelegramPhoto` base64 upload), else `PAYMENT_QR_IMAGE_PATH` (`apps/api/private/payment-qr.jpg`, gitignored) for `ABA / KHQR`, else product photo.
- [x] Replaced hardcoded `"Escalated to shop owner..."` inbox reply with `decision.replyText`; added warm bilingual `/start` greeting; upgraded `ai_matcher_service.ts` with compact 489+ product catalog format, `send_image` boolean, and human-like rules for category/browse (e.g. "oils"), photo requests, alternatives, and greetings.
- [x] Fixed false-positive fallback matching in `workflow_service.ts` (`matchMessageToProduct`): whole-word matching for Latin tokens + generic English/Khmer stop-words (`photo`, `product`, `រូប`, `ភាព`, `រូបភាព`, etc.) + best-score selection, so `"photo"` no longer matches `"Hot Chilli"` and `"រូបភាព"` no longer matches the projector.
- [x] Live check on the running API (no key in `.env`): voice update → `200 {reason: "transcription_not_configured"}`.

## In Progress / Not Run

- [x] Telegram voice/AI speed tuned: switched both `transcription_service.ts` and `ai_matcher_service.ts` default to `gemini-3.5-flash-lite` (avoiding `gemini-3-flash-preview` live `429` quota errors and `gemini-3.5-flash` 9.3s–>10s timeouts; `gemini-3-flash-preview` remains fallback #1 with `thinkingBudget: 0`). Added single-pass `analyzeAudioMessageWithAi` (1 Gemini call instead of 2, compact 489-product catalog: `39,397 → 30,441` chars, strict empty-speech anti-hallucination rule) wired via `telegram_polling_service.ts` (`downloadTelegramFile` runs concurrently, `match_override` skips the 2nd LLM call in `workflow_service.ts`, keeps `recentMessages` per chat, falls back to `transcribeAudio` on error). Verified: `pnpm type-check`, `pnpm lint` (tsc), `pnpm test` (126 passed, 7 files).
- [ ] Telegram photo updates are still acknowledged and ignored (no OCR).
- [ ] API is local dev without user auth, automated web tests, or Git.
- [ ] `GET /webhooks/telegram` is not supported; Telegram only POSTs in webhook mode.

## Exact Next Action

1. Test a new text message and Khmer voice note in `t.me/chatpt45_bot` and verify replies plus `/inbox` updates.
2. Only if deploying behind a public HTTPS URL later: set `TELEGRAM_MODE=webhook` and register `POST /webhooks/telegram` with `setWebhook` and `TELEGRAM_WEBHOOK_SECRET`.
3. Optional: add Messenger/Instagram signature verification.

## Blockers / Gotchas

- `TELEGRAM_MODE` defaults to `polling`; avoid running two API instances against the same `TELEGRAM_BOT_TOKEN` simultaneously (`getUpdates` returns HTTP 409).
- Actual API routing gate is `matched product && stock_qty > 0 && confidence >= threshold` (0.85 default); docs that say `qty > 1` are stale. Gate and inventory behavior were not changed.
- Web dev retries higher ports when 3000 is occupied. Live Socket.IO probes on `127.0.0.1:4141` passed (HTTP 101), but `[::1]:4141` refused connections; API binds IPv4 only. If browser `localhost` sockets fail, try `NEXT_PUBLIC_API_URL=http://127.0.0.1:4141` and restart Next. Browser address choice is unconfirmed.
- Intent-aware replies use live catalog prices and stock, ask when the item is unclear, and now automatically attach a product reference image whenever a single confident non-clarification match has `image_url` (even without an explicit photo request). Build warned about broad tracing at `apps/web/src/lib/server_env.ts:20`.
- `GET /templates` returns `{ instock, oos, payment }`; `GET /synonyms` is newest-first.
- `apps/web/AGENTS.md` is auto-generated by Next.js; root rules still govern.
