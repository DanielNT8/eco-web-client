# Master Frontend Backlog & Technical Debt — `eco-web-client`

> Every slice must be executed via an `APPROVED` Spec in `docs/specs/<slug>.md`, with structural changes explained clearly in Backend-friendly terms.  
> **Verified Positive Baseline:** `src/App.jsx` **already implements `React.lazy` + `Suspense`** for page routes; preserve this while adding `<AdminRoute>` and fixing security gaps.

## Summary Matrix

| ID | Phase | Priority | Title | Key Risk / Focus |
| :--- | :---: | :---: | :--- | :--- |
| **FE-01** | 1 | P0 | **[DONE]** Protect `/admin/*` with `<AdminRoute>` | Completed: `<AdminRoute>`, 403 `ForbiddenPage`, safe Login return redirect |
| **FE-02** | 1 | P0 | **[DONE]** Fix Env Config, Single-Flight 401 Lock, `AuthContext` & `ProblemDetails` Sync | Completed: Zod `env.js`, Auth-Mode Adapter, shared 401 lock, 22 `ErrorCodes`, Vitest (`25/25`) |
| **FE-03** | 1 | P0 | **[DONE]** Repo Hygiene, Asset Renaming & CI Gates | Completed: `.env`/`.exe` purged from Git history (`git filter-repo`), assets normalized, ESLint + CI |
| **FE-04** | 1 | P1 | **[DONE - Code Ready]** Migrate Vercel -> Cloudflare Pages (`*.pages.dev`) & Retire Vercel | Completed in code: `_redirects`, `_headers`/CSP, dual-upstream `/api/*` proxy + Edge Turnstile, 6 forms + `Idempotency-Key` + 28 `ErrorCodes`, Vitest (`47/47`); pending live `*.pages.dev` cutover & Vercel deletion |
| **FE-05** | 2 | P1 | Incremental TypeScript + `openapi-typescript` / `openapi-fetch` | Consume `eco-api` `/openapi/v1.json` (ready from `BE-01`); localize English `errorCode`s |
| **FE-06** | 2 | P1 | Feature-Based Migration, `*Page.tsx` Naming & Hardening | Move `src/utils/*`, TanStack Query, RHF/Zod, Direct Signed Upload |
| **FE-07** | 3 | P2 | Automated Test Pyramid (Vitest + RTL + MSW + Playwright) | 47 Vitest unit tests active; RTL + MSW + Playwright E2E pending |
| **FE-08** | 3 | P2 | Game *Chạm* Profile/Top-Up & AI Assistant UI | Unified game stats, RAG SSE chat, Admin Copilot |

---

## Step-by-Step Task Details

### Phase 1 — Security, Auth Bug Fixes, Hygiene & Cloudflare Pages Migration

#### `FE-01` — Protect `/admin/*` Routes with `<AdminRoute>` *[DONE]*
- **Hiện trạng:** Hoàn tất bảo vệ toàn bộ 7 route `/admin/*` trong `src/App.jsx` bằng `<AdminRoute>` (`src/app/routes/AdminRoute.jsx`) + trang 403 tiếng Việt (`src/app/routes/ForbiddenPage.jsx`) và redirect hậu đăng nhập chống Open Redirect trong `src/features/auth/Login.jsx`, giữ nguyên `React.lazy` + `Suspense` để khách/user thường không tải Admin JS chunks.
- **Các bước xử lý:**
  1. `[DONE]` Tạo `src/app/routes/AdminRoute.jsx` (xử lý đủ 3 trạng thái: `loading` spinner, `!isAuthenticated || !user` -> `/login` kèm `state={{ from: location }}`, `user?.role !== "Admin"` -> `<ForbiddenPage />`, `"Admin"` -> `<Outlet />`).
  2. `[DONE]` Bọc 7 route `/admin/*` trong `src/App.jsx` bằng `<Route element={<AdminRoute />}>` và cập nhật `src/features/auth/Login.jsx` validate `location.state?.from` an toàn.
- **Tiêu chí hoàn thành:** Đã xác nhận thủ công trên trình duyệt đủ 4 case (Guest, User 403, Admin F5, và không tải Admin chunks khi chưa đủ quyền); bộ test tự động RTL/Playwright được thực hiện ở `FE-07`.

