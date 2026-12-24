# Frontend Architecture — `eco-web-client`

> **Decision Authority:** [ADR-0001: Feature-Based TypeScript SPA & Cloudflare Pages Architecture](./adr/0001-frontend-typescript-and-feature-architecture.md) (`Status: Accepted`)  
> **Note for Backend-Focused Owner:** Sections below map React concepts directly to familiar Backend patterns (`Controller`/`Service`/`Repository`) so every Frontend change remains transparent.

## 1. Current State (As-Is Baseline)
- **Stack:** React `19.1`, Vite `6.3`, Tailwind CSS `v4`, React Router `v7`, Axios, `@react-oauth/google`, Chart.js, Framer Motion, Lucide/React Icons.
- **What Already Works Well:**
  - `src/App.jsx` uses `React.lazy` + `Suspense` for page-level code splitting, and wraps all 7 `/admin/*` routes inside `<AdminRoute>` (`src/app/routes/AdminRoute.jsx`) + Vietnamese `403` `<ForbiddenPage>` (`FE-01` **[DONE]**), with Open-Redirect-safe post-login return in `src/features/auth/Login.jsx`.
  - Repo hygiene, lowercase `kebab-case` asset paths, `/favicon.png`, ESLint `no-unused-vars`, GitHub Actions CI (`Gitleaks` + hygiene + `lint` + `test` + `build`) + Dependabot, and `git filter-repo` history cleanup are complete (`FE-03` **[DONE]**).
  - Zod `VITE_*` env validation (`src/shared/config/env.js`), Auth-Mode Adapter (`tokenStore.js`: `legacy-bearer` / `cookie-proxy`), unified Single-Flight 401 Refresh Lock (`httpClient.js` for `api.js` + `authApi.js`), hardened `AuthContext.jsx` + `authEndpoints.js`, RFC 7807 `apiError.js` (28 canonical `ErrorCodes` synced 1-to-1 with `eco-api` `BE-02`+`BE-03`), and `Vitest` unit tests (`47/47`, 6 files) are active (`FE-02` **[DONE]**).
  - Cloudflare Pages migration artifacts (`public/_redirects`, `public/_headers` with strict CSP/HSTS/immutable asset cache, `functions/api/[[path]].ts` dual-upstream `/api/*` proxy + Edge Turnstile `siteverify` + multi `Set-Cookie` `Domain=` stripping + SSE `no-transform`), `<TurnstileWidget />` across all 6 public forms, `Sponsor.jsx` `Idempotency-Key` helper (`src/shared/lib/idempotency.js`), and optional lazy `@sentry/react` + Cloudflare Web Analytics hooks (`src/shared/lib/observability.js`) are complete in code (`FE-04` **[DONE - Code Ready]**; `vercel.json` retained for rollback until live `*.pages.dev` cutover).
- **Remaining Critical Gaps:** Pending live `*.pages.dev` deployment verification & Vercel retirement (`FE-04` step 5), `Modules.Identity` `HttpOnly` cookie switch (`BE-07`), and `openapi-typescript` migration (`FE-05`).

## 2. Target Architecture (To-Be): Feature-Based SPA on Cloudflare Pages
```text
eco-web-client/
├── public/
│   ├── _redirects                 # SPA fallback (/* /index.html 200) excluding /api/*
│   └── _headers                   # CSP, X-Frame-Options, X-Content-Type-Options, Referrer-Policy
├── functions/api/[[path]].ts      # Cloudflare Pages Functions proxy -> eco-api Cloud Run (same-site HttpOnly cookies + SSE)
└── src/
    ├── app/                       # Equivalent to Program.cs: Router, <AdminRoute> guard, QueryClientProvider, ErrorBoundary
    ├── shared/                    # Equivalent to SharedKernel:
    │   ├── api/                   # openapi-fetch client + generated types from eco-api OpenAPI (/openapi/v1.json)
    │   ├── components/            # Reusable UI primitives (Navbar, Footer, Modal)
    │   ├── hooks/                 # Cross-cutting hooks (useScreenType)
    │   └── lib/                   # Zod env validator, DOMPurify sanitizer, English errorCode -> VN/EN UI translator
    └── features/                  # Vertical Domain Modules (strictly isolated):
        ├── auth/                  # api/, components/, hooks/, pages/, types/ (+ Cloudflare Turnstile)
        ├── community/             # Posts, comments, hashtags, Direct Signed Cloudinary Upload
        ├── events/                # Community events & registration
        ├── donations/             # Forest campaigns, PayOS donation flow, CSR
        ├── forests/               # Public forest/project showcase
        ├── game-profile/          # Unity Cham player profile & ECO_COIN top-up view
        ├── ai-assistant/          # ECO/CSR RAG streaming SSE chat widget (AbortController)
        └── admin/                 # Lazy-loaded Admin Portal + Analytics Copilot (protected by <AdminRoute>)
```

## 3. Core Engineering & Security Standards
1. **Same-Site `HttpOnly` Cookies Without Custom Domain:** Browser calls `/api/*` on `*.pages.dev`; Cloudflare Pages Functions proxies to `eco-api` on Google Cloud Run (`asia-southeast1`), enabling `HttpOnly; Secure; SameSite=Lax` refresh cookies cleanly. *(PayOS webhook and Unity Game client call Cloud Run directly.)*
2. **Contract-First Type Safety:** `openapi-typescript` + `openapi-fetch` auto-generates types from `eco-api`'s `.NET 10` OpenAPI 3.1.1 endpoint **`/openapi/v1.json`** (replacing legacy `/swagger/v1/swagger.json`, delivered in `BE-01`; Scalar UI at `/scalar/v1`); `eco-api` returns English `errorCode`s and `eco-web-client` translates them for UI display.
3. **Server State, Forms & Performance:** **TanStack Query v5** (caching + deduplication), **React Hook Form + Zod** (zero keystroke lag), lightweight **Zustand** for client UI state, `<LazyMotion features={domAnimation}>`, `@tanstack/react-virtual` for large admin tables, and **Direct Signed Upload** straight to Cloudinary.
4. **Defense & Observability:** `<AdminRoute>` guard, `DOMPurify`, Cloudflare Turnstile on public forms, Cloudflare Web Analytics, and **Sentry Free**.
