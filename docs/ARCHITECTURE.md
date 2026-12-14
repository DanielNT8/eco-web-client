# Frontend Architecture — `eco-web-client`

> **Decision Authority:** [ADR-0001: Feature-Based TypeScript SPA & Cloudflare Pages Architecture](./adr/0001-frontend-typescript-and-feature-architecture.md) (`Status: Accepted`)  
> **Note for Backend-Focused Owner:** Sections below map React concepts directly to familiar Backend patterns (`Controller`/`Service`/`Repository`) so every Frontend change remains transparent.

## 1. Current State (As-Is Baseline)
- **Stack:** React `19.1`, Vite `6.3`, Tailwind CSS `v4`, React Router `v7`, Axios, `@react-oauth/google`, Chart.js, Framer Motion, Lucide/React Icons.
- **What Already Works Well:**
  - `src/App.jsx` uses `React.lazy` + `Suspense` for page-level code splitting, and wraps all 7 `/admin/*` routes inside `<AdminRoute>` (`src/app/routes/AdminRoute.jsx`) + Vietnamese `403` `<ForbiddenPage>` (`FE-01` **[DONE]**), with Open-Redirect-safe post-login return in `src/features/auth/Login.jsx`.
  - Repo hygiene, lowercase `kebab-case` asset paths, `/favicon.png`, ESLint `no-unused-vars`, and GitHub Actions CI (`Gitleaks` + hygiene + lint + build) + Dependabot are active (`FE-03` **[DONE]**; post-merge `git filter-repo` cleanup of legacy `.env`/`CHAMsetup.exe` commits pending).
- **Remaining Critical Gaps:** `api.js` lacks 401 token-refresh logic; both `api.js` and `authApi.js` use legacy `process.env.NODE_ENV` + hardcoded URLs (temporarily exempted in `eslint.config.js` until `FE-02`); tokens remain exposed in `localStorage` (`FE-02`); still deployed on Vercel prior to Cloudflare Pages migration (`FE-04`).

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
