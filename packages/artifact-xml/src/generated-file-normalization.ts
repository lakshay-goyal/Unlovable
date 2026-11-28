// Path and content clean-up for files the model writes, shared by the Bolt
// parser and the edits parser so both produce identical paths and contents
// (spec 03 hashes the contents, so they must be stable).

/** Turns `.\src\App.tsx` and `./src/App.tsx` into `src/App.tsx`. */
export function normalizeGeneratedFilePath(path: string): string {
  let normalizedPath = path.replaceAll('\\', '/');
  while (normalizedPath.startsWith('./')) {
    normalizedPath = normalizedPath.slice(2);
  }
  return normalizedPath;
}

/** Drops one leading newline, trims trailing whitespace and ends with exactly one newline. */
export function normalizeGeneratedFileContent(content: string): string {
  const withoutLeadingNewline = content.startsWith('\n') ? content.slice(1) : content;
  return `${withoutLeadingNewline.trimEnd()}\n`;
}
