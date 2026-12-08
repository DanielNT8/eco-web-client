# Frontend User Flows Baseline — `eco-web-client`

> **Note:** Baseline synthesized from `src/App.jsx`, `src/contexts/AuthContext.jsx`, and `src/utils/*Api.js`. All backend errors arrive as English RFC 7807 `ProblemDetails` (`errorCode`) and are localized on the Frontend for end users.

## 1. Public & Informational Experience
- **Landing & Mission:** `HomePage`, `AboutUs`, `OurProject`, `OurFund`, `OurPartner`, `ForSchoolEducation`, `OurGame` (download links pointing to GitHub Releases / Cloudflare R2 instead of Git `CHAMsetup.exe`), `News`.
- **Forest Showcase:** `ForestDetail` (`/forest/:slug` and legacy slugs) backed by `src/data/forests.js` / future API.
- **Legal & Inquiries:** `PrivacyPolicy`, `TermsOfService`, `ContactUsPopup`, `BecomeSponsor`, `Sponsor` (protected with Cloudflare Turnstile).

## 2. Authentication & Unified Account (`src/features/auth/`)
- Login, Register, Google OAuth (`@react-oauth/google`), Email Verification (`VerifyEmail` + proper resend OTP endpoint), Forgot/Reset/Change Password.
- **Target Flow:** Single-flight 401 token refresh across all API calls via Cloudflare `/api/*` proxy using `HttpOnly; Secure; SameSite=Lax` cookies; access token kept in memory (never refresh tokens in `localStorage`).

## 3. Community, Events, Donations & Game Profile
- **Community & Events:** Filter/create posts with hashtags and nested comments; upload media via **Direct Signed Upload** straight to Cloudinary; register for events.
- **Donations & Game Top-Up:** Create PayOS checkout via `Modules.Payments`, handle return status, view transparent donation history, and display unified Unity *Chạm* player stats (`level`, `exp`, `eco_coin_balance`) on Web profile.
- **Planned AI Assistant:** Streaming SSE RAG chat widget with source citations and clean `AbortController` cancellation.

## 4. Admin Portal (`src/features/admin/`, Lazy-Loaded + `<AdminRoute>`)
- Strictly guarded by `<AdminRoute>` checking authenticated Admin role (`AdminDashboard`, `UserManagement`, `CSRManagement`, `FinancialReports`, `CustomerSupport`, `MessageDetail`, `Logs`).
- **Planned AI Copilot:** Read-only analytics summary panel inside Admin Portal.
