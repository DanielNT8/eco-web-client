# Spec: Zod Env Validation, Auth-Mode Adapter, Single-Flight 401 Refresh Lock & RFC 7807 Error Contract (`FE-02`)

- **Slug:** `fe-02-env-singleflight-auth-and-error-sync`
- **Status:** `APPROVED` <!-- Approved by user on 2026-12-15 -->
- **Owner / Author:** `architect`
- **Target Repo:** `eco-web-client` (`React 19 + Vite 6 + Vitest + Zod`)
- **Related ADR / Debt ID:** `ADR-0001` / `FE-02`
- **Escalated Model Tier:** `inherit` *(or `pro` — REQUIRED per `AGENTS.md`: triggers criteria **(a)** auth/token storage & 401 interceptor security, **(b)** cross-repo `ProblemDetails` `errorCode` contract sync via `api-contract-sync`, **(c)** concurrent single-flight refresh lock, and **(e)** > ~5 files across `src/shared/`, `src/utils/`, `src/contexts/`, forms, `package.json`, ESLint, CI, and Vitest)*

---

## 1. Objective & Non-Goals

- **Objective (with Backend-Friendly Mapping):**
  1. **Fail-Fast Env Validation (`src/shared/config/env.js`):** Replace legacy `process.env.NODE_ENV` and hardcoded `localhost`/Render URLs inside `api.js` and `authApi.js` with a **Zod**-validated `import.meta.env.VITE_*` config object *(analogous to `.NET Options` + `ValidateDataAnnotations().ValidateOnStart()` in `BE-02`)*, allowing us to delete the temporary `process: "readonly"` exemption in `eslint.config.js`.
  2. **Unified Single-Flight 401 Refresh Lock + Auth-Mode Adapter (`src/shared/api/`):** Merge duplicated request/response interceptor logic into one shared HTTP client factory (`httpClient.js`) so concurrent `401` failures across **both** `api` (`eco-api`) and `authApi` (`EcoIdentity`) share a single in-flight refresh promise *(analogous to a process-wide `SemaphoreSlim` / `Lazy<Task>` deduplicating parallel token refresh calls)*. Isolate token reads/writes behind `tokenStore.js` (`'legacy-bearer'` mode keeps F5 compatibility with frozen `EcoIdentity`; `'cookie-proxy'` mode switches cleanly to `withCredentials: true`, RAM-only access token, and zero token keys in `localStorage` once `FE-04` + `BE-07` ship).
  3. **`AuthContext.jsx` Hardening & `resendVerificationCode` Fix:** Wrap `localStorage.getItem('user')` `JSON.parse` in `try/catch` (auto-purging corrupt storage), eliminate `refreshToken` duplication in React state where managed by `tokenStore`, and replace the broken `resendVerificationCode` -> `/api/auth/forgot-password` call with `authEndpoints.js`.
  4. **Cross-Repo Error Contract Sync (`src/shared/lib/apiError.js` + `api-contract-sync`):** Parse pure **RFC 7807 `ProblemDetails`** (`errorCode` -> Vietnamese dictionary -> `errors` -> `detail`) seamlessly alongside legacy `EcoIdentity` `{ message }` payloads across all forms (`AuthContext`, `ContactUsPopup`, `HomePage`, `Sponsor`, `Community`).
  5. **Automated Unit Tests (`Vitest`):** Install `vitest` + `zod` and verify single-flight 401 deduplication (3 parallel 401s = 1 refresh call), `cookie-proxy` vs `legacy-bearer`, Zod env failure, corrupt JSON recovery, and `getApiErrorMessage()`.

- **Out of Scope (Non-Goals — `implementer` & `qa-guardian` MUST NOT touch):**
  - Do **NOT** create Cloudflare Pages `public/_redirects`, `public/_headers`, `functions/api/[[path]].ts`, Turnstile widgets, or remove `vercel.json` (`FE-04`).
  - Do **NOT** create `tsconfig.json`, migrate files to `.ts`/`.tsx`, or run `openapi-typescript` / `openapi-fetch` (`FE-05`).
  - Do **NOT** move pages or delete `src/utils/{api,authApi,communityApi,eventApi,validation}.js` (`FE-06` — keep `src/utils/api.js` and `src/utils/authApi.js` as thin backwards-compatible re-exports pointing to `src/shared/api/httpClient.js` so `communityApi.js`, `eventApi.js`, and all Admin/Public pages keep working with zero path churn).
  - Do **NOT** add React Testing Library (`@testing-library/react`), `msw`, or Playwright (`FE-07` — `FE-02` only adds lightweight Node-environment `Vitest` unit tests).

