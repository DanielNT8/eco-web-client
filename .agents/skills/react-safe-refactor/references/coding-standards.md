# React 19, TypeScript & Security Coding Standards (`eco-web-client`)

## 1. React 19 Rendering & Performance (Vercel Labs Standards)
- **DO:** Use ternary operators (`count > 0 ? <Badge count={count} /> : null`) so falsy `0` or `NaN` never renders literally into the DOM.
- **DO:** Use immutable array helpers (`.toSorted()`, `.toSpliced()`), `useTransition` for non-urgent filter updates, `<LazyMotion features={domAnimation}>`, and animate `transform`/`opacity` only.
- **DO:** Keep `React.lazy` + `Suspense` route splitting (never leak Admin Portal or Chart.js into public chunks) and virtualize large Admin tables (`@tanstack/react-virtual`).
- **DON'T:** Mutate state arrays in-place (`.sort()`), trigger waterfall `useEffect` fetches (use TanStack Query v5), or use `any` in TypeScript.

## 2. Architecture & Feature Boundaries (Like Backend Modules)
- **DO:** Organize by domain under `src/features/<domain>/{api,components,hooks,pages,types}` and keep shared primitives in `src/shared/` + routing/guards in `src/app/`.
- **DON'T:** Import internal files across unrelated features (e.g., `community` importing `donations/components/*` directly).

## 3. Auth, API Client, Security & Localization
- **DO:** Validate `import.meta.env.VITE_*` with Zod at boot; route Web API calls through `/api/*` (Cloudflare Pages Functions proxy) with `credentials: 'include'` (`HttpOnly; Secure; SameSite=Lax`) and a single-flight 401 refresh lock across ALL API requests.
- **DO:** Wrap all `/admin/*` routes in `<AdminRoute>` role guard, sanitize HTML via `DOMPurify`, integrate Cloudflare Turnstile on public Auth/Donation/Inquiry forms, and use Direct Signed Upload straight to Cloudinary.
- **DO:** Map Backend English `errorCode` (`ProblemDetails`) to Vietnamese/English UI messages on the Frontend.
- **DON'T:** Use `process.env.NODE_ENV`, hardcode backend URLs, store refresh tokens in `localStorage`, call `JSON.parse` unguarded, or commit `.env` / `.exe` installers to Git.
