# Spec: Cloudflare Pages Migration (`_redirects`, `_headers`, Edge Proxy), Turnstile, `Idempotency-Key` & Contract Sync

- **Slug:** `fe-04-cloudflare-pages-proxy-and-turnstile`
- **Status:** `APPROVED` <!-- Change to APPROVED only after explicit user approval -->
- **Owner / Author:** `architect`
- **Target Repo:** `eco-web-client` (`React 19 + Vite 6 + Tailwind v4 + Cloudflare Pages`)
- **Related ADR / Debt ID:** `ADR-0001` / `FE-04`
- **Escalated Model Tier:** `inherit` *(Required: (a) security/proxy/Turnstile/cookies, (b) cross-repo API contract sync with `eco-api` `BE-03`, (e) > 5 files)*
- **Git Workflow:** Branch `feat/fe-04-cloudflare-pages-proxy-and-turnstile` (branched from local `main` carrying `11a2a20` `docs(skills)`) -> open PR -> wait for green GitHub Actions CI -> merge into `main` (never push directly to `main`).

---

## 1. Objective & Non-Goals
- **Objective:** Prepare `eco-web-client` to migrate hosting from Vercel to **Cloudflare Pages** (`*.pages.dev`) with SPA fallback (`public/_redirects`), hardened security headers & CSP (`public/_headers`), an Edge Reverse Proxy + Turnstile `siteverify` guard (`functions/api/[[path]].ts` supporting dual upstreams `API_UPSTREAM_URL` + optional `AUTH_UPSTREAM_URL` until `BE-07`), a zero-dependency `<TurnstileWidget />` wired across all 6 public forms, `Idempotency-Key` support in `Sponsor.jsx` + 28-code RFC 7807 `apiError.js` sync with `BE-03`, and optional env-gated Sentry & Cloudflare Web Analytics hooks.
- **Out of Scope (Non-Goals):**
  - Do **NOT** delete `vercel.json` yet — keep it as a zero-risk rollback until the owner verifies `*.pages.dev` live and deletes the Vercel project.
  - Do **NOT** flip `VITE_AUTH_TRANSPORT` default away from `legacy-bearer` yet (switches to `cookie-proxy` in `BE-07` once `Modules.Identity` issues `HttpOnly; Secure; SameSite=Lax` refresh cookies).
  - Do **NOT** add `tsconfig.json` / `openapi-typescript` (`FE-05`) or move `src/utils/*` (`FE-06`).
  - Do **NOT** read, print, or edit the real local `.env` file or Vercel/Cloudflare dashboard secrets.

---

## 2. Design, Contract & Security Plan *(with ASP.NET Core Analogies)*

### 2.1 `public/_redirects` *(≈ `app.MapFallbackToFile("index.html")` in ASP.NET Core)*
- File contains a single rule:
  ```text
  /* /index.html 200
  ```
- **Why `/api/*` is safe:** Cloudflare Pages routes requests matching `functions/api/[[path]].ts` **before** evaluating static `_redirects`, so `/api/*` always invokes the Edge Function proxy, static files (JS/CSS/images) serve directly, and deep SPA URLs (e.g., `/admin/dashboard`) return `index.html` with `200 OK` on refresh.

### 2.2 `public/_headers` *(≈ Security Headers Middleware)*
- Global headers under `/*`:
  - `X-Frame-Options: DENY`
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy: camera=(), microphone=(), geolocation=()`
  - `Strict-Transport-Security: max-age=31536000; includeSubDomains`
  - `Content-Security-Policy`:
    - `default-src 'self'`
    - `script-src 'self' https://accounts.google.com https://challenges.cloudflare.com https://static.cloudflareinsights.com` *(NO `'unsafe-inline'`)*
    - `style-src 'self' 'unsafe-inline' https://fonts.googleapis.com https://accounts.google.com` *(inline styles required by React/Tailwind/Google OAuth button)*
    - `font-src 'self' https://fonts.gstatic.com data:`
    - `img-src 'self' data: blob: https://res.cloudinary.com https://images.unsplash.com https://*.googleusercontent.com`
    - `media-src 'self' blob: https://res.cloudinary.com`
    - `connect-src 'self' https://accounts.google.com https://www.googleapis.com https://oauth2.googleapis.com https://challenges.cloudflare.com https://cloudflareinsights.com https://*.ingest.sentry.io https://*.ingest.us.sentry.io https://*.ingest.de.sentry.io`
    - `frame-src https://accounts.google.com https://challenges.cloudflare.com`
    - `frame-ancestors 'none'`
    - `object-src 'none'`
    - `base-uri 'self'`
    - `form-action 'self'`
- Immutable cache header under `/assets/*`:
  - `Cache-Control: public, max-age=31536000, immutable`

