# Mobile

Expo SDK 56 app managed inside the Turborepo workspace.

## Get started

Run commands from the repository root.

```bash
bun install
bun run dev:mobile
```

The mobile dev command starts the backend with a device-reachable URL and passes
that URL to Expo. For Google/GitHub OAuth on a physical device, do not use a
`localhost` `BETTER_AUTH_URL`; the provider callback must point to the same
public backend URL that the phone can reach.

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

This command will move the starter code to the `app-example` directory and create a blank `app` directory where you can start developing.
