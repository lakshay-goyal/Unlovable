# Web

Next.js app for the Unlovable web experience.

## Commands

Run the development server:

```bash
bun run dev
```

Open [http://localhost:3001](http://localhost:3001) with your browser to see the result.

## Structure

```text
app/                    route segments and pages only
features/
  auth/                 auth UI and auth utilities
    components/
    utils/
  landing/              landing page prompt workflow
    components/
    types/
    utils/
  plan/                 plan display workflow
    components/
    types/
    utils/
shared/
  api/                  backend API helpers
  components/           app-wide layout components
```

The web app should call the backend service for persistence and must not import
`@repo/db` directly.

## Checks

```bash
bun run lint
bun run check-types
```

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js/) - your feedback and contributions are welcome!

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_source=github.com&utm_medium=referral&utm_campaign=turborepo-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/deployment) for more details.