### 2.3 `functions/api/[[path]].ts` *(≈ YARP Reverse Proxy + Anti-Bot Filter)*
- **Runtime Bindings** *(configured in Cloudflare Pages Dashboard — NEVER committed):*
  - `API_UPSTREAM_URL` *(required)* — `eco-api` origin (Render now, Google Cloud Run after `BE-08`).
  - `AUTH_UPSTREAM_URL` *(optional)* — frozen `EcoIdentity` origin (Render now); remove after `BE-07` so `/api/auth/*` automatically falls through to `API_UPSTREAM_URL`.
  - `TURNSTILE_SECRET_KEY` *(Cloudflare Secret binding)* — server-side secret for `siteverify`.
  - `TURNSTILE_ENFORCE` *(optional, defaults to `'true'`)* — **fail-closed:** if `'true'` and `TURNSTILE_SECRET_KEY` is missing, return `500 Internal Server Error` RFC 7807 `application/problem+json`.
- **Dual-Upstream Routing & SSRF Guard:**
  - Reject path segments containing `..` or encoded traversal (`%2e%2e`) with `400 Bad Request` RFC 7807.
  - Route `/api/auth`, `/api/auth/*`, and `/api/v1/auth/*` -> `AUTH_UPSTREAM_URL || API_UPSTREAM_URL`; all other `/api/*` -> `API_UPSTREAM_URL`.
  - Construct target URL cleanly from `new URL(baseUpstream)` + original `url.pathname` + `url.search` and verify `targetUrl.origin === expectedOrigin` before calling `fetch`.
- **Edge Turnstile `siteverify` (Protects Frozen `EcoIdentity` Too):**
  - Enforced on `POST` to normalized paths (trailing slash stripped):
    - `/api/auth/login`, `/api/v1/auth/login`
    - `/api/auth/register`, `/api/v1/auth/register`
    - `/api/auth/forgot-password`, `/api/v1/auth/forgot-password`
    - `/api/donations`, `/api/v1/donations` *(explicitly **NOT** `/api/donations/webhook`)*
    - `/api/contacts`, `/api/v1/contacts`
    - `/api/feedbacks`, `/api/v1/feedbacks`
  - Reads `X-Turnstile-Token` header; if missing/blank or `https://challenges.cloudflare.com/turnstile/v0/siteverify` (`secret`, `response`, `remoteip: CF-Connecting-IP`) returns `success !== true` -> return `403 Forbidden` `application/problem+json`:
    ```json
    {
      "type": "https://tools.ietf.org/html/rfc9110#section-15.5.4",
      "title": "Forbidden",
      "status": 403,
      "detail": "Human verification failed. Please complete the challenge and try again.",
      "errorCode": "TURNSTILE_VERIFICATION_FAILED"
    }
    ```
  - **Always strip `X-Turnstile-Token`** before forwarding upstream so neither `eco-api` nor frozen `EcoIdentity` receives unexpected headers.
- **Header, Cookie & SSE Streaming Forwarding:**
  - Strip hop-by-hop headers (`connection`, `keep-alive`, `proxy-authenticate`, `proxy-authorization`, `te`, `trailers`, `transfer-encoding`, `upgrade`, `host`).
  - Set `X-Forwarded-For` (preserving/appending `CF-Connecting-IP`), `X-Forwarded-Proto: https`, and `X-Forwarded-Host: url.host`.
  - Forward incoming `Cookie` header unchanged.
  - Call `fetch(targetUrl.toString(), { method, headers, body, redirect: 'manual' })`.
  - Preserve **every** upstream `Set-Cookie` header via `headers.getSetCookie()` (falling back safely in non-standard runtimes), stripping any `Domain=...` attribute so `HttpOnly; Secure; SameSite=Lax` cookies bind cleanly to `*.pages.dev` (ready for `BE-07`).
  - If upstream `Content-Type` includes `text/event-stream`, stream `upstreamResponse.body` directly without buffering and set `Cache-Control: no-cache, no-transform` + `X-Accel-Buffering: no`.
  - If upstream `fetch` throws -> return `502 Bad Gateway` `application/problem+json` (`errorCode: "INTERNAL_SERVER_ERROR"`, zero internal upstream URL or stack trace leak).

### 2.4 Zod Environment Config (`src/shared/config/env.js`) & `.env.example`
- Add to `parseEnv`:
  - `VITE_TURNSTILE_SITE_KEY`: optional/empty string allowed when `DEV === true && PROD !== true` (logs one dev warning); **required non-empty string in `PROD`**.
  - `VITE_SENTRY_DSN`: optional; if provided, must be a valid `https://` URL.
  - `VITE_CF_WEB_ANALYTICS_TOKEN`: optional string (leave empty when Cloudflare Dashboard auto-injects Web Analytics to avoid duplicate beacons).
- Update `.env.example` with sanitized placeholders and comments explaining each variable (including `VITE_API_BASE_URL=/` and `VITE_AUTH_API_BASE_URL=/` for Cloudflare Pages proxy mode).