---

## 2. Pre-Flight: Strict Secret-Handling Rule & Local `.env` Template

> [!CAUTION]
> **Strict Secret-Handling Rule for All Agents (`Orchestrator`, `implementer`, `qa-guardian`, `pr-reviewer`):**
> - **NEVER** read, inspect, or edit the real `eco-web-client/.env` file.
> - Agents ONLY update `.env.example` with sanitized placeholder values so the project owner can manually copy keys into local `.env` and Vercel/Cloudflare Pages env settings.

### `.env.example` Template *(Owner copies manually into local `.env` after agent stops)*

```dotenv
# Backend Business API Base URL (local eco-api; use / in cookie-proxy mode since routes already start with /api/)
VITE_API_BASE_URL=https://localhost:7220

# Auth API Base URL (legacy EcoIdentity; use / in cookie-proxy mode when Modules.Identity BE-07 lands)
VITE_AUTH_API_BASE_URL=https://localhost:7218

# Auth transport strategy: 'legacy-bearer' (pre-FE-04/BE-07) | 'cookie-proxy' (Cloudflare /api/* HttpOnly cookie)
VITE_AUTH_TRANSPORT=legacy-bearer

# Optional explicit resend-verification route for legacy EcoIdentity before BE-07
# VITE_AUTH_RESEND_PATH=/api/auth/resend-verification

# Google OAuth 2.0 Web Client ID
VITE_GOOGLE_CLIENT_ID=your-google-client-id.apps.googleusercontent.com
```

---

## 3. Design, Contract & Security Plan

### 3.1 Zod Environment Validator (`src/shared/config/env.js`) (`D1`)
- **Backend Analogy:** Equivalent to `[Required]` + `ValidateOnStart()` in `eco-api`. Throws an explicit developer-readable configuration `Error` at startup if invalid.
- **Schema (`parseEnv(rawEnv)` exported for unit testing + singleton `env = parseEnv(import.meta.env)`):**
  - `VITE_AUTH_TRANSPORT`: `z.enum(['legacy-bearer', 'cookie-proxy']).default('legacy-bearer')`
  - `VITE_API_BASE_URL`: accepts absolute `http(s)://...` URLs OR relative same-origin paths starting with `/` (use `'/'` in `cookie-proxy` mode because all request paths already begin with `/api/...`); in `DEV` (`rawEnv.DEV === true`), defaults cleanly to `'https://localhost:7220'` if omitted so local Vite doesn't unexpectedly break, **while in production build (`PROD === true`) missing `VITE_API_BASE_URL` fails validation immediately** (no silent fallback to old Render URLs!).
  - `VITE_AUTH_API_BASE_URL`: same rule (absolute URL or `/...` path; in `DEV`, defaults to `'https://localhost:7218'`; required in `PROD`).
  - `VITE_AUTH_RESEND_PATH`: optional string starting with `/`.
  - `VITE_GOOGLE_CLIENT_ID`: trimmed non-empty string (`DEV` may optionally warn if placeholder, or keep non-empty string aligned with `.env.example`).
- Normalize `'/'` (and strip trailing slashes on URLs) -> `''` when building Axios `baseURL`, so `/api/...` request paths never become `//api/...` or `/api/api/...`.
- Update `src/main.jsx` to import `env` from `./shared/config/env` and pass `env.VITE_GOOGLE_CLIENT_ID` into `<GoogleOAuthProvider>` instead of reading `import.meta.env.VITE_GOOGLE_CLIENT_ID` directly.

