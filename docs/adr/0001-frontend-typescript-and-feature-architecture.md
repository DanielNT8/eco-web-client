# ADR-0001: Keep React 19 + Vite SPA, Migrate Hosting to Cloudflare Pages, and Upgrade Incrementally to TypeScript & Feature-Based Architecture

- **Date:** 2026-12-08
- **Status:** Accepted
- **Deciders:** Project Owner & Principal Software Architect
- **Related Docs:** `docs/ARCHITECTURE.md`, `docs/TECH_DEBT.md`

## 1. Context
`eco-web-client` runs on React 19 + Vite 6 + Tailwind v4 (already using `React.lazy` + `Suspense` in `App.jsx`), currently deployed on Vercel Free. However, code auditing uncovered critical gaps: completely unguarded `/admin/*` routes, missing 401 token refresh in `api.js`, `process.env.NODE_ENV` + hardcoded URLs, refresh tokens in `localStorage`, `.env` untracked in `.gitignore`, and a `.exe` installer committed in `public/`. Additionally, Vercel Free forbids commercial use (game top-ups), and the project operates without a custom domain while requiring `HttpOnly` same-site cookies with `eco-api` on Google Cloud Run.

## 2. Decision Drivers
- Fix critical security & auth bugs immediately without halting product progress.
- Commercial-use friendly $0 hosting with strong DDoS/WAF, unlimited bandwidth, and same-site cookie proxy support (`*.pages.dev`).
- Strong contract safety with `eco-api`'s `.NET 10` OpenAPI spec and transparent architecture for a Backend-focused project owner.

## 3. Considered Options
1. **Option A — React 19 + Vite SPA on Cloudflare Pages (`*.pages.dev`) + Incremental TypeScript/Feature-Based Upgrade [CHOSEN]:**
   - *Pros:* Unlimited free bandwidth, commercial use allowed on Free tier, built-in DDoS/WAF/Turnstile, Pages Functions `/api/*` proxy enables `HttpOnly; SameSite=Lax` cookies without a custom domain, incremental JS->TS migration via Strangler slices.
   - *Cons:* Requires configuring `_redirects`, `_headers`, and careful SSE streaming headers (`no-transform`) in the Pages Functions proxy.
2. **Option B — Stay on Vercel Free:**
   - *Cons:* Hobby plan prohibits commercial features (game currency top-ups), 100GB bandwidth cap, no free advanced WAF/Turnstile integration.
3. **Option C — Rewrite to Next.js SSR:**
   - *Cons:* Unnecessary server-runtime cost and complexity for an Admin + Community + Game-linked SPA.

## 4. Decision
We adopt **Option A**:
- Keep React 19 + Vite 6 + Tailwind v4 and migrate hosting from Vercel to **Cloudflare Pages** (`*.pages.dev`) with a `/api/*` Pages Functions proxy to `eco-api` on Cloud Run.
- Immediately fix P0 security/auth/hygiene issues (`AdminRoute`, unified 401 refresh lock, `.gitignore` `.env`, remove `CHAMsetup.exe`).
- Modernize incrementally per feature slice to **TypeScript (`strict`) + Feature-Based Architecture + `openapi-typescript`/`openapi-fetch` + TanStack Query v5 + React Hook Form + Zod + Zustand + `LazyMotion` + `DOMPurify` + Vitest/RTL/MSW**.

## 5. Consequences
- **Positive:** Resolves commercial hosting limits, enables same-site `HttpOnly` cookies at $0, eliminates DTO drift with `eco-api`, and keeps UI smooth and secure.
- **Trade-offs:** Temporary coexistence of `.jsx` and `.tsx` files during feature-by-feature migration.
- **Follow-up Actions:** User reviews and accepts this ADR, then approves Phase 1 security/hygiene specs in `docs/TECH_DEBT.md`.