### 2.5 `<TurnstileWidget />` & 6 Public Forms
- Create zero-dependency `src/shared/components/TurnstileWidget.jsx`:
  - Lazily loads `https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit` once across the app (shared singleton loader promise).
  - Explicitly mounts/unmounts via `window.turnstile.render(...)` and `window.turnstile.remove(widgetId)`.
  - Accepts `{ onVerify, onExpire, onError, resetSignal, theme = 'light', className = '' }`.
  - Resets widget (clearing single-use token) whenever `resetSignal` increments after submit/error.
  - Cleanly renders nothing (no-op) when `!env.VITE_TURNSTILE_SITE_KEY` in `DEV`.
- Wire `<TurnstileWidget />` into all **6 public forms** and send `{ headers: { 'X-Turnstile-Token': turnstileToken } }` only when a token is present (preserving smooth local `DEV` when site key is unset):
  1. `src/features/auth/Login.jsx` -> `AuthContext.login(email, password, turnstileToken)`
  2. `src/features/auth/Register.jsx` -> `AuthContext.register(username, email, password, confirmPassword, turnstileToken)`
  3. `src/features/auth/ForgotPassword.jsx` -> `AuthContext.forgotPassword(email, turnstileToken)`
  4. `src/pages/Sponsor.jsx` -> `POST /api/donations` sends **both** `X-Turnstile-Token` **and** `Idempotency-Key` via `src/shared/lib/idempotency.js` (reuses the same UUID on retry/double-click for identical `(amount, description)`, regenerates a new UUID whenever `(amount, description)` changes).
  5. `src/components/ContactUsPopup.jsx` -> `POST /api/contacts` *(change modal box from fixed `h-[550px] overflow-hidden` to `min-h-[550px] max-h-[90vh] overflow-y-auto` so the Turnstile widget and Submit button never clip on smaller screens)*.
  6. `src/pages/HomePage.jsx` -> `POST /api/feedbacks` inline feedback form.

### 2.6 Optional Observability (`src/shared/lib/observability.js` & `src/main.jsx`)
- Add `@sentry/react` to `package.json` (`dependencies`), initialized in `initObservability()` via **dynamic `import('@sentry/react')`** ONLY when `env.VITE_SENTRY_DSN` is set (`sendDefaultPii: false`, zero initial JS bundle bloat when unset).
- Optional Cloudflare Web Analytics beacon loader (`https://static.cloudflareinsights.com/beacon.min.js`, `data-cf-beacon`) ONLY when `env.VITE_CF_WEB_ANALYTICS_TOKEN` is set (idempotent duplicate-script guard).

### 2.7 API Contract Sync (`src/shared/lib/apiError.js`)
- Add 6 new canonical `ErrorCodes` (total grows from **22 -> 28**, matching `eco-api/EcoBO/Common/ErrorCodes.cs` 1-to-1):
  - `PAYMENT_IDEMPOTENCY_KEY_REQUIRED` -> Vietnamese message prompting user to retry creating the payment link.
  - `PAYMENT_IDEMPOTENCY_KEY_INVALID` -> Vietnamese message for invalid idempotency header.
  - `PAYMENT_IDEMPOTENCY_CONFLICT` -> Vietnamese message explaining payment details changed during retry.
  - `PAYMENT_WEBHOOK_INVALID_SIGNATURE` -> Vietnamese message for invalid payment webhook signature.
  - `PAYMENT_WEBHOOK_AMOUNT_MISMATCH` -> Vietnamese message for payment amount mismatch.
  - `TURNSTILE_VERIFICATION_FAILED` -> Vietnamese message asking user to re-verify they are human and try again.

### 2.8 Cloudflare Pages Dashboard Setup & Post-Cutover Vercel Retirement Runbook *(Owner Manual Steps)*
1. Create Cloudflare Pages project connected to `DanielNT8/eco-web-client` (`main` branch):
   - Build command: `npm run build`
   - Build output directory: `dist`
   - Environment variable `NODE_VERSION`: `22`
2. Set Cloudflare Pages **Build / Frontend** env vars (`Production` & `Preview`):
   - `VITE_API_BASE_URL=/`
   - `VITE_AUTH_API_BASE_URL=/`
   - `VITE_AUTH_TRANSPORT=legacy-bearer` *(flip to `cookie-proxy` in `BE-07`)*
   - `VITE_GOOGLE_CLIENT_ID=<real client id>`
   - `VITE_TURNSTILE_SITE_KEY=<real site key>`
   - `VITE_SENTRY_DSN=<optional>`
   - `VITE_CF_WEB_ANALYTICS_TOKEN=<optional — omit if auto-injected by Cloudflare>`
