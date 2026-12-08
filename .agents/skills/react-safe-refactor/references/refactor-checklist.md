# Frontend Safe Refactor & Cloudflare Pages Checklist (`eco-web-client`)

## 1. Pre-Flight Gates
- [ ] Approved Spec in `docs/specs/<slug>.md` with explicit `Allowed Files`.
- [ ] Baseline `npm run lint && npm run build` passes before edits.

## 2. Feature Slice Migration & Security Hygiene
- [ ] `.env` / `.env.*` ignored in `.gitignore`; `.env.example` committed; `CHAMsetup.exe`, `Pally_Complete/`, and unused `*Forest.jsx` files removed from Git.
- [ ] `src/App.jsx` protects `/admin/*` with `<AdminRoute>` while preserving `React.lazy` + `Suspense`.
- [ ] `src/utils/{api,authApi,communityApi,eventApi}.js` consolidated into `src/shared/api/` (`openapi-fetch` + `openapi-typescript`) with unified single-flight 401 refresh handling.
- [ ] Forms migrated to React Hook Form + Zod; server state migrated to TanStack Query v5.

## 3. Cloudflare Pages (`*.pages.dev`) Deployment Checks
- [ ] `public/_redirects` handles SPA fallback (`/* /index.html 200`) excluding `/api/*`.
- [ ] `public/_headers` enforces CSP, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`.
- [ ] `functions/api/[[path]].ts` proxies `/api/*` to `eco-api` Cloud Run URL, forwards `Cookie` / `Set-Cookie`, and pipes SSE responses with `Cache-Control: no-cache, no-transform`.
- [ ] Sentry Free & Cloudflare Web Analytics active.
