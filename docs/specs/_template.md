# Spec: <Short Feature or Refactor Title>

- **Slug:** `<kebab-case-slug>`
- **Status:** `DRAFT` <!-- Change to APPROVED only after explicit user approval -->
- **Owner / Author:** `architect`
- **Target Repo:** `eco-web-client` (React 19 + Vite 6 + TypeScript + Cloudflare Pages)
- **Related ADR / Debt ID:** `ADR-0001` / `FE-XX`
- **Escalated Model Tier:** `flash` *(default for CRUD/UI/lint/routine refactors)* | `inherit` / `pro` *(REQUIRED if ANY applies: (a) money/wallet/ledger/payments/auth/token/security; (b) cross-module/cross-repo/API-contract/DB-schema; (c) concurrency/transactions/idempotency; (d) ambiguous spec/design decisions; (e) > ~5 files; (f) `flash` failed once. Frontmatter cannot pin Neon/Carbon/Opus—select it in the chat menu and pass `Model: "inherit"`)*

## 1. Objective & Non-Goals
- **Objective:** Clear, verifiable UI/architecture outcome (with Backend-friendly explanation of structural changes).
- **Out of Scope (Non-Goals):** Explicitly list files/routes `implementer` must NOT touch.

## 2. Design, Contract & Security Plan
- **Feature Boundary:** `src/features/<domain>/...` (or `src/app/` / `functions/api/`)
- **Backend OpenAPI Dependency:** `eco-api` endpoint(s) & `ProblemDetails` `errorCode`s (or `None`)
- **Security & Perf Checks:** `<AdminRoute>` guard, `DOMPurify`, Turnstile, `React.lazy` / `LazyMotion`, Direct Signed Cloudinary Upload.

## 3. Allowed Files (Strict Scope for `implementer` & `qa-guardian`)
### Production Code (`implementer`)
- `src/...`

### Tests (`qa-guardian`)
- `src/**/*.test.tsx`

## 4. Acceptance Criteria
- [ ] Criterion 1
- [ ] Criterion 2
- [ ] `npm run lint`, typecheck, and `npm run build` pass cleanly

## 5. Verification Commands
```powershell
npm run lint
npm run build
```

## 6. Execution Handoff Checklist
- [ ] User reviewed and flipped `Status` to `APPROVED`
- [ ] Proceed directly in the current session loading this Spec + `Allowed Files` (use `/compact` only if context gets long, or open a new session only if workspace/SDK changed)
