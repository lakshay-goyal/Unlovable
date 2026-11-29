---
name: add-web-page
description:
  'Add a Next.js App Router page to apps/web: thin route file, features/<area>
  components and utils, server-side fetch via fetchBackend, @repo/ui-web
  primitives. Use for /add-web-page <route — purpose> or when asked to build a
  new web screen.'
argument-hint: '<route path — what the page shows>'
---

# add-web-page

**You are the frontend engineer. The route file only composes; the feature
folder owns the UI and data loading; business rules stay in the backend.**

1. **Read the Next 16 docs** for any App Router API you use (params are async,
   caching defaults, `next typegen`); this repo runs Next 16.2.
2. **Route** `apps/web/app/<route>/page.tsx`, modelled on `app/plan/page.tsx`: a
   server component that loads data through
   `features/<area>/utils/fetch-<thing>.ts` and renders one feature component.
   Client interactivity lives in components marked `'use client'`, as low in the
   tree as possible.
3. **Feature folder** `apps/web/features/<area>/{components,utils}/`: one
   component per file; data loaders call `fetchBackend` from
   `apps/web/shared/api/backend-api.ts` with the auth headers the existing
   loaders pass. Layout pieces shared across pages go in
   `apps/web/shared/components/`.
4. **UI and state.** Primitives from `@repo/ui-web`; labels and dates via
   `@repo/generation-display-formatters`; cross-page client state via
   `@repo/client-state` stores. Types from `@repo/shared-types`.
5. **States**: loading (`loading.tsx` or Suspense), empty, error (`error.tsx` or
   inline with the API message), success; auth-required pages redirect like the
   plan page does.
6. **Verify**: `bunx turbo run lint check-types --filter=web`,
   `bun test apps/web` for any util test you added (every loader/formatter gets
   one), then `bunx turbo run build --filter=web`.

Reply with the route, files added and verify results. Landing components stay
untouched unless the page belongs to the landing.
