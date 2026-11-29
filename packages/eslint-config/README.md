# Shared ESLint configuration

`@repo/eslint-config` — Reusable ESLint rules for TypeScript, React, Next.js,
and backend workspaces.

## Where to start

| Path                | Responsibility                                           |
| ------------------- | -------------------------------------------------------- |
| `base.js`           | Shared safety, imports, TypeScript, and workspace rules. |
| `next.js`           | Next.js-specific rules.                                  |
| `react-internal.js` | Shared React and React Hooks rules.                      |

Use the [project naming guide](../../docs/naming-conventions.md) when adding
folders, files, functions, or classes.

## Setup and further details

All workspaces use this package. The root `eslint.config.mjs` also checks
scripts and configuration files, and adds the React and Next.js rules where
needed.

- `base`: JavaScript correctness, unused code, ordered imports, TypeScript type
  imports, unsafe type operations, promise handling, exhaustive switches, and
  declared Turborepo environment variables.
- `backend`: the base rules for server packages.
- `react-internal`: base rules plus React and Hooks checks.
- `next-js`: React rules plus Next.js Core Web Vitals checks.

TypeScript source uses project-service typed linting with the owning workspace's
`tsconfig.json`. Web tests use `packages/tests/tsconfig.web.json`. Standalone
TypeScript configuration and sandbox build scripts keep syntax rules without
requiring a TypeScript project. JavaScript config files never run typed rules.
Prettier's compatibility config is applied last in the shared presets. Bun test
matchers deliberately return `any` or `void`, so test files retain syntax checks
and unsafe member/call checks while allowing matcher arguments, matcher
assignments, and awaited `resolves`/`rejects`. Test doubles and in-memory
adapters may implement an async contract without an `await`.

Run from the repository root:

```sh
bun run lint          # All workspaces and repository scripts, zero warnings
bun run lint:fix      # Apply safe ESLint fixes
bun run format       # Format all supported files, including mobile and configs
bun run format:check # Check formatting without changing files
bun run check-types  # Type-check all workspaces
bun run check        # Lint, formatting, then type checks
bun run test         # Run the test suite
```

`bun install` installs the Husky pre-commit hook. It runs ESLint and Prettier on
staged files sequentially through lint-staged. CI runs the complete checks, so
changes outside the staged file list are also checked. Use `_` prefixes only for
intentionally unused bindings, and explain any necessary ESLint suppression.

Build output, native generated projects, dependency directories, and generated
declarations are excluded. The sandbox starter apps under
`sandbox-templates/starters/` are checked for syntax, imports, React, and
Next.js issues by the root lint run. Their own configs and TypeScript projects
remain available when deployed independently.

See [typed linting](https://typescript-eslint.io/getting-started/typed-linting/)
and [Prettier integration](https://prettier.io/docs/integrating-with-linters)
for background on the configuration.
