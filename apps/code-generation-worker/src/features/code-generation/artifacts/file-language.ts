export function getLanguageFromPath(filePath: string) {
  const ext = filePath.split('.').pop()?.toLowerCase() || '';
  const langMap: Record<string, string> = {
    css: 'css',
    html: 'html',
    js: 'javascript',
    jsx: 'javascript',
    json: 'json',
    md: 'markdown',
    py: 'python',
    sh: 'shell',
    ts: 'typescript',
    tsx: 'typescript',
  };

  return langMap[ext] || 'plaintext';
}
