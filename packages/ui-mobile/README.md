# Mobile UI components

`@repo/ui-mobile` — Shared React Native and NativeWind components and theme
values for the mobile client.

## Where to start

| Path              | Responsibility                                                   |
| ----------------- | ---------------------------------------------------------------- |
| `src/components/` | Native inputs, surfaces, navigation elements, and generation UI. |
| `src/theme.ts`    | Shared mobile color, spacing, and typography values.             |

Follow the [code organization rules](../../README.md#code-organization) when
adding folders, files, functions, or classes.

## Internal layout

Components are grouped under `primitives/`, `navigation/`, `layout/`, and
`generation/`. The package root continues to export the shared components.
