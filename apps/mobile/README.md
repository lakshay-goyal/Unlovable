# Mobile application

`mobile` — Expo client for authentication, generation prompts, streamed plans,
and sandbox previews.

## Where to start

| Path            | Responsibility                                                             |
| --------------- | -------------------------------------------------------------------------- |
| `src/app/`      | Expo Router screens and layouts; route names are application URLs.         |
| `src/features/` | Authentication, planning, and project preview behavior grouped by feature. |
| `src/shared/`   | Shared API access, persistent stream metadata, progress, and UI.           |
| `scripts/`      | Device development, network discovery, and local backend setup.            |

Follow the [code organization rules](../../README.md#code-organization) when
adding folders, files, functions, or classes.

## Setup and further details

Expo SDK 56 app managed inside the Turborepo workspace.

## Get started

Run commands from the repository root.

```bash
bun install
cp packages/utils/src/env/examples/.env.MobileApp.example apps/mobile/.env
cp packages/utils/src/env/examples/.env.MobileLocal.example apps/mobile/.env.local
bun run dev
```

## Environment

Mobile loads `apps/mobile/.env` and `.env.local`. Copy the templates from
`packages/utils/src/env/examples/` as shown above and adjust for your workflow.

| Workflow                               | `MOBILE_START_BACKEND` | `EXPO_PUBLIC_AUTH_URL`          |
| -------------------------------------- | ---------------------- | ------------------------------- |
| Docker (`docker compose up`)           | `0`                    | `http://localhost:3002`         |
| Full local stack (`bun run dev:local`) | `0`                    | `http://localhost:3002`         |
| Mobile-only (`bun run dev:mobile`)     | `1`                    | leave empty for LAN auto-detect |

With Docker, start the backend stack first, then run:

```bash
bun run dev:mobile
```

The root `bun run dev` command starts ngrok, backend, web, docs, and mobile. For
Google/GitHub OAuth on a physical device, set `MOBILE_USE_NGROK=1` and
`MOBILE_EXPO_TUNNEL=1` (or run `bun run dev:mobile:tunnel`) instead of using a
`localhost` auth URL.

## Scripts

```bash
bun run lint --filter=mobile
bun run check-types --filter=mobile
bun run build --filter=mobile
```

Edit routes in `src/app`. This project uses Expo Router file-based routing.

## Get a fresh project

When you're ready, run:

```bash
bun run reset-project
```

This command will move the starter code to the `app-example` directory and
create a blank `app` directory where you can start developing.

## Internal layout

Home routes delegate to `src/features/home/`, with sidebar, profile, and
project-list components in its `components/` folder. Generation progress events
live in `src/features/code-generation/hooks/`; generated-file rendering lives in
that feature’s `components/` folder.
