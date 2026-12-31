# GUARDRAIL.md — Quality & Safety Layers

> Each layer catches mistakes an AI agent tends to make. Several layers are still partial in this monorepo; never claim a missing guardrail is active. Run checks using `HARNESS.md`.

## Stacked Guardrails

| Layer | Current monorepo | Still missing | What it catches |
|---|---|---|---|
| **Types** | `pnpm type-check` (`tsc --noEmit`) with `strict: true` in `apps/web`, `apps/api`, `packages/db` | Verified baseline after `pnpm install` | Wrong data shapes, null mistakes |
| **Lint** | `pnpm lint` currently aliases `tsc --noEmit` | ESLint config/dependency not set up | Risky patterns, unused/dead code |
| **Format** | Not configured | Prettier config/script not set up | Inconsistent style, noisy diffs |
| **Tests** | Vitest + Supertest in `apps/api` (`src/app.test.ts`, `src/workflow.test.ts`: health + catalog + configuration + workflow envelopes + CORS + write-token enforcement, 83 tests) via `pnpm test`; `pnpm smoke:api` (`scripts/smoke-api.mjs`) checks a live API + DB | Automated web tests, DB integration tests | Broken behavior, regressions |
| **Build** | `pnpm build` (Next.js production build for `apps/web`) | API/worker build pipelines (API `build` = `tsc --noEmit`; worker no test/build) | Broken imports, type/bundle failures |
| **History** | No Git repository in workspace | Git commits, PR review | Mistakes that cannot be undone |

## Enforcement Rules

- **Types:** never bypass with `any`, `as unknown as`, `@ts-ignore`, or similar directives. Strict mode is enabled in all TS packages; do not weaken tsconfig to hide errors. Fix types at the root cause.
- **Lint:** when ESLint is added, fix warnings/errors at the root cause. No unjustified `eslint-disable`. Today report `pnpm lint` honestly as a `tsc --noEmit` check.
- **Format:** when Prettier is added, format touched files so diffs stay clean and minimal; no whole-repo formatting churn.
- **Tests:** every new API behavior and bug fix gets a Vitest/Supertest test where practical; add web tests when a runner is set up. Keep pure domain functions independently testable. Do not claim `pnpm test` passed unless run.
- **Build:** every code change must pass `pnpm build` (web) and type checks before being called done. Do not disable type checking or minification to make a build pass.
- **History:** if Git is initialized, commit small logical units. Never force-push shared branches, rewrite shared history, or use `--no-verify`. Do not initialize Git or push unless the task asks.
- **Dependencies:** use `pnpm` only. Do not install dependencies or add packages silently. Missing `node_modules` is a setup blocker, not a code failure; ask before running `pnpm install`. Never commit `package-lock.json`/`yarn.lock`.

## Hard Security Boundaries

- Never commit `.env` files, API keys, passwords, tokens, cookies, or private credentials. Only `.env.example` belongs in the repo.
- Never expose provider keys or server secrets (`DATABASE_URL`, `GEMINI_API_KEY`, etc.) in Next client code or browser bundles. Only `NEXT_PUBLIC_*` browser-safe values may be public. `apps/web/next.config.ts` exposes only `NEXT_PUBLIC_API_URL`; API CORS allows only the configured `WEB_ORIGIN`.
- Never run `DROP DATABASE`, `TRUNCATE`, destructive migrations, volume removal (`docker compose down -v`), or database resets without explicit human confirmation.
- Never concatenate raw SQL strings; always parameterize through Drizzle ORM in `packages/db`.
- Never log passwords, tokens, session IDs, cookies, customer PII, addresses, phone numbers, or payment-slip/bank details. API logging must stay limited to safe error messages.
- Backend endpoints must verify webhook authenticity, enforce auth/authorization and tenant scope, validate external input with Zod, and deduplicate by `messageId` before replies or ticket creation. These endpoints are **not built yet** — do not claim them.
- Never touch production configs, send real customer messages, confirm real payments, or merge to `main` without review/approval.
- Keep demo/seed data fictional. Never put real customers, phone numbers, addresses, bank references, or payment slips into the repo.
- `apps/web` must never import `packages/db` or use DB credentials; `services/ai_worker` must never make pricing/stock/approval decisions.

## Failure Rules

- Report the exact failing command and error; do not hide or reinterpret it.
- Fix root causes. Do not silence errors, skip checks, or change compiler/lint rules to get green output.
- If a guardrail is unavailable (deps missing, ESLint/Prettier absent, no DB/Docker, no Git), state that it could not be run and why. Do not claim a pass you did not observe.
