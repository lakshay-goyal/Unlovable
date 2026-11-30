# Shared ESLint configuration

`@repo/eslint-config` — Reusable ESLint rules for TypeScript, React, Next.js,
and backend workspaces.

## Where to start

| Path                | Responsibility                                           |
| ------------------- | -------------------------------------------------------- |
| `base.js`           | Shared safety, imports, TypeScript, and workspace rules. |
| `next.js`           | Next.js-specific rules.                                  |
| `react-internal.js` | Shared React and React Hooks rules.                      |

Follow the [code organization rules](../../README.md#code-organization) when
adding folders, files, functions, or classes.

## Setup and further details

All workspaces use this package. The root `eslint.config.mjs` also checks
scripts and configuration files, and adds the React and Next.js rules where
needed.

- `base`: JavaScript correctness, unused code, ordered imports, TypeScript type
  imports, unsafe type operations, promise handling, exhaustive switches, and
  declared Turborepo environment variables.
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
bun run lint          # ESLint and Knip across the repository, zero warnings
bun run lint:dead-code # Unused files, exports, types, and dependencies
bun run lint:fix      # Apply safe ESLint fixes
bun run format       # Format all supported files, including mobile and configs
bun run format:check # Check formatting without changing files
bun run check-types  # Type-check all workspaces
bun run check        # Lint, formatting, then type checks
bun run test         # Run the test suite
```

`bun install` installs the Husky pre-commit hook. It runs ESLint and Prettier on
staged files sequentially through lint-staged, then Knip across the repository.
CI runs the complete checks, so changes outside the staged file list are also
checked. Use `_` prefixes only for intentionally unused bindings, and explain
any necessary ESLint suppression.

Build output, native generated projects, dependency directories, and generated
declarations are excluded. The sandbox starter apps under
`sandbox-templates/starters/` are checked for syntax, imports, React, and
Next.js issues by the root lint run. Their own configs and TypeScript projects
remain available when deployed independently.

See [typed linting](https://typescript-eslint.io/getting-started/typed-linting/)
and [Prettier integration](https://prettier.io/docs/integrating-with-linters)
for background on the configuration.

## Dead code checks

[Knip](https://knip.dev/) follows imports across every app and package,
including exports from private package entry points. `knip.json` registers the
sandbox build scripts and the mobile configuration files. Metro is parsed as
source rather than executed because its NativeWind setup needs the mobile
working directory. Expo and Next.js route discovery remains enabled.

Sandbox starter sources are copied into generated applications at runtime; their
preinstalled components and dependencies are intentional template inputs and are
excluded from Knip. ESLint still checks those sources. The shared Next.js
TypeScript config names the consuming app's `next` plugin, so that one
unresolved reference is allowed. Schema/type equality assertions are marked
`@public` to retain their compile-time validation.

Use `bun run lint:dead-code` after changing imports or package dependencies.
Remove dead declarations, or make locally used declarations private by removing
`export`. Add an entry point only when a framework or script actually loads it;
do not add blanket ignores to silence findings. Shared TypeScript settings and
the mobile app also reject unused locals and parameters during type checks.