#### `FE-02` — Zod Env Validation, Auth-Mode Adapter, Single-Flight 401 Refresh Lock & RFC 7807 Error Contract *[DONE]*
- **Hiện trạng:** Hoàn tất chuẩn hóa cấu hình và luồng xác thực HTTP: đã thay toàn bộ `process.env.NODE_ENV` và URL Render hardcode bằng Zod validator (`src/shared/config/env.js`, gồm `src/main.jsx`) và gỡ ngoại lệ `process: "readonly"` khỏi `eslint.config.js`; dựng Strategy Adapter `tokenStore.js` (`legacy-bearer` giữ tương thích `EcoIdentity` đang đóng băng; `cookie-proxy` giữ token thuần RAM + xóa `localStorage` sẵn cho `FE-04`/`BE-07`) và `authEndpoints.js`; hợp nhất `httpClient.js` với **Single-Flight 401 Refresh Lock** dùng chung cho cả `api.js` và `authApi.js` (kèm `_skipAuthRefresh`, `_retry`, và chặn vòng lặp redirect khi đang ở `/login`); bọc `try/catch` cho `JSON.parse(user)` và sửa `resendVerificationCode` trong `AuthContext.jsx`; đồng bộ `src/shared/lib/apiError.js` dịch đủ 22 `ErrorCodes` RFC 7807 từ `eco-api` (`BE-02`) kèm `// TODO(BE-07)` cho legacy `{ message }`; cài `Vitest` + thêm bước `npm test` vào `.github/workflows/ci.yml`.
- **Các bước xử lý:**
  1. `[DONE]` Tạo `src/shared/config/env.js` validate `VITE_*` bằng **Zod** (`'/'` -> `''`, fail-fast trên `PROD`), cập nhật `src/main.jsx`, `.env.example`, xóa `process.env.NODE_ENV`, URL hardcode và override `eslint.config.js`.
  2. `[DONE]` Tạo `src/shared/api/httpClient.js`, `tokenStore.js`, `authEndpoints.js` hợp nhất **single-flight 401 refresh lock** và `Auth-Mode Adapter` dùng chung cho `src/utils/api.js` và `src/utils/authApi.js`.
  3. `[DONE]` Cứng hóa `AuthContext.jsx` (`try/catch` storage parse, sửa `resendVerificationCode`, silent refresh ở `cookie-proxy`), đồng bộ `src/shared/lib/apiError.js` (22 `ErrorCodes`) vào các form chính (`AuthContext`, `ContactUsPopup`, `HomePage`, `Sponsor`, `Community`); kích hoạt thực tế `cookie-proxy` + `HttpOnly` cookie hoàn tất ở `FE-04` + `BE-07`.
  4. `[DONE]` Cài `zod` + `vitest`, chạy `npm test` trong CI và viết 25 unit test xác minh 3 request 401 song song = đúng 1 lần refresh, `cookie-proxy` sạch storage, Zod env và dịch lỗi RFC 7807.
- **Tiêu chí hoàn thành:** `npm ci`, `npm run lint` (`0` errors), `npm test` (`25/25` PASS), `npm run build`, `pr-reviewer` PASS và kiểm tra thực tế `npm run dev` đều PASS.

#### `FE-03` — Repo Hygiene, Asset Filename Normalization & CI Gates *[DONE]*
- **Hiện trạng:** Hoàn tất toàn bộ vệ sinh repository, chuẩn hóa toàn bộ tên asset đang sử dụng sang chữ thường `kebab-case` trên Git index, bật lại ESLint `no-unused-vars`, thêm GitHub Actions CI (`Gitleaks` + hygiene + `lint` + `test` + `build`) + Dependabot, và đã chạy xong **`git filter-repo` + force-push** dọn sạch `.env` và `public/CHAMsetup.exe` khỏi toàn bộ lịch sử Git cũ (`.git` giảm từ `244.86 MiB` xuống `133.31 MiB`, `git log --all -- .env public/CHAMsetup.exe` trống).
- **Các bước xử lý:**
  1. `[DONE]` Bổ sung `.env`, `.env.*`, `!.env.example` vào `.gitignore`; chạy `git rm --cached .env` (giữ file local); tạo `.env.example`.
  2. `[DONE]` Gỡ `public/CHAMsetup.exe` khỏi Git, đổi nút tải ở `src/pages/OurGame.jsx` thành nút tĩnh `"Tải Game Ngay (Sắp ra mắt)"`; xóa `Pally_Complete/`, 4 trang `*Forest.jsx` không dùng, và 8 asset thừa (~5 MB gồm `logoLogin.png`, `18cecbf4d4477dce0630f65cdaa8ebb9 2.png`...); thêm `public/favicon.png` và sửa `index.html:5`.
  3. `[DONE]` Chuẩn hóa toàn bộ asset/folder đang dùng sang chữ thường `kebab-case` trong Git index (`sponsor-a-tree.png`, `our-green-mission.png`, `send-us-a-leaf.png`, `logo-green.png`, `background.png`, `cham/`, `sponsor/`) và cập nhật đủ toàn bộ import.
  4. `[DONE]` Bật `no-unused-vars` (`varsIgnorePattern: "^[A-Z_]"`, `argsIgnorePattern: "^_"`), sửa `motion as Motion` trong `HomePage.jsx`, dọn unused vars/imports; thêm `.github/workflows/ci.yml` + `.github/dependabot.yml`; dọn sạch lịch sử Git cũ qua `git filter-repo` sau backup bundle.
