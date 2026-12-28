/**
 * Makes generated stylesheets work with the starter's Tailwind v4 build. Models often write
 * Tailwind v3 files (`@tailwind base;` plus a tailwind.config.js); v4 reads neither by itself, so
 * the app renders without styles. Called by `starter-app-files.ts` before the revision commit.
 */
import { posix } from 'node:path';

const TAILWIND_IMPORT_PATTERN = /@import\s+(?:url\(\s*)?['"]tailwindcss['"/][^;]*;/;
const TAILWIND_V3_DIRECTIVE_PATTERN =
  /^[ \t]*@tailwind\s+(?:base|components|utilities)\s*;?[ \t]*$/gm;
const TAILWIND_CONFIG_DIRECTIVE_PATTERN = /@config\s+['"]/;
const TAILWIND_CONFIG_PATH_PATTERN = /^tailwind\.config\.[cm]?[jt]s$/;
const TAILWIND_IMPORT = '@import "tailwindcss";';
const BARE_HSL_PATTERN = /^[\d.]+(?:deg)?\s+[\d.]+%\s+[\d.]+%$/;
/** The shadcn colour variables; the model often defines them without making them Tailwind colours. */
const COLOR_TOKEN_NAMES = [
  'background',
  'foreground',
  'card',
  'card-foreground',
  'popover',
  'popover-foreground',
  'primary',
  'primary-foreground',
  'secondary',
  'secondary-foreground',
  'muted',
  'muted-foreground',
  'accent',
  'accent-foreground',
  'destructive',
  'destructive-foreground',
  'border',
  'input',
  'ring',
  'chart-1',
  'chart-2',
  'chart-3',
  'chart-4',
  'chart-5',
];
const ENTRY_STYLESHEET_PATHS = ['src/index.css', 'app/globals.css'];

/** Replaces the v3 directives with the one v4 import, unless the file already has that import. */
function replaceV3Directives(css: string): string {
  let hasImport = TAILWIND_IMPORT_PATTERN.test(css);
  return css.replace(TAILWIND_V3_DIRECTIVE_PATTERN, () => {
    if (hasImport) return '';
    hasImport = true;
    return TAILWIND_IMPORT;
  });
}

/** v4 loads a JavaScript config only when the stylesheet names it. */
function linkTailwindConfig(css: string, cssPath: string, configPath: string): string {
  if (TAILWIND_CONFIG_DIRECTIVE_PATTERN.test(css)) return css;
  const relativePath = posix.relative(posix.dirname(cssPath), configPath);
  const specifier = relativePath.startsWith('.') ? relativePath : `./${relativePath}`;
  return css.replace(
    TAILWIND_IMPORT_PATTERN,
    (importRule) => `${importRule}\n@config "${specifier}";`
  );
}

/**
 * `--border: 214 32% 91%` alone gives no `border-border` class: `@apply` of it fails the build and
 * `bg-primary` silently does nothing. Adds the missing `--color-*` theme entries.
 */
function mapColorTokens(css: string, tailwindConfig: string): string {
  const themeEntries: string[] = [];
  for (const name of COLOR_TOKEN_NAMES) {
    const value = css.match(new RegExp(`(?:^|[\\s{;])--${name}\\s*:\\s*([^;}]+)`))?.[1]?.trim();
    if (value === undefined) continue;
    const isMapped =
      new RegExp(`--color-${name}\\s*:`).test(css) || tailwindConfig.includes(`var(--${name})`);
    if (isMapped) continue;
    const color = BARE_HSL_PATTERN.test(value) ? `hsl(var(--${name}))` : `var(--${name})`;
    themeEntries.push(`  --color-${name}: ${color};`);
  }
  if (themeEntries.length === 0) return css;
  return `${css.trimEnd()}\n\n@theme inline {\n${themeEntries.join('\n')}\n}\n`;
}

/** Rewrites the stylesheets in `contentByPath` in place. */
export function adaptStylesheetsToTailwindV4(contentByPath: Map<string, string>): void {
  const paths = [...contentByPath.keys()];
  const configPath = paths.find((path) => TAILWIND_CONFIG_PATH_PATTERN.test(path));
  let isTailwindImported = false;

  for (const path of paths) {
    if (!path.endsWith('.css')) continue;
    let css = replaceV3Directives(contentByPath.get(path) ?? '');
    if (TAILWIND_IMPORT_PATTERN.test(css)) {
      isTailwindImported = true;
      if (configPath !== undefined) css = linkTailwindConfig(css, path, configPath);
      css = mapColorTokens(css, contentByPath.get(configPath ?? '') ?? '');
    }
    contentByPath.set(path, css);
  }
  if (isTailwindImported) return;

  // No stylesheet loads Tailwind at all: without this every utility class would do nothing.
  const entryPath = ENTRY_STYLESHEET_PATHS.find((path) => contentByPath.has(path));
  if (entryPath === undefined) return;
  const css = `${TAILWIND_IMPORT}\n${contentByPath.get(entryPath) ?? ''}`;
  contentByPath.set(
    entryPath,
    configPath === undefined ? css : linkTailwindConfig(css, entryPath, configPath)
  );
}
