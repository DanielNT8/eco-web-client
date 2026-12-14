# Spec: Admin Route Guard (`FE-01`) & Repository Hygiene, Asset Normalization, ESLint & CI (`FE-03`)

- **Slug:** `fe-01-03-admin-guard-and-hygiene`
- **Status:** `APPROVED` <!-- Approved by user on 2026-12-12 -->
- **Owner / Author:** `architect`
- **Target Repo:** `eco-web-client` (`React 19 + Vite 6 + TypeScript + Cloudflare Pages` — currently JS baseline prior to `FE-05`)
- **Related ADR / Debt ID:** `ADR-0001` / `FE-01`, `FE-03`
- **Escalated Model Tier:** `inherit` *(or `pro` — REQUIRED per `AGENTS.md`: triggers criteria **(a)** auth/role route guard + `.env` secret hygiene and **(e)** > ~5 files touched/renamed/deleted)*

---

## 1. Objective & Non-Goals

- **Objective (with Backend-Friendly Mapping):**
  1. **`FE-01` — Protect `/admin/*` with `<AdminRoute>` + `403 Forbidden` + Safe Return Redirect:** Add a client-side route-group guard (`src/app/routes/AdminRoute.jsx`) using React Router v7's `<Outlet />` layout route pattern. In ASP.NET Core terms, `<AdminRoute>` acts as `[Authorize(Roles = "Admin")]` route-group middleware wrapping all 7 `/admin/*` endpoints in `src/App.jsx` before any child page component mounts—rendering a clean Vietnamese `403 Forbidden` page (`src/app/routes/ForbiddenPage.jsx`) for authenticated non-Admins, and preserving `React.lazy` so unauthorized users never download Admin JS chunks. Update `src/features/auth/Login.jsx` to honor `location.state?.from` using an Open Redirect guard.
  2. **`FE-03` — Repo Hygiene, Dead Code & Asset Removal, Asset Normalization, Favicon, ESLint & CI:**
     - Stop tracking `.env` in Git, harden `.gitignore`, and add `.env.example`.
     - Remove the committed Windows binary `public/CHAMsetup.exe` from Git, keep the `"Tải Game Ngay"` button in `src/pages/OurGame.jsx` as a static/coming-soon button, and include a post-merge `git filter-repo` runbook to purge `.env`/`.exe` from old Git history.
     - Delete dead files (`Pally_Complete/` font archive, 4 unreferenced `*Forest.jsx` pages, and 8 unreferenced asset files totaling ~5.0 MB) and add `public/favicon.png` to fix the 404 `/img/logo.png` reference in `index.html:5`.
     - Normalize active non-compliant asset/folder names to lowercase English `kebab-case` (handling Windows NTFS case-insensitivity safely via two-step `git mv` so Linux/Cloudflare Pages builds never 404).
     - Re-enable ESLint `no-unused-vars` safely for ESLint 9 flat config without `eslint-plugin-react`, clean up flagged unused variables/imports, and ship `.github/workflows/ci.yml` + `.github/dependabot.yml`.

- **Out of Scope (Strict Non-Goals — `implementer` MUST NOT touch):**
  - Do **NOT** refactor `src/utils/api.js`, `src/utils/authApi.js`, or `src/contexts/AuthContext.jsx` token storage / 401 refresh lock (`FE-02`). *(In `src/features/auth/Login.jsx`, ONLY update the `logo_xanh.png` import and post-login redirect target `location.state?.from` with Open Redirect validation.)*
  - Do **NOT** add Cloudflare Pages `public/_redirects`, `public/_headers`, `functions/api/[[path]].ts`, Turnstile, or delete `vercel.json` (`FE-04`).
  - Do **NOT** add `tsconfig.json`, `.ts`/`.tsx` files, or `openapi-typescript` (`FE-05`).
  - Do **NOT** move existing pages/utils into `src/features/<domain>/` or rename pages to `*Page.tsx` (`FE-06`).
  - Do **NOT** install Vitest, React Testing Library, MSW, or Playwright (`FE-07` — manual/browser verification applies to this slice; automated tests are deferred to `FE-07`).

---