3. Set Cloudflare Pages **Functions Runtime** env vars / encrypted secrets:
   - `API_UPSTREAM_URL=<eco-api Render origin, later Cloud Run>`
   - `AUTH_UPSTREAM_URL=<EcoIdentity Render origin — remove after BE-07>`
   - `TURNSTILE_SECRET_KEY=<encrypted secret>`
   - `TURNSTILE_ENFORCE=true`
4. Verify live on `*.pages.dev`: F5 on `/admin/dashboard`, security headers via DevTools Network tab, Turnstile on all 6 forms, PayOS donation link creation (`Idempotency-Key` + `X-Turnstile-Token`), and Google OAuth redirect origins.
5. **After** confirming `*.pages.dev` works cleanly -> delete Vercel project and remove `vercel.json` in a tiny follow-up PR.

---

## 3. Allowed Files (Strict Scope for `implementer` & `qa-guardian`)

### Production Code (`implementer`)
- `package.json`
- `package-lock.json`
- `.env.example`
- `public/_redirects` *(new)*
- `public/_headers` *(new)*
- `functions/api/[[path]].ts` *(new)*
- `src/main.jsx`
- `src/shared/config/env.js`
- `src/shared/lib/apiError.js`
- `src/shared/lib/idempotency.js` *(new)*
- `src/shared/lib/observability.js` *(new)*
- `src/shared/components/TurnstileWidget.jsx` *(new)*
- `src/contexts/AuthContext.jsx`
- `src/features/auth/Login.jsx`
- `src/features/auth/Register.jsx`
- `src/features/auth/ForgotPassword.jsx`
- `src/pages/Sponsor.jsx`
- `src/components/ContactUsPopup.jsx`
- `src/pages/HomePage.jsx`

### Tests (`qa-guardian`)
- `functions/api/__tests__/proxy.test.js` *(new)*
- `src/shared/config/__tests__/env.test.js`
- `src/shared/lib/__tests__/apiError.test.js`
- `src/shared/lib/__tests__/idempotency.test.js` *(new)*

---

## 4. Acceptance Criteria
- [ ] `public/_redirects` and `public/_headers` exist and are copied into `dist/` by `npm run build`.
- [ ] `vercel.json` remains untouched (rollback safety until owner completes cutover).
- [ ] `functions/api/[[path]].ts` routes `/api/auth/*` and `/api/v1/auth/*` to `AUTH_UPSTREAM_URL || API_UPSTREAM_URL`, rejects path traversal (`..` / `%2e%2e`) and origin mismatch, verifies Turnstile `siteverify` on the 6 public POST routes (excluding `/api/donations/webhook`), strips `X-Turnstile-Token`, fails closed when `TURNSTILE_ENFORCE !== 'false'` and secret is missing, preserves multiple `Set-Cookie` headers without `Domain=...`, pipes SSE with `Cache-Control: no-cache, no-transform`, and returns `502` RFC 7807 without leaking upstream URLs on fetch errors.
- [ ] All 6 public forms (`Login`, `Register`, `ForgotPassword`, `Sponsor`, `ContactUsPopup`, `HomePage` feedback) render `<TurnstileWidget />`, forward `X-Turnstile-Token` when present, and reset the widget after submit/error.
- [ ] `Sponsor.jsx` sends `Idempotency-Key` via `src/shared/lib/idempotency.js`, reusing the key for retries of the same `(amount, description)` and rotating on payload change.
- [ ] `src/shared/config/env.js` allows empty `VITE_TURNSTILE_SITE_KEY` in `DEV` and fails fast in `PROD` when missing; validates optional `VITE_SENTRY_DSN` (`https://`) and `VITE_CF_WEB_ANALYTICS_TOKEN`.
- [ ] `src/shared/lib/apiError.js` contains all 28 canonical `ErrorCodes` matching `eco-api/EcoBO/Common/ErrorCodes.cs` 1-to-1.
- [ ] `.env` remains ignored and untracked; `.env.example` contains placeholders only.
- [ ] `npm ci`, `npm run lint` (`0` errors), `npm test`, and `npm run build` all pass cleanly.

---

## 5. Verification Commands
```powershell
npm ci
npm run lint
npm test
npm run build
Test-Path 'dist\_redirects', 'dist\_headers', 'vercel.json'
git ls-files -- '.env'
git status -sb
```

---

## 6. Execution Handoff Checklist
- [x] User reviewed and flipped `Status` to `APPROVED`
- [ ] Execute `implementer` + `qa-guardian` with `Model: "inherit"` on branch `feat/fe-04-cloudflare-pages-proxy-and-turnstile`
- [ ] Run `pr-reviewer` (`Model: "inherit"`) before committing
- [ ] Sync living docs (`docs/TECH_DEBT.md`, `docs/ARCHITECTURE.md`) via `pr-changelog-sync`, push feature branch, open PR, wait for green GitHub Actions CI, and merge into `main`