- **Tiêu chí hoàn thành:** `npm ci`, `npm run lint`, `npm run build`, case-sensitive `git ls-files`, và `git log --all -- .env public/CHAMsetup.exe` (0 kết quả) đều PASS.

#### `FE-04` — Migrate Vercel -> Cloudflare Pages (`*.pages.dev`) & Retire Vercel *[DONE - Code Ready; Live Cutover Pending]*
- **Hiện trạng:** Hoàn tất toàn bộ mã nguồn sẵn sàng cutover sang Cloudflare Pages: đã thêm `public/_redirects`, `public/_headers` (CSP không có `'unsafe-inline'` trong `script-src`, HSTS, `DENY`, `nosniff`, `/assets/*` immutable cache), `functions/api/[[path]].ts` (proxy 2 upstream `API_UPSTREAM_URL` + `AUTH_UPSTREAM_URL`, chuẩn hóa lowercase + gộp `//`, chống traversal/SSRF, Edge Turnstile `siteverify` fail-closed cho 6 route POST công khai trừ `/api/donations/webhook`, strip `X-Turnstile-Token` & hop-by-hop headers, giữ nhiều `Set-Cookie` bỏ `Domain=`, SSE `no-transform`), `<TurnstileWidget />` trên cả 6 form công khai (`Login`, `Register`, `ForgotPassword`, `Sponsor` kèm `Idempotency-Key` tự reset khi `409`/invalid, `ContactUsPopup`, feedback `HomePage`), đồng bộ 28 canonical `ErrorCodes` với `eco-api` (`BE-03`), và gắn hook tùy chọn lazy `@sentry/react` + Cloudflare Web Analytics. **Giữ nguyên `vercel.json`** để rollback an toàn cho tới khi owner kiểm chứng `*.pages.dev` live và xóa project Vercel.
- **Các bước xử lý:**
  1. `[DONE]` Tạo `public/_redirects` (`/* /index.html 200`, Cloudflare Pages tự ưu tiên `functions/api/*` trước rule tĩnh) để chống lỗi 404 khi F5 trên route con.
  2. `[DONE]` Tạo `public/_headers` cấu hình `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy`, `HSTS`, và immutable cache cho `/assets/*`.
  3. `[DONE]` Tạo `functions/api/[[path]].ts` (Cloudflare Pages Functions) forward `/api/*` sang `API_UPSTREAM_URL` và `/api/auth*` sang `AUTH_UPSTREAM_URL` (đến hết `BE-07`), xác thực Turnstile `siteverify`, truyền nguyên `Cookie`/`Set-Cookie` (bỏ `Domain=`) và pipe SSE stream với `Cache-Control: no-cache, no-transform`.
  4. `[DONE]` Tích hợp **Cloudflare Turnstile** vào 6 form công khai (`Login`, `Register`, `ForgotPassword`, `Sponsor` + `Idempotency-Key`, `ContactUsPopup`, `HomePage` feedback), đồng bộ 28 `ErrorCodes`, và thêm hook tùy chọn **Cloudflare Web Analytics** + **Sentry Free** (`@sentry/react` dynamic import) kèm `47/47` Vitest tests.
  5. `[PENDING OWNER CUTOVER]` Triển khai và kiểm chứng toàn bộ luồng auth, upload, Turnstile, PayOS và SSE chạy ổn định trên `*.pages.dev`, sau đó **xóa project trên Vercel** và gỡ `vercel.json`.
- **Tiêu chí hoàn thành:** `npm ci`, `npm run lint` (`0` lỗi), `npm test` (`47/47` PASS), `npm run build`, `pr-reviewer` PASS và test local đã PASS; còn chờ bước cutover live `*.pages.dev` & xóa Vercel.

---

### Phase 2 — TypeScript, OpenAPI Contract & Feature-Based Architecture