## 2. Design, Contract & Security Plan

### 2.1 `FE-01`: `<AdminRoute>` Layout Guard (`src/app/routes/AdminRoute.jsx` + `src/App.jsx`)
- **Backend Analogy:**
  - `AuthContext` (`src/contexts/AuthContext.jsx`) ≈ `AuthenticationMiddleware` populating `HttpContext.User` (`{ user, isAuthenticated, loading }`).
  - `<AdminRoute>` (`<Outlet />`) ≈ `[Authorize(Roles = "Admin")]` authorization filter applied to a `MapGroup("/admin")` route group.
  - `React.lazy(...)` + `<Suspense>` ≈ Lazy controller/assembly loading: if `<AdminRoute>` short-circuits with `<Navigate />`, React Router never renders the child `<Route>` element, so Vite never fetches the lazy Admin JS chunk.

- **Exact 3-State Flow in `src/app/routes/AdminRoute.jsx`:**
  1. **Hydrating (`loading === true`):** Render a full-screen centered loading spinner (matching `src/App.jsx` lines 32–34) and do **NOT** redirect yet. *Why:* `AuthContext` hydrates `user` asynchronously inside `useEffect`; redirecting while `loading === true` would falsely bounce an already-logged-in Admin to `/login` on page refresh (`F5`).
  2. **Unauthenticated (`!isAuthenticated || !user`):** Render `<Navigate to="/login" state={{ from: location }} replace />` (capturing `useLocation()`).
  3. **Authenticated, Non-Admin (`user?.role !== "Admin"`):** Render `<ForbiddenPage />` (`src/app/routes/ForbiddenPage.jsx`) — a clean Vietnamese `403 Forbidden` screen (*"Bạn không có quyền truy cập khu vực quản trị"*) with a *"Quay về Trang chủ"* button (`<Link to="/">`), without downloading any Admin JS chunks.
  4. **Authorized Admin (`user?.role === "Admin"`):** Render `<Outlet />` to pass control to the matched child `/admin/*` route.

- **Safe Post-Login Redirect in `src/features/auth/Login.jsx` (lines 33 & 51):**
  - Read `const location = useLocation();` and compute a safe internal redirect target:
    ```js
    const rawFrom = location.state?.from?.pathname;
    const redirectTo =
      typeof rawFrom === "string" &&
      rawFrom.startsWith("/") &&
      !rawFrom.startsWith("//") &&
      rawFrom !== "/login"
        ? `${rawFrom}${location.state?.from?.search || ""}`
        : "/";
    ```
  - Use `navigate(redirectTo, { replace: true })` in both `handleSubmit` and `handleGoogleLogin` on success (preventing Open Redirect attacks while returning Admins to the exact `/admin/*` page they requested).

- **Route Wrapping in `src/App.jsx` (lines 63–70):**
  ```jsx
  {/* Admin Routes */}
  <Route element={<AdminRoute />}>
    <Route path="/admin" element={<AdminDashboard />} />
    <Route path="/admin/users" element={<UserManagement />} />
    <Route path="/admin/csr" element={<CSRManagement />} />
    <Route path="/admin/financial" element={<FinancialReports />} />
    <Route path="/admin/support" element={<CustomerSupport />} />
    <Route path="/admin/message/:type/:id" element={<MessageDetail />} />
    <Route path="/admin/logs" element={<Logs />} />
  </Route>
  ```
- **Backend OpenAPI Dependency & Defense-in-Depth:**
  - Verified against `EcoIdentity.BO/DTOs/AuthResponses.cs`: `AuthResponse.User` (`UserInfoDto`) returns `{ id, username, email, avatarUrl, role }` where `role` is `"Admin"` or `"User"` (and JWT carries `ClaimTypes.Role`).
  - **Defense-in-Depth Boundary:** `<AdminRoute>` is a **client-side UX & bundle-splitting guard only**. A user can still tamper with `localStorage` in DevTools; authoritative RBAC enforcement MUST live in `eco-api` (`[Authorize(Roles = "Admin")]`, `BE-02`) and token/cookie hardening (`localStorage` -> `HttpOnly` cookie proxy) happens in `FE-02`.

