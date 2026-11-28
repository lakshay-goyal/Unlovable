/**
 * Pulls the project file paths out of preview error output (Next.js / Vite), so a repair turn can
 * show those files first. Used by the repair processor (spec 07, R14).
 */
export const ERROR_FILE_PATH_PATTERN =
  /(?:\/home\/user\/app\/|\.\/)?((?:[\w@.-]+\/)*[\w@.-]+\.(?:tsx|ts|jsx|js|mjs|cjs|css|json))(?::\d+(?::\d+)?|\(\d+,\d+\))?/g;

function normaliseErrorPath(rawPath: string, appDirectory: string | null): string {
  let path = rawPath.replaceAll('\\', '/');
  if (appDirectory !== null) {
    const appDirectoryWithoutLeadingSlash = appDirectory.replace(/^\/+/, '');
    if (path.startsWith(`${appDirectoryWithoutLeadingSlash}/`)) {
      path = path.slice(appDirectoryWithoutLeadingSlash.length + 1);
    }
  }
  while (path.startsWith('./')) path = path.slice(2);
  return path;
}

/** Known project paths named in `errorText`, unique, in order of first mention. */
export function extractKnownFilePathsFromErrorText(input: {
  errorText: string;
  knownPaths: ReadonlySet<string>;
  appDirectory: string | null;
}): string[] {
  const foundPaths: string[] = [];
  for (const match of input.errorText.matchAll(ERROR_FILE_PATH_PATTERN)) {
    const path = normaliseErrorPath(match[1] ?? '', input.appDirectory);
    if (!input.knownPaths.has(path) || foundPaths.includes(path)) continue;
    foundPaths.push(path);
  }
  return foundPaths;
}