### 3.2 Auth-Mode Token Store & Endpoints (`src/shared/api/tokenStore.js`, `authEndpoints.js`) (`D1`, `D2`)
- **Backend Analogy:** `ITokenStorageProvider` + `IAuthEndpointResolver` Strategy classes so changing auth transport in `FE-04`/`BE-07` requires changing **1 env variable**, not editing Axios interceptors or React components.
- **`createTokenStore({ mode, storage })` (`tokenStore.js`):**
  - Holds `let memoryAccessToken = null;` inside closure.
  - **`mode === 'legacy-bearer'` (current default for frozen `EcoIdentity`):**
    - `setTokens({ accessToken, refreshToken })`: updates `memoryAccessToken` AND writes `'accessToken'` / `'refreshToken'` to `storage` (`localStorage` in browser) so existing F5 sessions on `EcoIdentity` remain unbroken until `BE-07`.
    - `getAccessToken()`: returns `memoryAccessToken ?? storage.getItem('accessToken')`.
    - `getRefreshToken()`: returns `storage.getItem('refreshToken')`.
  - **`mode === 'cookie-proxy'` (ready for `FE-04` Cloudflare Pages proxy + `BE-07` `Modules.Identity`):**
    - `setTokens({ accessToken })`: keeps `accessToken` strictly in **`memoryAccessToken` (RAM only)**; **actively `removeItem('accessToken')` and `removeItem('refreshToken')`** from `storage` so zero sensitive tokens exist in `localStorage`.
    - `getAccessToken()`: returns `memoryAccessToken`.
    - `getRefreshToken()`: returns `null` (browser sends same-site `HttpOnly; Secure; SameSite=Lax` refresh cookie automatically).
  - **Safe `getStoredUser()` / `setStoredUser(user)` / `clearSession()`:**
    - `getStoredUser()` wraps `JSON.parse(storage.getItem('user'))` in `try/catch`; validates it is a non-null plain object; on parse error or malformed shape, logs warning, calls `storage.removeItem('user')`, and returns `null` (fixes unguarded `JSON.parse` crash bug).
    - `clearSession()` clears `memoryAccessToken` and removes `'user'`, `'accessToken'`, `'refreshToken'`.
- **`getAuthEndpoints(mode, env)` (`authEndpoints.js`):**
  - `'legacy-bearer'`:
    - `login`: `'/api/auth/login'`, `register`: `'/api/auth/register'`, `logout`: `'/api/auth/logout'`, `refreshToken`: `'/api/auth/refresh-token'`, `forgotPassword`: `'/api/auth/forgot-password'`, `resetPassword`: `'/api/auth/reset-password'`, `verifyEmail`: `'/api/auth/verify-email'`, `googleLogin`: `'/api/auth/google-login'`
    - `resendVerification`: **`env.VITE_AUTH_RESEND_PATH || '/api/auth/resend-verification'`** *(stops misrouting OTP resend to `/api/auth/forgot-password`)*.
  - `'cookie-proxy'` (targets `BE-07` `Modules.Identity`):
    - Maps `/api/v1/auth/*` (`refreshToken`: `'/api/v1/auth/refresh-token'`, `resendVerification`: `'/api/v1/auth/resend-verification'`, etc.).

### 3.3 Unified HTTP Client & Single-Flight 401 Refresh Lock (`src/shared/api/httpClient.js` + `src/utils/{api,authApi}.js`) (`D1`)
- **Backend Analogy:** Like an `HttpMessageHandler` / `DelegatingHandler` pipeline wrapping all outgoing `HttpClient` requests with an async-safe lock (`SemaphoreSlim(1, 1)`).
- **Single-Flight Mechanism (`createHttpClients` factory exported for clean Vitest testing, plus singleton `apiClient` & `authClient`):**
  1. Both `apiClient` (business `eco-api`) and `authClient` (`EcoIdentity` / `Modules.Identity`) attach a shared request interceptor setting `Authorization: Bearer ${tokenStore.getAccessToken()}` (when token exists) and set `withCredentials: mode === 'cookie-proxy'`.
  2. Maintain a single module/factory-scoped **`let refreshPromise = null;`**.
  3. Maintain a single **`runSingleFlightRefresh()`**:
     - If `refreshPromise` is already non-null, await and return the **exact same Promise** (zero duplicate `/refresh-token` HTTP requests!).
     - Otherwise, assign `refreshPromise = performRefresh().finally(() => { refreshPromise = null; });`.
     - Inside `performRefresh()`:
       - Skip refresh immediately if `mode === 'legacy-bearer'` and `!tokenStore.getRefreshToken()`.
       - Call `rawRefreshClient.post(endpoints.refreshToken, payload)` using a dedicated bare Axios call (or `skipAuthRefresh: true` config flag) so a failing `/refresh-token` `401` **never triggers recursive refresh loops**.
       - In `'legacy-bearer'`: payload `{ accessToken, refreshToken }`. In `'cookie-proxy'`: `{}` with `withCredentials: true`.
       - Store returned token(s) via `tokenStore.setTokens(...)` and return the new `accessToken`.
  4. **Shared Response Interceptor (attached to BOTH `apiClient` AND `authClient`):**
     - Guard **skip conditions** (no refresh attempt):
       - `error.response?.status !== 401`
       - `originalRequest._retry === true`
       - `originalRequest._skipAuthRefresh === true` (e.g., `/login`, `/refresh-token`, `/register`, `/google-login` so wrong password `401` does not redirect/refresh!)
     - Set `originalRequest._retry = true`.
     - `const newAccessToken = await runSingleFlightRefresh();`
     - Update `originalRequest.headers.Authorization = \`Bearer ${newAccessToken}\`` and replay via the instance that received the request (`client(originalRequest)`).
     - On refresh failure: call `tokenStore.clearSession()`, invoke registered `onAuthFailure()` callback (and expose `setOnAuthFailure(handler)` so `AuthContext` clears React auth state cleanly). Default browser fallback **MUST NOT redirect or reload when `window.location.pathname === '/login'`** (to prevent infinite reload loops), and safely no-ops in Node tests when `typeof window === 'undefined'`.