---

### 2.2 `FE-03`: `.gitignore`, `.env` Untracking & `.env.example`
- **Problem:** `.env` (currently containing `VITE_GOOGLE_CLIENT_ID`) is tracked in Git (`git ls-files`) and `.gitignore` has no `.env` rule.
- **Changes:**
  1. Append to `.gitignore`:
     ```gitignore
     # Environment variables
     .env
     .env.*
     !.env.example
     ```
  2. Untrack `.env` from Git index while keeping the local developer file intact: `git rm --cached .env`.
  3. Create `.env.example` at repo root:
     ```dotenv
     # Google OAuth 2.0 Web Client ID
     VITE_GOOGLE_CLIENT_ID=your-google-client-id.apps.googleusercontent.com
     ```

---

### 2.3 `FE-03`: Remove `public/CHAMsetup.exe`, Static Game Button & Post-Merge History Purge
- **In-PR Changes:**
  1. Remove binary from Git: `git rm public/CHAMsetup.exe`.
  2. Update `src/pages/OurGame.jsx` (lines 56–62): replace the `<a href="/CHAMsetup.exe" download="CHAMsetup.exe">` link with a static disabled `<button type="button" disabled ...>` preserving the visual style and showing `"Tải Game Ngay (Sắp ra mắt)"` (or subtle coming-soon label) so there is zero broken 404 link until the game release artifact is published.
- **Post-Merge Git History Cleanup Runbook (Executed Manually Once PR Merges):**
  - `.env` (commit `77e25ed`) and `public/CHAMsetup.exe` (commits `5605613`, `510fdda`, `0de3fc8`, ~45 MB binary) remain in past Git commits after `git rm`. Once the `FE-03` PR is merged:
    ```powershell
    # 1. Create safety backup bundle outside the repo
    git bundle create ../eco-web-client-backup.bundle --all
    # 2. Purge .env and public/CHAMsetup.exe from all historical commits (requires git-filter-repo)
    git filter-repo --invert-paths --path .env --path public/CHAMsetup.exe --force
    # 3. Re-add remote (filter-repo removes origin for safety) and force-push
    git remote add origin https://github.com/DanielNT8/eco-web-client.git
    git push origin --force --all
    git push origin --force --tags
    ```
  *(Note: Rewriting Git history requires re-cloning/resetting any other local copies; never commit the `.bundle` file.)*

---

### 2.4 `FE-03`: Dead Code & Font Archive Removal
- Delete `Pally_Complete/` (27 tracked files; `src/App.jsx:27` confirms Montserrat replaced Pally globally via `src/index.css`).
- Delete 4 unused legacy forest pages (`App.jsx` lines 46–50 already route all 4 paths to `<ForestDetail />`, and zero files import them):
  - `src/pages/BambooForest.jsx`
  - `src/pages/MixedHardwood.jsx`
  - `src/pages/SemiDeciduousForest.jsx`
  - `src/pages/Wetland.jsx`

---

### 2.5 `FE-03`: Complete Asset Rename Map & Exact Importers
All active assets with typos, uppercase letters, dots, or mixed casing must be normalized to lowercase English `kebab-case` (or folder `snake_case` matching existing `get_involved/`):

| Current Tracked Path | Target Normalized Path | Windows Two-Step `git mv` Required? | Exact Importer Files to Update |
| :--- | :--- | :---: | :--- |
| `src/assets/homepage/connect_with_us/sponser_a_tree.png` | `src/assets/homepage/connect_with_us/sponsor-a-tree.png` | No | `src/pages/HomePage.jsx` (`:17`) |
| `src/assets/homepage/news/our_green_misson.png` | `src/assets/homepage/news/our-green-mission.png` | No | `src/pages/HomePage.jsx` (`:23`) |
| `src/assets/homepage/sent_us_a_leaf.png` | `src/assets/homepage/send-us-a-leaf.png` | No | `src/pages/HomePage.jsx` (`:24`) |
| `src/assets/homepage/logo_xanh.png` | `src/assets/homepage/logo-green.png` | No | 7 files: `src/pages/AboutUs.jsx` (`:13`), `src/features/auth/Login.jsx` (`:8`), `Register.jsx` (`:15`), `ForgotPassword.jsx` (`:4`), `VerifyEmail.jsx` (`:5`), `ChangePassword.jsx` (`:6`), `ChangePasswordSuccess.jsx` (`:5`) |
| `src/assets/homepage/BackGround.png` | `src/assets/homepage/background.png` | **YES (CRITICAL)** | `src/pages/HomePage.jsx` (`:13`) |
| `src/assets/C.H.A.M/` | `src/assets/cham/` | Recommended | `src/pages/OurGame.jsx` (`:6-8`), `src/pages/OurProject.jsx` (`:6-10`) |
| `src/assets/get_involved/Sponsor/` | `src/assets/get_involved/sponsor/` | **YES (CRITICAL)** | `src/pages/Sponsor.jsx` (`:6`) |

