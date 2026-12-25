# React 19, TypeScript & Security Coding Standards (`eco-web-client`)

## 1. Naming & File Structure (Feature-Based)
| Concept | DO (Standard) | DON'T (Anti-Pattern) |
| :--- | :--- | :--- |
| **Pages** | Always suffix `*Page.tsx` inside `src/features/<domain>/pages/` (`HomePage.tsx`, `CommunityPage.tsx`, `LogsPage.tsx`) | Mixing `HomePage.jsx` with `Community.jsx`, `Logs.jsx`, `CSRManagement.jsx` |
| **API & Validation** | Shared HTTP client in `src/shared/api/`; domain APIs & Zod schemas in `src/features/<domain>/{api,schemas}/` | Flat `src/utils/{api,authApi,communityApi,eventApi,validation}.js` |
| **Assets & Folders** | 100% lowercase English `kebab-case` (or `snake_case`), zero spaces/typos (Linux & Cloudflare Pages case-safe) | `sponser_a_tree.png`, `our_green_misson.png`, `BackGround.png`, `18cec... 2.png`, `C.H.A.M/`, `Sponsor/` |
| **Feature Imports** | Import only via a feature's public `index.ts` or `src/shared/*` | Cross-feature deep imports (`community` importing `donations/components/*`) |

## 2. React 19 Rendering & Performance (Vercel Labs Standards)
- **DO:** Use ternary operators (`count > 0 ? <Badge count={count} /> : null`) so falsy `0`/`NaN` never renders literally.
- **DO:** Use immutable array helpers (`.toSorted()`, `.toSpliced()`), `useTransition` for non-urgent filter updates, `<LazyMotion features={domAnimation}>`, `React.lazy` + `Suspense` route splitting, and `@tanstack/react-virtual` for large Admin tables.
- **DON'T:** Mutate state arrays in-place (`.sort()`), trigger `useEffect` fetch waterfalls (use TanStack Query v5), or use `any` in TypeScript.

## 3. Auth, Security & Localization
- **DO:** Validate `import.meta.env.VITE_*` with Zod at boot (`!trimmed.startsWith('//')` for relative paths); route Web API calls through `/api/*` (Cloudflare Pages Functions proxy) with `credentials: 'include'` (`HttpOnly; Secure; SameSite=Lax`) and a single-flight 401 refresh lock across ALL API calls.
- **DO:** Normalize Edge proxy paths (collapse repeated `//`, strip trailing `/`, and lowercase) before matching protected/auth routes against case-insensitive ASP.NET Core endpoints, and reset client `Idempotency-Key` on `409` / `PAYMENT_IDEMPOTENCY_KEY_INVALID` responses.
- **DO:** Guard `/admin/*` with `<AdminRoute>`, wrap `window.localStorage` getter access in `try/catch`, guard auth-failure redirects when `window.location.pathname === '/login'`, sanitize HTML via `DOMPurify`, add Cloudflare Turnstile on Auth/Donation/Inquiry forms, and use Direct Signed Upload straight to Cloudinary.
- **DO:** Map Backend English `errorCode` (`ProblemDetails`) to Vietnamese/English UI copy on the Frontend.
- **DON'T:** Use `process.env.NODE_ENV`, hardcode backend URLs, store refresh tokens in `localStorage`, allow unchecked `startsWith('/')` URL validation (admits `//host`), trigger blind `/login` reloads during 401 recovery, call `JSON.parse` unguarded, or commit `.env` / `.exe` installers to Git.
