# Authentication

`@repo/auth` — Better Auth server configuration and browser, Next.js, and Expo
session clients.

## Where to start

| Path          | Responsibility                                               |
| ------------- | ------------------------------------------------------------ |
| `src/server/` | Authentication server configuration and Next.js integration. |
| `src/client/` | Browser and Expo session clients.                            |

Use the [project naming guide](../../docs/naming-conventions.md) when adding
folders, files, functions, or classes.

## Setup and further details

Shared Better Auth package for the monorepo.

## Exports

- `@repo/auth/server` - Better Auth server instance and server helpers.
- `@repo/auth/next` - Next.js route handlers for `/api/auth/[...all]`.
- `@repo/auth/client` - React/web auth client.
- `@repo/auth/expo` - Expo auth client factory.

## Environment

Set these in the app that hosts the auth API:

```env
DATABASE_URL="postgres://..."
BETTER_AUTH_SECRET="replace-with-a-long-random-secret"
BETTER_AUTH_URL="http://localhost:3001"
BETTER_AUTH_TRUSTED_ORIGINS="http://localhost:3001,unlovable://"
BETTER_AUTH_JWT_ISSUER="http://localhost:3001"
BETTER_AUTH_JWT_AUDIENCE="unlovable"
EXPO_PUBLIC_AUTH_SCHEME="unlovable"
GOOGLE_CLIENT_ID="..."
GOOGLE_CLIENT_SECRET="..."
GITHUB_CLIENT_ID="..."
GITHUB_CLIENT_SECRET="..."
```

For Expo, call `createExpoAuthClient` from `@repo/auth/expo` with the hosted API
base URL, your app scheme, and `expo-secure-store`.

OAuth callback URLs should point at the app hosting Better Auth:

```text
http://localhost:3001/api/auth/callback/google
http://localhost:3001/api/auth/callback/github
```

When testing Google OAuth from a physical phone, use the public backend URL from
ngrok instead of localhost:

```text
https://your-ngrok-domain.ngrok-free.app/api/auth/callback/google
```
