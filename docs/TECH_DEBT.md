# Master Frontend Backlog & Technical Debt — `eco-web-client`

> Every slice must be executed via an `APPROVED` Spec in `docs/specs/<slug>.md`, with structural changes explained clearly in Backend-friendly terms.  
> **Verified Positive Baseline:** `src/App.jsx` **already implements `React.lazy` + `Suspense`** for page routes; preserve this while adding `<AdminRoute>` and fixing security gaps.

## Summary Matrix

| ID | Phase | Priority | Title | Key Risk / Focus |
| :--- | :---: | :---: | :--- | :--- |
| **FE-01** | 1 | P0 | Protect `/admin/*` with `<AdminRoute>` | Currently ZERO auth/role guard on all 7 Admin routes |
| **FE-02** | 1 | P0 | Fix Broken Auth & API Refresh Flow | `api.js` lacks 401 refresh; `process.env.NODE_ENV`; `localStorage` tokens |
| **FE-03** | 1 | P0 | Repo Hygiene, Asset Renaming & CI Gates | `.env` untracked; `.exe` in Git; asset space/typo/case breaks |
| **FE-04** | 1 | P1 | Migrate Vercel -> Cloudflare Pages (`*.pages.dev`) & Retire Vercel | Pages Functions `/api/*` cookie proxy, Turnstile, `_headers`, delete Vercel |
| **FE-05** | 2 | P1 | Incremental TypeScript + `openapi-typescript` / `openapi-fetch` | Eliminate DTO drift; localize English `errorCode`s |
| **FE-06** | 2 | P1 | Feature-Based Migration, `*Page.tsx` Naming & Hardening | Move `src/utils/*`, TanStack Query, RHF/Zod, Direct Signed Upload |
| **FE-07** | 3 | P2 | Automated Test Pyramid (Vitest + RTL + MSW + Playwright) | 0% test coverage today |
| **FE-08** | 3 | P2 | Game *Chạm* Profile/Top-Up & AI Assistant UI | Unified game stats, RAG SSE chat, Admin Copilot |

---

## Step-by-Step Task Details

### Phase 1 — Security, Auth Bug Fixes, Hygiene & Cloudflare Pages Migration

#### `FE-01` — Protect `/admin/*` Routes with `<AdminRoute>`
- **Hiện trạng:** Trong `src/App.jsx` (dòng 63–70), cả 7 route `/admin/*` không có lớp kiểm tra đăng nhập/vai trò — ai gõ URL `/admin` đều mở được giao diện Admin.
- **Các bước xử lý:**
  1. Tạo component `<AdminRoute>` (trong `src/app/routes/AdminRoute.tsx|jsx`) kiểm tra trạng thái đang load session, user đã đăng nhập và `user.role === 'Admin'`.
  2. Bọc nhóm route `/admin/*` trong `App.jsx` bằng `<AdminRoute>` (nếu chưa đăng nhập chuyển về `/login`, nếu không phải Admin chuyển về `/` hoặc trang 403).
- **Tiêu chí hoàn thành:** Test RTL/Playwright xác nhận khách và user thường bị chặn khỏi `/admin/*`, trong khi vẫn giữ `React.lazy` + `Suspense`.

#### `FE-02` — Fix API Client Config, Unified 401 Refresh Lock & `AuthContext` Bugs
- **Hiện trạng:** `src/utils/api.js` hoàn toàn thiếu interceptor refresh 401; cả `api.js` và `authApi.js` dùng sai `process.env.NODE_ENV` (chuẩn Vite phải là `import.meta.env.VITE_*`) và hardcode URL Render; `authApi.js` thiếu single-flight lock (nhiều request 401 song song bắn trùng `/refresh-token`); `AuthContext.jsx` gọi `JSON.parse(storedUser)` không `try/catch`, lưu refresh token vào `localStorage`, và `resendVerificationCode` gọi nhầm `/api/auth/forgot-password`.
- **Các bước xử lý:**
  1. Tạo module validate env bằng **Zod** (`import.meta.env.VITE_*`), xóa sạch `process.env.NODE_ENV` và URL hardcode.
  2. Hợp nhất interceptor HTTP kèm hàng đợi **single-flight 401 refresh** áp dụng cho toàn bộ API (`auth`, `community`, `events`, `donations`, `admin`).
  3. Chuyển luồng Web sang gọi `/api/*` (Cloudflare Pages Functions proxy) với `credentials: 'include'` (`HttpOnly; Secure; SameSite=Lax` refresh cookie); giữ access token trong memory, xóa refresh token khỏi `localStorage`.
  4. Bọc `try/catch` cho mọi parse dữ liệu storage trong `AuthContext` và trỏ `resendVerificationCode` về đúng endpoint gửi lại OTP mới của `eco-api`.
- **Tiêu chí hoàn thành:** MSW tests xác nhận 3 request 401 đồng thời chỉ kích hoạt đúng 1 lần refresh token; không còn token nhạy cảm trong `localStorage`.

