# PROMPT.md — Task Prompts for Agents

> Copy-paste starters for Shop Bot. They assume `AGENTS.md`, `MASTER_PROMPT.md`, `CONSTRAINTS.md`, `GUARDRAIL.md`, `DESIGN.md`, `HARNESS.md`, and `HANDOFF.md` exist. This repo intentionally does not keep separate `TASK.md`, `PHASE.md`, or `CONTEXT.md` files unless the user asks.

## Resume / Switch Agents

You are taking over a task from another agent.

1. Read `AGENTS.md`, `MASTER_PROMPT.md`, `HANDOFF.md`, `CONSTRAINTS.md`, and `GUARDRAIL.md`. Read `DESIGN.md` if UI work is involved.
2. Check whether this is a Git repository; if yes, run `git status --short --branch` and `git diff --stat`. If not (current state), trust inspected files and `HANDOFF.md`, and say so.
3. Summarize the current state and your next step in 3 lines before editing.
4. Continue from **Exact Next Action** in `HANDOFF.md`. This is the Shop Bot monorepo: `apps/web` (Next.js), `apps/api` (Express health + catalog + configuration API), `packages/db` (Drizzle schema), `services/ai_worker` (FastAPI health scaffold). Verify through `HARNESS.md` (Build -> Play -> Feedback -> Repeat).
5. Update `HANDOFF.md` before stopping or switching agents.

## Implement One Outcome

Read `AGENTS.md`, `MASTER_PROMPT.md`, `CONSTRAINTS.md`, `GUARDRAIL.md`, and `HANDOFF.md`; read `DESIGN.md` for UI work. Implement this single observable outcome:

> **[describe one outcome, e.g. "Catalog page handles a qty=2 product and shows low-stock badge correctly"]**

- Work in the existing monorepo (`apps/web`, `apps/api`, `packages/db`, `services/ai_worker`); do not recreate Vite or a second prototype.
- Keep the diff minimal; do not fix unrelated known gaps.
- Preserve Shop Bot domain rules and Khmer/English behavior; every screen reads the API, so keep new flows async with loading/empty/error/success states.
- Validate with `HARNESS.md` (`pnpm type-check`, `pnpm lint`, `pnpm test`, `pnpm build`, manual route checks); record actual results honestly.
- Update `HANDOFF.md` with files changed, verification evidence, and next action.

## Fix a Bug

Reproduce **[bug description]** and capture the failing state, expected behavior, and root cause before editing. Use the paths in `MASTER_PROMPT.md` §6. Make the minimal root-cause fix, preserve existing domain rules, and add/update a Vitest + Supertest test for API behavior or a pure-function test where a runner exists. Verify with `HARNESS.md` and update `HANDOFF.md`. If the bug cannot be reproduced, record exactly what you tried and what remains unknown.

## Code & Security Review

Review the changed files (or `git diff` when Git exists) against `AGENTS.md`, `MASTER_PROMPT.md`, `CONSTRAINTS.md`, `GUARDRAIL.md`, and `DESIGN.md`. Flag, with file and line references:

1. Security, auth, webhook-verification, secret-exposure, or tenant-isolation gaps; `DATABASE_URL`/provider keys leaking into client code.
2. Naming or layering violations: `snake_case` backend/DB, thin routes, business logic in services, thin UI components, no DB imports in `apps/web`.
3. Missing Zod validation, error handling, or `{ data, error, meta }` response envelope compliance in `apps/api`.
4. Guardrail bypasses: `any`, `@ts-ignore`, dead code, skipped checks, unapproved dependencies, npm/yarn usage.
5. Shop Bot rule regressions: confidence threshold, stock gate and `0/1/2` stock cases, Khmer/English handling, templates, approval/stock deduction behavior, seed/demo claims.
6. Unrun verification or missing `HANDOFF.md` updates.

Report findings by severity; do not silently fix code during a review unless asked.