- **Backwards-Compatible Facades:**
  - `src/utils/api.js`: `export default apiClient;` (thin re-export; zero `process.env.NODE_ENV`, zero hardcoded URLs).
  - `src/utils/authApi.js`: `export default authClient;` (thin re-export).

### 3.4 `AuthContext.jsx` Hardening (`D1`, `D2`, `D3`)
- Hydrate on mount via `tokenStore.getStoredUser()` and `tokenStore.getAccessToken()` (plus `try/catch` safety guaranteed inside `tokenStore`).
- When `mode === 'cookie-proxy'` on mount and `storedUser` exists without a memory token, attempt a silent refresh (`refreshSession()`) before setting `loading = false` so F5 preserves Admin/User sessions cleanly once `FE-04`/`BE-07` are live.
- Use `authEndpoints` (`endpoints.login`, `endpoints.resendVerification`, etc.) instead of hardcoded paths.
- Update `logout` to call `endpoints.logout` cleanly regardless of whether `refreshToken` is in JS state or `HttpOnly` cookie, and clear via `tokenStore.clearSession()` inside `finally`.
- Update `resendVerificationCode`: pass `{ email }` to `authApi.post(endpoints.resendVerification, { email }, { _skipAuthRefresh: true })`; if frozen `EcoIdentity` returns `404` on `/api/auth/resend-verification`, surface a clear Vietnamese message (*"Tính năng gửi lại mã đang được nâng cấp sang máy chủ xác thực mới. Vui lòng thử lại sau hoặc dùng email khác."*).
- Pass `{ _skipAuthRefresh: true }` on public/credential calls (`login`, `register`, `googleLogin`, `forgotPassword`, `resetPassword`, `verifyEmail`, `resendVerification`).
- Replace all `error.response?.data?.message || ...` in `AuthContext.jsx` with `getApiErrorMessage(error, '...')`.

