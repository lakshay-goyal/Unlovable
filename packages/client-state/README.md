# Client state

`@repo/client-state` — Zustand authentication and prompt-draft stores plus the
shared plan-event reducer for web and mobile.

## Where to start

| Path                                     | Responsibility                                                       |
| ---------------------------------------- | -------------------------------------------------------------------- |
| `src/auth-store.ts`                      | Stores the current client authentication state.                      |
| `src/prompt-draft-store.ts`              | Stores the in-progress generation prompt and selected build options. |
| `src/plan-stream/plan-stream-reducer.ts` | Reduces streamed plan events into a client view of plan progress.    |

Follow the [code organization rules](../../README.md#code-organization) when
adding folders, files, functions, or classes.

## Setup and further details

Client state shared by `apps/web` and `apps/mobile`. Platform-agnostic: no DOM,
no React Native imports. Types live in `@repo/shared-types/client-state/*`;
tests in `packages/tests/src/state-management/`.

## What lives here

| Export                                                                           | Kind                          | Used by                                       |
| -------------------------------------------------------------------------------- | ----------------------------- | --------------------------------------------- |
| `useAuthStore`, `useAuthStatus`, `useAuthUser`, `useAuthSession`, `useAuthError` | zustand store                 | web + mobile, every screen that gates on auth |
| `usePromptDraftStore`                                                            | zustand store, persisted      | web landing form, mobile home                 |
| `planStreamReducer`, `createPlanStreamState`, `isTerminalPlanStatus`             | pure reducer for `useReducer` | web plan page, mobile execution screen        |

## Rules

- **Cross-screen state goes in a store here.** Screen-local UI state (open
  panels, selected tab, a form's in-flight flag) stays in the component.
- **Stream event handling goes in a pure reducer here** when both apps consume
  the same event stream, so web and mobile cannot drift. The socket itself stays
  in the app (WebSocket and EventSource lifecycles differ per platform).
- **Platform storage is injected, never imported.** The prompt draft persists
  through `createPromptDraftStorage(getBackend)`; without a backend (React
  Native, SSR, blocked storage) it is in-memory only.
- Select single fields (`useStore((s) => s.field)`), never the whole store.

## Auth store

Each app owns one `AuthStateSync` component that feeds the store:

- Web: `authClient.useSession()` → `setAuthSnapshot`.
- Mobile: `authClient.getSession()` on mount and on app foreground. The current
  snapshot stays while the check runs; a failed check calls `setAuthError`,
  which keeps a known user signed in and only settles a still-pending check.

Sign-out calls `clearAuthState()` in a `finally`, so local state clears even
when the server call fails.

## Prompt draft store

Persisted under `landingDraftStorageKey` as the bare draft JSON (the format the
web landing page always wrote). Only `prompt`, `techStack` and `mode` persist.
`skipHydration` is on so the server render matches the first client render; the
web landing form calls `usePromptDraftStore.persist.rehydrate()` on mount.

## Plan stream reducer

```ts
const [state, dispatch] = useReducer(
  planStreamReducer,
  initialPlan,
  createPlanStreamState
);

dispatch({ type: 'plan_loaded', plan }); // from SSR / fetch / refresh
dispatch({ type: 'stream_event', event }); // each parsed PlanStreamEvent
dispatch({ type: 'error_message_set', message }); // socket-level failures
```

- Chunks keep their `chunkIndex` slot; out-of-order chunks never overwrite each
  other.
- Events after `completed`/`failed` are ignored.
- Reloading the same plan keeps streamed values the saved row does not have yet.
