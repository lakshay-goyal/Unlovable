# Mobile

Expo SDK 56 app managed inside the Turborepo workspace.

## Get started

Run commands from the repository root.

```bash
bun install
bun run dev --filter=mobile
```

Expo will show options for iOS, Android, web, Expo Go, and development builds.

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
