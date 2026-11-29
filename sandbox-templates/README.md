# Unlovable E2B Preview Templates

This directory defines the E2B sandbox templates used by the code generation
worker to preview generated React and Next.js apps.

## Templates

- `unlovable-vite-dev` / `unlovable-vite` for `reactjs` generations.
- `unlovable-next-dev` / `unlovable-next` for `nextjs` generations.

Each template copies a starter app into `/home/user/app` and installs with Bun
inside the E2B Bun image so common dependencies are already downloaded before
generated files are synced into the sandbox.

## Build Scripts

Run these from the repo root:

```bash
bun run e2b:build:dev
bun run e2b:build:prod
bun run e2b:build:vite:dev
bun run e2b:build:next:dev
```

The build scripts load `E2B_API_KEY` from the repo root `.env`.

## Runtime

The code generation worker selects a template from `techStack`:

- `reactjs` uses Vite on port `3000`.
- `nextjs` uses Next.js on port `3000`.
- `react-native` is code-only for now.