> **CRITICAL Windows NTFS Case-Sensitivity Pitfall:**
> Windows NTFS is case-insensitive, whereas Linux CI (`ubuntu-latest`) and Cloudflare Pages are case-sensitive. Running `git mv BackGround.png background.png` or `git mv Sponsor sponsor` directly on Windows can silently fail or leave the old casing in the Git tree, breaking Linux builds. `implementer` **MUST** run a **two-step `git mv`** via a temporary name:
> ```powershell
> git mv src/assets/homepage/BackGround.png src/assets/homepage/background.tmp.png
> git mv src/assets/homepage/background.tmp.png src/assets/homepage/background.png
>
> git mv src/assets/get_involved/Sponsor src/assets/get_involved/sponsor_tmp
> git mv src/assets/get_involved/sponsor_tmp src/assets/get_involved/sponsor
> ```

**Delete All 8 Unreferenced Assets (~5.0 MB) & Fix Missing Favicon:**
- `git rm` all 8 verified unused asset files (`0` imports anywhere in `src/` or `index.html`):
  1. `src/assets/auth/logoLogin.png` (53.6 KB)
  2. `src/assets/auth/mdi_leaf.jpg` (2.8 KB)
  3. `src/assets/C.H.A.M/our_game/1.png` (510.6 KB — remove before renaming `C.H.A.M/` -> `cham/`)
  4. `src/assets/C.H.A.M/our_game/2.png` (160.4 KB)
  5. `src/assets/C.H.A.M/our_game/3.png` (242.2 KB)
  6. `src/assets/get_involved/community/hero.jpg` (43.5 KB — `Community.jsx` uses `hero.png`)
  7. `src/assets/get_involved/our_partner/img.png` (3.55 MB)
  8. `src/assets/img/18cecbf4d4477dce0630f65cdaa8ebb9 2.png` (417.5 KB)
- Copy `src/assets/homepage/logo-green.png` to `public/favicon.png` and update `index.html:5` from `href="/img/logo.png"` (currently 404) to `href="/favicon.png"`.

---

### 2.6 `FE-03`: Re-enable ESLint `no-unused-vars` & Unused Code Cleanup
- **Pitfall in `eslint.config.js`:** Current config uses ESLint 9 flat config (`@eslint/js`, `eslint-plugin-react-hooks`, `eslint-plugin-react-refresh`) **without `eslint-plugin-react`**. Simply turning `"no-unused-vars": "error"` on without ignore patterns would falsely flag imported PascalCase React components or unused `React` default imports in JSX files.
- **Target Rule (`eslint.config.js:26`):**
  ```js
  "no-unused-vars": [
    "error",
    {
      varsIgnorePattern: "^[A-Z_]",
      argsIgnorePattern: "^_",
    },
  ],
  ```
- **Cleanup Workflow:** Since `node_modules` is not currently installed locally, `implementer` must first run `npm ci`, then run `npm run lint`, and remove any genuinely unused local variables, unused imports (e.g., `openDropdown`, `hovered`, `hoveredMenu`, `openMenu` if unused in `HomePage.jsx` or unused imports across `src/**/*.{js,jsx}`), **without altering runtime/business logic**.

---

