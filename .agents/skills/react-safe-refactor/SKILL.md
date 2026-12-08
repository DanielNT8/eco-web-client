---
name: react-safe-refactor
description: >-
  Use when refactoring eco-web-client React 19 components/pages, migrating JS to TypeScript,
  reorganizing into Feature-Based Architecture, integrating openapi-fetch/TanStack Query/Turnstile,
  fixing Auth/AdminRoute bugs, or preparing Cloudflare Pages deployment.
---

# Safe Frontend Refactor (`eco-web-client` — React 19 + Vite 6 + TypeScript)

Follow this incremental Strangler workflow so the SPA stays deployable after every PR:

## Workflow
1. **Verify Spec Gate:** Confirm an `APPROVED` spec exists in `docs/specs/<slug>.md` with explicit `Allowed Files`.
2. **Load Conditional References:**
   - Read [references/coding-standards.md](./references/coding-standards.md) whenever editing `.jsx`/`.tsx`/`.ts` files, API clients, or auth logic.
   - Read [references/refactor-checklist.md](./references/refactor-checklist.md) when migrating feature slices or configuring Cloudflare Pages (`_redirects`, `_headers`, `functions/api/`).
3. **Lock UI Behavior:** Invoke `qa-guardian` to add Vitest + React Testing Library + MSW characterization tests before moving or typing components.
4. **Migrate One Vertical Slice at a Time:** Move one domain into `src/features/<domain>/{api,components,hooks,pages,types}`. Explain Frontend structural changes in Backend-friendly terms for the project owner.
5. **Verify & Audit:** Run `npm run lint && npm run build` (and `npm test` once Vitest is added); inspect Vite chunks and run `pr-reviewer`.
