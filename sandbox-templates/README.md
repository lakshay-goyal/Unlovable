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

With `NODE_ENV=production` the worker uses the production aliases, otherwise the
`-dev` ones. `E2B_VITE_TEMPLATE` and `E2B_NEXT_TEMPLATE` override the alias.

## What generated code may change

The starter owns the build setup: `vite.config`, `next.config`,
`postcss.config`, `tsconfig*.json`, lockfiles, the scripts, and the version of
every package it declares. Generated code can only add packages. Before a
revision is saved, the worker also converts Tailwind v3 stylesheets to v4 and
adds imported packages that `package.json` does not list.

When you change a starter's major versions, update the versions stated in
`create-prompts.ts`; a test compares them.

## Preview check

A preview is healthy when `/` answers 2xx or 3xx. Vite answers 200 even for a
broken app, so Vite apps must also pass `checkCommand` (a throwaway `vite build`
plus a check that Tailwind ran). A failure is reported as "started with errors"
and its output goes to the automatic repair.