#### `FE-05` — Incremental TypeScript & OpenAPI Contract-First
- **Hiện trạng:** Toàn bộ dùng JS thuần và tự định nghĩa payload tay nên dễ lệch khi `eco-api` đổi DTO.
- **API Contract Sync Note (`BE-01` Ready):** `eco-api` (`.NET 10`) hiện phục vụ tài liệu OpenAPI 3.1.1 chính thức tại **`/openapi/v1.json`** (thay thế `/swagger/v1/swagger.json`, kèm `Bearer` security scheme và `[ProducesResponseType]` trên toàn bộ 7 controller đang hoạt động; giao diện Scalar tại `/scalar/v1`). Khi triển khai `FE-05`, cấu hình `openapi-typescript` đọc trực tiếp từ **`/openapi/v1.json`**.
- **Các bước xử lý:**
  1. Thêm `tsconfig.json` (`allowJs: true` để chuyển dần từng file, `strict: true` cho mọi file `.ts/.tsx` mới) và script `typecheck`.
  2. Cài `openapi-typescript` + `openapi-fetch` sinh type tự động từ `/openapi/v1.json` của `eco-api` (`.NET 10`).
  3. Mở rộng `src/shared/lib/apiError.js` (đã ánh xạ trước 28 `errorCode` của `BE-02` + `BE-03`/`FE-04`) cho toàn bộ endpoint mới từ OpenAPI và gỡ fallback legacy `{ message }` khi `BE-07` xong `Modules.Identity`.
- **Tiêu chí hoàn thành:** `npm run typecheck` pass; không còn tự viết tay type DTO trùng với Backend.

#### `FE-06` — Feature-Based Refactor, `*Page.tsx` Naming & Perf Hardening
- **Hiện trạng:** Thư mục trộn lẫn (`src/features/auth/`, `src/admin/`, `src/pages/`, `src/utils/*Api.js`); tên trang thiếu nhất quán (`HomePage.jsx` vs `Community.jsx`/`Logs.jsx`/`CSRManagement.jsx`).
- **Các bước xử lý:**
  1. Chuyển từng vertical slice vào `src/features/<domain>/{api,components,hooks,pages,schemas,types}` (`auth`, `community`, `events`, `donations`, `forests`, `admin`).
  2. **Thống nhất hậu tố `*Page.tsx` cho tất cả page** trong `src/features/<domain>/pages/` (`CommunityPage.tsx`, `LogsPage.tsx`, `CSRManagementPage.tsx`...).
  3. **Di dời `src/utils/{api,authApi,communityApi,eventApi,validation}.js`** sang `src/shared/api/` (HTTP client chung) và `src/features/<domain>/{api,schemas}/` (xóa thư mục `src/utils/` cũ khi xong).
  4. Áp dụng **TanStack Query v5** (server state), **React Hook Form + Zod** (form state), **Zustand** (UI state nhẹ), **Direct Signed Upload** thẳng lên Cloudinary, `<LazyMotion features={domAnimation}>`, `DOMPurify`, và `@tanstack/react-virtual` cho bảng Admin lớn.
- **Tiêu chí hoàn thành:** 100% page mang hậu tố `*Page.tsx`, Admin chunk tách biệt hoàn toàn khỏi public bundle, zero cross-feature deep imports.

---

### Phase 3 — Testing, Game *Chạm* & AI Assistant UI

#### `FE-07` — Frontend Automated Test Pyramid
- **Hiện trạng:** Đã có `47` Vitest unit tests (6 file: `env`, `tokenStore`, `httpClient`, `apiError`, `idempotency`, `proxy`) + `npm test` trên CI từ `FE-02`/`FE-04`; chưa có RTL component integration, MSW & Playwright E2E.
- **Các bước xử lý:**
  1. Mở rộng nền tảng **Vitest** (`FE-02`) với **React Testing Library + MSW** kiểm thử `AdminRoute`, component integration, form validation và `DOMPurify`.
  2. Thêm **Playwright** smoke E2E cho luồng Login, Donate và tạo bài viết Community.
- **Tiêu chí hoàn thành:** `npm test` và E2E smoke test pass ổn định trên CI.

#### `FE-08` — Game *Chạm* Profile & Product AI UI
- **Hiện trạng:** Chưa có giao diện kết nối game *Chạm* và AI assistant.
- **Các bước xử lý:**
  1. Xây dựng `src/features/game-profile/` hiển thị level, thành tích, ví `ECO_COIN` và luồng nạp qua PayOS.
  2. Xây dựng `src/features/ai-assistant/` (RAG streaming SSE chat widget với `AbortController`, hiển thị trạng thái moderation bài viết, và Admin Analytics Copilot panel trong `features/admin/`).
- **Tiêu chí hoàn thành:** Giao diện kết nối mượt với `Modules.Game` và `Modules.AI` của `eco-api` qua Cloudflare `/api/*` proxy.
