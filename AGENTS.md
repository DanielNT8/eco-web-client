# AGENTS.md — eco-web-client (Frontend SPA)

## 1. Identity & Architecture
- **Stack:** React 19 + Vite 6 + Tailwind v4 + React Router v7 -> migrating incrementally to **TypeScript + Feature-Based Architecture (`src/app/`, `src/shared/`, `src/features/*`) + `openapi-typescript`/`openapi-fetch` + TanStack Query v5 + React Hook Form + Zod + Zustand**.
- **Hosting & Security:** Migrating from Vercel to **Cloudflare Pages** (`*.pages.dev`) with Pages Functions `/api/*` proxy (`HttpOnly; Secure; SameSite=Lax` cookies), Cloudflare Turnstile, Web Analytics, and Sentry.
- **Docs:** `docs/ARCHITECTURE.md`, `docs/BUSINESS_LOGIC.md`, `docs/TECH_DEBT.md`, `docs/adr/`, `docs/specs/`.

## 2. Commands
- Dev: `npm run dev`
- Lint: `npm run lint`
- Build: `npm run build`
- Test (once Vitest added): `npm test`

## 3. Hard Rules
- **Spec-First:** Never implement features/refactors touching > 2 files without an `APPROVED` spec in `docs/specs/<slug>.md`.
- **Git PR Flow:** Implement every slice on a `feat/*|fix/*|docs/*|chore/*` branch -> push and open 1 single PR via `gh pr create` -> **NEVER auto-merge** (always return the PR URL so the owner verifies green CI and manually Squash-and-merges into `main`; NEVER push directly to `main`).
- **Secret Boundary:** NEVER read, list (`dotnet user-secrets list`), or modify real `.env` files, `UserSecrets` (`secrets.json`), or Render/Vercel/Cloudflare env vars; only update empty/placeholder templates (`.env.example`, `appsettings.json`).
- **Pre-PR Verification Gate:** After lint/test/build/`pr-reviewer` PASS, always stop before committing, pushing, or opening a PR and print any newly added config template keys so the owner can verify locally first.
- **Rule Evolution:** Whenever the owner introduces a new long-term workflow or standard, proactively propose updating `AGENTS.md` or the relevant skill and wait for explicit approval before editing.
- **Commits & Language:** English Conventional Commits. 100% English code/types/identifiers; Frontend maps Backend `ProblemDetails` `errorCode` to localized Vietnamese/English UI messages.
- **Feature Boundaries & Security:** Keep domain logic isolated under `src/features/<domain>/{api,components,hooks,pages,types}`. Protect `/admin/*` with `<AdminRoute>`, sanitize HTML with `DOMPurify`, validate `import.meta.env.VITE_*` with Zod, use Direct Signed Upload to Cloudinary, and NEVER commit `.env` or `.exe` binaries.
- **Owner Clarity & Proactive Docs Sync:** Explain every Frontend structural/config change clearly in Backend-friendly terms. After every completed slice or business-rule change, proactively sync `docs/BUSINESS_LOGIC.md`, `docs/ARCHITECTURE.md`, and `docs/TECH_DEBT.md` via `pr-changelog-sync`.

## 4. Orchestration & Token Guardrails
- **Native Orchestrator First:** Handle small/linear tasks directly in the main `Orchestrator` mode; use `eco-dev` plugin subagents (`architect`/`pr-reviewer` on `inherit`; `implementer`/`qa-guardian` default `flash` for CRUD/UI/lint/routine refactors) for parallel disjoint slices, QA, or PR audits.
- **Criteria-Based Escalation:** Orchestrator MUST pass `Model: "inherit"` (or `"pro"`) if ANY applies: (a) money/wallet/ledger/payments/auth/token/security; (b) cross-module/cross-repo or API contract/DB schema changes; (c) concurrency/transactions/idempotency; (d) ambiguous spec/design decisions; (e) > ~5 files; (f) `flash` failed once on the slice. *(Frontmatter cannot pin Neon/Carbon/Opus; select it in the chat menu and pass `Model: "inherit"`.)*
- **Session Continuity & Proactive Coaching:** Proceed directly from `Status: APPROVED` Spec to execution in the **same chat session** (no mandatory reset); proactively suggest `/compact` when context grows long, or recommend helpful slash commands (`/plan`, `/grill-me`, `/learn`, `/boost`) and skills (`react-safe-refactor`, `api-contract-sync`, `pr-changelog-sync`). Subagents obey <= 25-line Return Contract.
