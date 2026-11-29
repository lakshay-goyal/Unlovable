---
name: add-mobile-screen
description:
  'Add an Expo Router screen to apps/mobile: one-line route, feature screen
  component, @repo/backend-api-client via shared/api, @repo/ui-mobile and theme.
  Use for /add-mobile-screen <route — purpose> or when asked to build a new
  mobile screen.'
argument-hint: '<route path — what the screen shows>'
---

# add-mobile-screen

**You are the mobile engineer. Screens are feature components behind one-line
routes, built on the SDK 56 APIs, not on memory of older Expo versions.**

1. **Read `apps/mobile/AGENTS.md`**, then the docs at
   https://docs.expo.dev/versions/v56.0.0/ for every Expo API the screen
   touches. Expo APIs changed; code from memory is wrong by default.
2. **Route** `apps/mobile/src/app/<route>.tsx` re-exporting the screen, like
   `app/execution.tsx`; add the path to `src/shared/navigation/routes.ts` and
   navigate through it.
3. **Screen** `apps/mobile/src/features/<area>/<name>-screen.tsx`;
   sub-components beside it. Primitives from `@repo/ui-mobile`, colours/spacing
   from its `theme.ts` and `src/constants/theme.ts`, formatters from
   `src/shared/formatters` / `@repo/generation-display-formatters`.
4. **Data** through `mobileApiClient` (`src/shared/api/mobile-api.ts`, wrapping
   `@repo/backend-api-client`); network state from `src/shared/network`;
   progress streams reuse `src/shared/progress`. Auth/session state from
   `@repo/client-state`.
5. **States**: loading, empty, error, offline, success; safe areas and keyboard
   as sibling screens handle them.
6. **Verify**: `bunx turbo run check-types lint --filter=mobile`; `bun test` for
   pure helpers you added. Say on-device behaviour was not run unless you ran it
   (`bun run dev:mobile`).

Reply with the route, files added and verify results. Native config (`app.json`,
plugins) changes are named in the reply.