### 3.5 Cross-Repo RFC 7807 Error Translator (`src/shared/lib/apiError.js` + `api-contract-sync`) (`D3`)
- **Strict Precedence in `getApiErrorMessage(error, fallbackMessage)`:**
  1. Network / timeout / canceled (`!error?.response`): return friendly Vietnamese network message (or timeout message if `error.code === 'ECONNABORTED'`), falling back to `fallbackMessage`.
  2. Read `const data = error.response.data;` (`ProblemDetails` or legacy `{ message }`).
  3. **Canonical `data.errorCode` lookup** against `PROBLEM_DETAILS_ERROR_MESSAGES` (synced 1-to-1 with `eco-api` `EcoBO/Common/ErrorCodes.cs`):
     - `VALIDATION_FAILED`: if `data.errors` dictionary has field messages, map/surface clear validation message or `'Dữ liệu nhập vào chưa hợp lệ. Vui lòng kiểm tra lại.'`
     - `AUTH_UNAUTHORIZED`: `'Phiên đăng nhập đã hết hạn hoặc không hợp lệ. Vui lòng đăng nhập lại.'`
     - `AUTH_FORBIDDEN`: `'Bạn không có quyền thực hiện thao tác này.'`
     - `RESOURCE_NOT_FOUND`: `'Không tìm thấy dữ liệu yêu cầu.'`
     - `CONFLICT`: `'Yêu cầu bị xung đột với dữ liệu hiện có.'`
     - `INTERNAL_SERVER_ERROR`: `'Hệ thống đang gặp sự cố. Vui lòng thử lại sau.'`
     - `CONTACT_NOT_FOUND`: `'Không tìm thấy thông tin liên hệ.'`
     - `FEEDBACK_NOT_FOUND`: `'Không tìm thấy phản hồi.'`
     - `POST_NOT_FOUND`: `'Bài viết không tồn tại hoặc đã bị gỡ.'`
     - `EVENT_NOT_FOUND`: `'Sự kiện không tồn tại.'`
     - `EVENT_INVALID_DATE_RANGE`: `'Ngày kết thúc sự kiện phải sau ngày bắt đầu.'`
     - `EVENT_IN_THE_PAST`: `'Không thể tạo sự kiện trong quá khứ.'`
     - `EVENT_NOT_PUBLISHED`: `'Sự kiện hiện chưa mở đăng ký.'`
     - `EVENT_ENDED`: `'Sự kiện đã kết thúc.'`
     - `EVENT_FULL`: `'Sự kiện đã đủ số lượng người tham gia.'`
     - `EVENT_ALREADY_REGISTERED`: `'Bạn hoặc email này đã đăng ký sự kiện này rồi.'`
     - `DONATION_INVALID_AMOUNT`: `'Số tiền ủng hộ phải lớn hơn 0.'`
     - `PAYMENT_CREATION_FAILED`: `'Không thể khởi tạo liên kết thanh toán. Vui lòng thử lại.'`
     - `MEDIA_FILE_REQUIRED`: `'Vui lòng chọn tệp ảnh hoặc video.'`
     - `MEDIA_INVALID_FILE_TYPE`: `'Định dạng tệp không được hỗ trợ.'`
     - `MEDIA_FILE_TOO_LARGE`: `'Dung lượng tệp vượt quá giới hạn cho phép.'`
     - `MEDIA_UPLOAD_FAILED`: `'Tải tệp lên thất bại. Vui lòng thử lại.'`
  4. **Validation `errors` fallback:** If `errorCode === 'VALIDATION_FAILED'` or `data.errors` exists without known `errorCode`, inspect first non-empty error string from `Object.values(data.errors).flat()[0]` if safe, or return validation summary.
  5. **Legacy `EcoIdentity` `{ message }` fallback:** MUST include the exact comment immediately above the `data?.message` check so it is cleanly removed in `BE-07`:
     ```js
     // TODO(BE-07): remove legacy EcoIdentity { message } fallback once Modules.Identity replaces EcoIdentity
     if (typeof data?.message === 'string' && data.message.trim()) return data.message;
     ```
  6. **`detail` fallback (for untyped 4xx `ProblemDetails` only if status < 500):** `if (error.response.status < 500 && typeof data?.detail === 'string' && data.detail.trim()) return data.detail;`
  7. Final `return fallbackMessage`.
- **Wire `getApiErrorMessage` into all existing FE `.response?.data?.message` catch blocks:**
  - `src/contexts/AuthContext.jsx`
  - `src/components/ContactUsPopup.jsx`
  - `src/pages/HomePage.jsx`
  - `src/pages/Sponsor.jsx`
  - `src/pages/Community.jsx`

### 3.6 ESLint Cleanup & Vitest Setup (`D1`, `D6`)
- Install `zod` (`dependencies`) and `vitest` (`devDependencies`); add `"test": "vitest run"` to `package.json`.
- Remove lines 39–47 (the temporary `process: "readonly"` override for `src/utils/api.js` and `src/utils/authApi.js`) from `eslint.config.js`.
- Add `"Run Unit Tests"` (`run: npm test`) step after `"Run ESLint"` in `.github/workflows/ci.yml` (and keep test files importing `describe`, `it`, `expect`, `vi`, `beforeEach` explicitly from `'vitest'` so ESLint passes cleanly).

---

## 4. Allowed Files (Strict Scope for `implementer` & `qa-guardian`)

