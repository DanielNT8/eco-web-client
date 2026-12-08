# Master Frontend Backlog & Technical Debt — `eco-web-client`

Organized sequentially across Phases 1–3. Every slice must be executed via an `APPROVED` Spec in `docs/specs/<slug>.md`, with changes explained clearly in Backend-friendly terms.

> **Verified Positive Baseline:** `src/App.jsx` **already implements `React.lazy` + `Suspense`** for page routes; preserve this while adding `<AdminRoute>` and tightening chunks.

---

## Phase 1 — Critical Security, Auth Bug Fixes, Hygiene & Cloudflare Pages Migration
| ID | Priority | Task & Verified Evidence | Target Outcome |
| :--- | :--- | :--- | :--- |
| **FE-01** | **P0 CRITICAL** | **Protect `/admin/*` Routes:** `src/App.jsx` (lines 63–70) renders all 7 `/admin/*` pages with ZERO authentication or Admin role guard—any anonymous visitor can open Admin views. | Add `<AdminRoute>` wrapper in `src/app/` verifying authenticated session + `Admin` role before rendering lazy Admin routes (defense-in-depth alongside Backend `[Authorize(Roles = "Admin")]`). |
| **FE-02** | **P0 CRITICAL** | **Fix Broken Auth & API Client Logic:** `src/utils/api.js` (Community/Events/Donations/Admin) has **NO 401 refresh interceptor**; both `api.js` and `authApi.js` use invalid `process.env.NODE_ENV` + hardcoded Render URLs; `authApi.js` lacks a single-flight lock (concurrent 401s trigger duplicate refreshes); `AuthContext.jsx` calls `JSON.parse(storedUser)` without `try/catch`, stores refresh tokens in `localStorage`, and `resendVerificationCode` calls `/api/auth/forgot-password`. | Unify HTTP client using Zod-validated `import.meta.env.VITE_*`, add single-flight 401 refresh queue across ALL API calls, migrate refresh tokens to `HttpOnly; Secure; SameSite=Lax` cookie via `/api/*` proxy, guard storage parsing, and point resend-OTP to the dedicated endpoint. |
| **FE-03** | **P0 Hygiene** | **Repo Hygiene, Dead Files & CI Gates:** `.env` exists at root and is NOT in `.gitignore`; `public/CHAMsetup.exe` binary is tracked in Git; unused `Pally_Complete/` folder and 4 unused `*Forest.jsx` files (`BambooForest.jsx`, `MixedHardwood.jsx`, `SemiDeciduousForest.jsx`, `Wetland.jsx`) remain; `eslint.config.js` disables `"no-unused-vars": "off"`. | Ignore `.env` / `.env.*` in `.gitignore` + add `.env.example`; move `CHAMsetup.exe` to GitHub Releases / Cloudflare R2; remove `Pally_Complete/` & unused `*Forest.jsx` files; enable strict ESLint `no-unused-vars`; add GitHub Actions CI (`lint` + `build` + `test`) + `Gitleaks` + `Dependabot`. |
| **FE-04** | **P1 Infra** | **Migrate Deployment from Vercel to Cloudflare Pages (`*.pages.dev`):** Step-by-step setup & migration guide. | Author migration guide & files: `public/_redirects` (SPA fallback), `public/_headers` (CSP, `X-Frame-Options`, `X-Content-Type-Options`), `functions/api/[[path]].ts` (Cloudflare Pages Functions proxy to Cloud Run forwarding `Cookie` + SSE `Cache-Control: no-cache, no-transform`), **Cloudflare Turnstile** on Auth/Donation/Inquiry forms, **Cloudflare Web Analytics**, and **Sentry Free**. Delete the Vercel project after Cloudflare Pages runs stably in production. |

## Phase 2 — TypeScript, OpenAPI Contract & Feature-Based Refactor
| ID | Priority | Task | Target Outcome |
| :--- | :--- | :--- | :--- |
| **FE-05** | **P1** | **TypeScript + OpenAPI Contract-First:** Eliminate manual DTO drift against `eco-api`. | Enable TypeScript incrementally (`strict: true` on new/migrated files), integrate `openapi-typescript` + `openapi-fetch` synced to `.NET 10` `/openapi/v1.json`, and build centralized English `ProblemDetails` `errorCode` -> Vietnamese/English UI translator. |
| **FE-06** | **P1** | **Feature-Based Migration, Perf & Security Hardening:** Reorganize mixed `src/pages/` + `src/admin/` + `src/utils/` into `src/app/`, `src/shared/`, and `src/features/*`. | Migrate slice-by-slice (`auth` -> `community` -> `events` -> `donations` -> `admin` -> `forests`); adopt **TanStack Query v5**, **React Hook Form + Zod**, **Zustand**, **Direct Signed Upload** to Cloudinary, `<LazyMotion features={domAnimation}>`, `DOMPurify`, and `@tanstack/react-virtual` for large Admin tables. |

## Phase 3 — Automated Testing, Game *Chạm* & Product AI UI
| ID | Priority | Task | Target Outcome |
| :--- | :--- | :--- | :--- |
| **FE-07** | **P2** | **Frontend Test Pyramid:** Zero test coverage today. | Configure **Vitest + React Testing Library + MSW** for Auth/`AdminRoute`/401-refresh/Community/Donation flows and **Playwright** smoke E2E checks. |
| **FE-08** | **P2** | **Unity Game *Chạm* Profile & AI UI:** Surface new `eco-api` capabilities on Web. | Add `features/game-profile` (player level/coins/top-up via PayOS) and `features/ai-assistant` (SSE RAG chat widget with `AbortController` + Admin Analytics Copilot panel). |
