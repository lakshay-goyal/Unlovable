// Maps a file path to the editor language name shown in the web and mobile
// code viewers and written into snapshot `lang` attributes.

// A Map, not an object literal, so names like `constructor` are never found by accident.
const LANGUAGE_BY_FILE_EXTENSION = new Map<string, string>(
  Object.entries({
    ts: 'typescript',
    tsx: 'typescript',
    js: 'javascript',
    jsx: 'javascript',
    mjs: 'javascript',
    cjs: 'javascript',
    css: 'css',
    scss: 'scss',
    html: 'html',
    json: 'json',
    md: 'markdown',
    yml: 'yaml',
    yaml: 'yaml',
    svg: 'xml',
    sh: 'shell',
    py: 'python',
  })
);

/** Returns the language for a file path, or `plaintext` for unknown extensions. */
export function getLanguageFromFilePath(filePath: string): string {
  // Only the last path segment matters, so `src.v2/Dockerfile` has no extension.
  const fileName = filePath.split('/').pop() ?? '';
  const lastDotIndex = fileName.lastIndexOf('.');
  if (lastDotIndex === -1) {
    return 'plaintext';
  }
  const extension = fileName.slice(lastDotIndex + 1).toLowerCase();
  return LANGUAGE_BY_FILE_EXTENSION.get(extension) ?? 'plaintext';
}