### Production Code (`implementer`)
- `package.json` & `package-lock.json` *(add `zod`, `vitest`, `"test"` script)*
- `.env.example` *(document `VITE_API_BASE_URL`, `VITE_AUTH_API_BASE_URL`, `VITE_AUTH_TRANSPORT`)*
- `eslint.config.js` *(remove temporary `process: "readonly"` block for `api.js`/`authApi.js`)*
- `.github/workflows/ci.yml` *(add `npm test` step)*
- `src/shared/config/env.js` *(new)*
- `src/shared/api/tokenStore.js` *(new)*
- `src/shared/api/authEndpoints.js` *(new)*
- `src/shared/api/httpClient.js` *(new)*
- `src/shared/lib/apiError.js` *(new)*
- `src/utils/api.js` *(thin re-export of `apiClient`)*
- `src/utils/authApi.js` *(thin re-export of `authClient`)*
- `src/main.jsx` *(ONLY import `env` from `./shared/config/env` and pass `env.VITE_GOOGLE_CLIENT_ID` instead of `import.meta.env.VITE_GOOGLE_CLIENT_ID`)*
- `src/contexts/AuthContext.jsx`
- `src/components/ContactUsPopup.jsx` *(ONLY update error extraction line to `getApiErrorMessage`)*
- `src/pages/HomePage.jsx` *(ONLY update Feedback error extraction line to `getApiErrorMessage`)*
- `src/pages/Sponsor.jsx` *(ONLY update Donation error extraction line to `getApiErrorMessage`)*
- `src/pages/Community.jsx` *(ONLY update post error extraction line to `getApiErrorMessage`)*

### Tests (`qa-guardian`)
- `src/shared/config/__tests__/env.test.js` *(new)*
- `src/shared/api/__tests__/tokenStore.test.js` *(new)*
- `src/shared/api/__tests__/httpClient.test.js` *(new — 3 concurrent `401`s across `api` & `authApi` = 1 refresh + 3 replays; refresh failure clears session; `/login` `401` skips refresh)*
- `src/shared/lib/__tests__/apiError.test.js` *(new — verifies full `BE-02` `errorCode` dictionary, `VALIDATION_FAILED` `errors`, legacy `EcoIdentity` `{ message }`, and `500` safety)*

---

## 5. Acceptance Criteria
- [ ] Zero occurrences of `process.env.NODE_ENV` or hardcoded Render URLs (`ecowebpage.onrender.com`, `ecoidentity.onrender.com`) remain in `src/`.
- [ ] `eslint.config.js` no longer contains any `process: "readonly"` exception.
- [ ] `env.js` validates `VITE_*` with Zod and fails fast in production mode when `VITE_API_BASE_URL` or `VITE_AUTH_API_BASE_URL` is missing/invalid.
- [ ] Single-flight 401 test proves **3 simultaneous `401` responses** (mixing `apiClient` + `authClient` calls) invoke `POST /refresh-token` **exactly once**, update the token cleanly, and replay all 3 requests with `200 OK`.
- [ ] In `cookie-proxy` mode, `withCredentials: true` is active and zero `accessToken`/`refreshToken` keys are ever written to `localStorage`.
- [ ] Corrupt `localStorage.user` JSON (`"{bad-json"`) is safely cleared on startup without throwing in `AuthContext` or `tokenStore`.
- [ ] `resendVerificationCode` no longer calls `/api/auth/forgot-password`.
- [ ] `getApiErrorMessage()` correctly translates all 22 canonical `BE-02` `ErrorCodes` (`VALIDATION_FAILED`, `EVENT_FULL`, `CONTACT_NOT_FOUND`, etc.) to Vietnamese UI messages while staying backwards-compatible with legacy `EcoIdentity` `{ message }`.
- [ ] `npm ci`, `npm run lint` (`0 errors`), `npm test` (`100% pass`), and `npm run build` all pass cleanly.

---

## 6. Verification Commands
```powershell
# 1. Verify zero forbidden legacy env/URL patterns remain in src/
Select-String -Path "src\**\*.js*" -Pattern "process\.env|ecowebpage\.onrender\.com|ecoidentity\.onrender\.com|forgot-password"

# 2. Run ESLint, Vitest unit tests, and production Vite build
npm run lint
npm test
npm run build
```

---

## 7. Execution Handoff Checklist
- [x] User reviewed `.env.example`, Auth-Mode Adapter design (D1, D2, D3, D6), and secret-handling rule, and approved `Status: APPROVED` on 2026-12-15.
- [ ] Proceed in the current session with `Model: "inherit"` (`implementer` + `qa-guardian` -> `pr-reviewer` -> stop before commit/push for owner `.env` copy).
