/**
 * Finds npm packages the generated code imports but package.json does not declare. One missing
 * package (often `clsx`) breaks the whole preview. Called by `starter-app-files.ts`.
 */
import { isBuiltin } from 'node:module';

const SCRIPT_PATH_PATTERN = /\.[cm]?[jt]sx?$/;
const PACKAGE_NAME_PATTERN = /^(?:@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*$/;

/** `@scope/name/sub` → `@scope/name`; null for relative, alias, virtual and built-in imports. */
function packageNameFromSpecifier(specifier: string): string | null {
  if (isBuiltin(specifier)) return null;
  const segments = specifier.split('/');
  const name = specifier.startsWith('@') ? segments.slice(0, 2).join('/') : (segments[0] ?? '');
  return PACKAGE_NAME_PATTERN.test(name) ? name : null;
}

/** Runtime imports only: the transpiler drops type-only and unused ones. */
function readImportedSpecifiers(content: string): string[] {
  try {
    const transpiler = new Bun.Transpiler({ loader: 'tsx' });
    return transpiler.scanImports(content).map((entry) => entry.path);
  } catch {
    // A file that does not parse is reported by the preview check, with its real error.
    return [];
  }
}

export function findUndeclaredPackages(
  contentByPath: ReadonlyMap<string, string>,
  declaredPackages: ReadonlySet<string>
): string[] {
  const undeclared = new Set<string>();
  // `components/Button` is a project folder imported without its alias, not a package.
  const folderNames = new Set(
    [...contentByPath.keys()].flatMap((path) => path.split('/').slice(0, -1))
  );
  for (const [path, content] of contentByPath) {
    if (!SCRIPT_PATH_PATTERN.test(path)) continue;
    for (const specifier of readImportedSpecifiers(content)) {
      const name = packageNameFromSpecifier(specifier);
      if (name === null || declaredPackages.has(name) || folderNames.has(name)) continue;
      undeclared.add(name);
    }
  }
  return [...undeclared].sort();
}