### 2.7 `FE-03`: CI Gates (`.github/workflows/ci.yml` & `.github/dependabot.yml`)
- **`.github/workflows/ci.yml`:** Run on `push` (`main`) and `pull_request`:
  1. `actions/checkout@v4` (with `fetch-depth: 0` for Gitleaks)
  2. `gitleaks/gitleaks-action@v2` (secret scanning gate)
  3. `actions/setup-node@v4` (Node 22 LTS + `cache: 'npm'`)
  4. `npm ci` -> `npm run lint` -> `npm run build`
  5. Hygiene guard step failing if `.env` (excluding `.env.example`) or `*.exe` exists in tracked files (`git ls-files`).
- **`.github/dependabot.yml`:** Weekly `npm` and `github-actions` dependency update PRs.

---

## 3. Allowed Files (Strict Scope for `implementer` & `qa-guardian`)

### Production Code & Config (`implementer`)
- **Create:**
  - `src/app/routes/AdminRoute.jsx`
  - `src/app/routes/ForbiddenPage.jsx`
  - `public/favicon.png` *(copied from `logo-green.png`)*
  - `.env.example`
  - `.github/workflows/ci.yml`
  - `.github/dependabot.yml`
- **Modify:**
  - `src/App.jsx`
  - `index.html` *(line 5 favicon -> `/favicon.png`)*
  - `src/pages/OurGame.jsx`
  - `src/pages/HomePage.jsx`
  - `src/pages/AboutUs.jsx`
  - `src/pages/OurProject.jsx`
  - `src/pages/Sponsor.jsx`
  - `src/features/auth/Login.jsx` *(update `logo-green.png` import + Open-Redirect-safe `location.state?.from` redirect)*
  - `src/features/auth/Register.jsx`
  - `src/features/auth/ForgotPassword.jsx`
  - `src/features/auth/VerifyEmail.jsx`
  - `src/features/auth/ChangePassword.jsx`
  - `src/features/auth/ChangePasswordSuccess.jsx`
  - `eslint.config.js`
  - `.gitignore`
  - *Only additional `src/**/*.{js,jsx}` files strictly flagged by `npm run lint` for unused vars/imports (no business logic changes)*
- **Untrack / Delete / Rename (`git rm` / `git mv`):**
  - Untrack `.env` (`git rm --cached .env`)
  - Delete `public/CHAMsetup.exe` (`git rm public/CHAMsetup.exe`)
  - Delete `Pally_Complete/**` (27 tracked files)
  - Delete `src/pages/{BambooForest,MixedHardwood,SemiDeciduousForest,Wetland}.jsx`
  - Delete all 8 unused assets listed in Section 2.5
  - Rename active assets per Table in Section 2.5

### Tests (`qa-guardian`)
- None in this slice (manual verification matrix below; automated Vitest/RTL + Playwright test suite is explicitly scoped to `FE-07`).

---

## 4. Acceptance Criteria

- [ ] **AC-1 (`FE-01`):** `src/app/routes/AdminRoute.jsx` handles `loading` (renders spinner without redirecting), `!isAuthenticated` (`<Navigate to="/login" state={{ from: location }} replace />`), non-Admin (`<ForbiddenPage />` with Vietnamese 403 UI + home link), and `"Admin"` (`<Outlet />`).
- [ ] **AC-2 (`FE-01`):** `src/features/auth/Login.jsx` safely honors internal `location.state?.from` paths (rejecting `//` or external URLs) and all 7 `/admin/*` routes in `src/App.jsx` are wrapped inside `<Route element={<AdminRoute />}>` preserving `React.lazy` + `Suspense`. In browser DevTools Network tab, visiting `/admin` as Guest or `"User"` does **not** fetch `AdminDashboard` JS chunk.
- [ ] **AC-3 (`FE-03`):** `.env` is no longer tracked (`git ls-files .env` is empty), `.gitignore` ignores `.env` and `.env.*` while whitelisting `!.env.example`, and `.env.example` documents `VITE_GOOGLE_CLIENT_ID`.
- [ ] **AC-4 (`FE-03`):** `public/CHAMsetup.exe` is deleted from Git (`git ls-files '*.exe'` is empty); `src/pages/OurGame.jsx` renders a static disabled/coming-soon button with zero broken `/CHAMsetup.exe` link.
- [ ] **AC-5 (`FE-03`):** `Pally_Complete/`, the 4 unused `*Forest.jsx` pages, and all 8 unreferenced assets are deleted with zero broken imports; `public/favicon.png` exists and `index.html:5` loads it without 404.
- [ ] **AC-6 (`FE-03`):** All active assets and folders in Section 2.5 use lowercase `kebab-case` (including verified case-change in Git index for `background.png` and `sponsor/`) and all importers render images without 404s.
- [ ] **AC-7 (`FE-03`):** `eslint.config.js` enforces `no-unused-vars` (`varsIgnorePattern: "^[A-Z_]"`, `argsIgnorePattern: "^_"`), and `npm ci`, `npm run lint`, and `npm run build` all pass with zero errors.
- [ ] **AC-8 (`FE-03`):** `.github/workflows/ci.yml` (`lint`, `build`, `Gitleaks`, `.env`/`.exe` tracked check) and `.github/dependabot.yml` are created and valid YAML.