#### `FE-03` — Repo Hygiene, Asset Filename Normalization & CI Gates
- **Hiện trạng:** File `.env` ở root chưa nằm trong `.gitignore`; `public/CHAMsetup.exe` nằm trực tiếp trong Git; còn thư mục thừa `Pally_Complete/` và 4 file `*Forest.jsx` không dùng; `eslint.config.js` tắt `"no-unused-vars": "off"`; nhiều file/folder ảnh sai chính tả, viết hoa, có dấu cách gây lỗi build trên Linux/Cloudflare Pages.
- **Các bước xử lý:**
  1. Thêm `.env` và `.env.*` vào `.gitignore`; tạo `.env.example` mẫu không chứa secret.
  2. Gỡ `public/CHAMsetup.exe` khỏi Git (chuyển link tải sang GitHub Releases / Cloudflare R2); xóa `Pally_Complete/` và 4 trang không dùng (`BambooForest.jsx`, `MixedHardwood.jsx`, `SemiDeciduousForest.jsx`, `Wetland.jsx`).
  3. **Chuẩn hóa tên file/folder ảnh sang 100% tiếng Anh chữ thường `kebab-case` (hoặc `snake_case`) không dấu cách, không sai chính tả:**
     - `sponser_a_tree.png` -> `sponsor-a-tree.png`
     - `our_green_misson.png` -> `our-green-mission.png`
     - `sent_us_a_leaf.png` -> `send-us-a-leaf.png`
     - `logo_xanh.png` -> `logo-green.png`
     - `BackGround.png` -> `background.png`
     - `logoLogin.png` -> `logo-login.png`
     - `18cecbf4d4477dce0630f65cdaa8ebb9 2.png` -> tên ngữ nghĩa `kebab-case` (bỏ dấu cách)
     - Thư mục `C.H.A.M/` -> `cham/`, `Sponsor/` -> `sponsor/` (cập nhật đủ mọi câu `import` liên quan).
  4. Bật lại `no-unused-vars` trong `eslint.config.js`; thêm `.github/workflows/ci.yml` (`npm run lint && npm run build`) + `Gitleaks` + `Dependabot`.
- **Tiêu chí hoàn thành:** Build Linux/CI pass 100%, 0 file `.exe` hay `.env` trong Git history mới, toàn bộ asset dùng tên chuẩn.

#### `FE-04` — Migrate Vercel -> Cloudflare Pages (`*.pages.dev`) & Retire Vercel
- **Hiện trạng:** Đang deploy trên Vercel Hobby (cấm thương mại cho tính năng nạp xu Game, giới hạn 100GB, không hỗ trợ cùng-site `/api/*` proxy miễn phí với WAF/Turnstile).
- **Các bước xử lý:**
  1. Tạo `public/_redirects` (`/* /index.html 200` loại trừ `/api/*`) để chống lỗi 404 khi F5 trên route con.
  2. Tạo `public/_headers` cấu hình `Content-Security-Policy`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`.
  3. Tạo `functions/api/[[path]].ts` (Cloudflare Pages Functions) forward `/api/*` sang URL Cloud Run của `eco-api`, truyền nguyên `Cookie`/`Set-Cookie` và pipe SSE stream với `Cache-Control: no-cache, no-transform`.
  4. Tích hợp **Cloudflare Turnstile** vào các form Login/Register/ForgotPassword/Donation/Contact, bật **Cloudflare Web Analytics** và **Sentry Free**.
  5. Kiểm chứng toàn bộ luồng auth cookie, upload, PayOS và SSE chạy ổn định trên `*.pages.dev`, sau đó **xóa project trên Vercel**.
- **Tiêu chí hoàn thành:** `*.pages.dev` chạy production ổn định với Turnstile + Cookie proxy + Security headers; project Vercel đã được xóa.

---

### Phase 2 — TypeScript, OpenAPI Contract & Feature-Based Architecture

#### `FE-05` — Incremental TypeScript & OpenAPI Contract-First
- **Hiện trạng:** Toàn bộ dùng JS thuần và tự định nghĩa payload tay nên dễ lệch khi `eco-api` đổi DTO.
- **Các bước xử lý:**
  1. Thêm `tsconfig.json` (`allowJs: true` để chuyển dần từng file, `strict: true` cho mọi file `.ts/.tsx` mới) và script `typecheck`.
  2. Cài `openapi-typescript` + `openapi-fetch` sinh type tự động từ `/openapi/v1.json` của `eco-api` (`.NET 10`).
  3. Xây dựng bảng ánh xạ tập trung chuyển `errorCode` tiếng Anh (`ProblemDetails`) sang thông báo UI tiếng Việt/Anh thân thiện.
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
- **Hiện trạng:** 0% test coverage.
- **Các bước xử lý:**
  1. Thiết lập **Vitest + React Testing Library + MSW** kiểm thử `AdminRoute`, 401 refresh lock, form validation và `DOMPurify`.
  2. Thêm **Playwright** smoke E2E cho luồng Login, Donate và tạo bài viết Community.
- **Tiêu chí hoàn thành:** `npm test` và E2E smoke test pass ổn định trên CI.

#### `FE-08` — Game *Chạm* Profile & Product AI UI
- **Hiện trạng:** Chưa có giao diện kết nối game *Chạm* và AI assistant.
- **Các bước xử lý:**
  1. Xây dựng `src/features/game-profile/` hiển thị level, thành tích, ví `ECO_COIN` và luồng nạp qua PayOS.
  2. Xây dựng `src/features/ai-assistant/` (RAG streaming SSE chat widget với `AbortController`, hiển thị trạng thái moderation bài viết, và Admin Analytics Copilot panel trong `features/admin/`).
- **Tiêu chí hoàn thành:** Giao diện kết nối mượt với `Modules.Game` và `Modules.AI` của `eco-api` qua Cloudflare `/api/*` proxy.
