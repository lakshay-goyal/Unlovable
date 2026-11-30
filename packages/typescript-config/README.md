# Shared TypeScript configuration

`@repo/typescript-config` — Reusable TypeScript compiler settings for Bun
services, Next.js applications, and shared React libraries.

## Where to start

| Path                 | Responsibility                                                    |
| -------------------- | ----------------------------------------------------------------- |
| `base.json`          | Common TypeScript compiler settings.                              |
| `bun-app.json`       | Compiler settings for Bun services and shared non-React packages. |
| `nextjs.json`        | Compiler settings for Next.js applications.                       |
| `react-library.json` | Compiler settings for shared React libraries.                     |

Follow the [code organization rules](../../README.md#code-organization) when
adding folders, files, functions, or classes.