---

## 5. Verification Commands

Run after `npm ci` (since `node_modules` is currently absent locally):

```powershell
# 1. Install dependencies & run lint + production bundle build
npm ci
npm run lint
npm run build

# 2. Verify no .env, .exe, Pally_Complete, or uppercase/space asset paths remain tracked in Git
git ls-files .env "*.exe" "Pally_Complete/*"
git ls-files "src/assets/*" | Select-String -Pattern "([A-Z]|\s|C\.H\.A\.M|sponser|misson|sent_us)"
```

**Manual Browser Verification (`qa-guardian` — `FE-01` & `FE-03`):**
1. Clear `localStorage` -> visit `/admin/users` -> confirm redirect to `/login`; login as Admin -> confirm safe redirect back to `/admin/users` (and verify Network tab did NOT fetch Admin chunks before login).
2. Seed `localStorage` with `{ role: "User" }` + dummy token -> visit `/admin` -> confirm `<ForbiddenPage />` (`403`) renders with home button and zero Admin chunk download.
3. Seed `localStorage` with `{ role: "Admin" }` + dummy token -> visit `/admin` and hard-refresh (`F5`) -> confirm spinner resolves into `AdminDashboard` without bouncing to `/login`.
4. Visit `/`, `/about`, `/our-project`, `/our-game`, `/sponsor`, `/login` -> confirm all renamed images + `/favicon.png` load (`200 OK`) and `/our-game` displays the static game button.

---

## 6. Risks & Locked Decisions

- **Locked Decisions (Approved 2026-12-12):**
  - Authenticated non-Admin users hitting `/admin/*` see a dedicated Vietnamese `403 Forbidden` page (`ForbiddenPage.jsx`), and `Login.jsx` safely restores `location.state?.from` (Open Redirect guarded).
  - `OurGame.jsx` keeps a static disabled/coming-soon game button (`CHAMsetup.exe` removed); post-merge `git filter-repo` cleanup will purge `.env` & `CHAMsetup.exe` from old Git history.
  - All 8 unused assets (~5.0 MB) are deleted; `public/favicon.png` replaces the broken `/img/logo.png` link in `index.html:5`.
  - `.github/workflows/ci.yml` and `.github/dependabot.yml` ship inside this `FE-03` PR.
- **[Major — History Rewrite Coordination]** Running `git filter-repo` post-merge rewrites commit SHAs and requires `git push --force` plus re-cloning/resetting any other local copies of `eco-web-client`.
- **[Minor — ESLint Sweep]** Exact count of unused-var fixes across `src/**/*.{js,jsx}` will be revealed once `npm ci && npm run lint` runs in the execution session.

---

## 7. Session Handoff Checklist

- [x] Owner reviewed all decisions and flipped `Status` from `DRAFT` to `APPROVED` (2026-12-12)
- [ ] Start a **fresh chat session** before invoking `implementer` (`Model: "inherit"`).
- [ ] Load ONLY this `APPROVED` Spec + files listed in `Allowed Files`.
