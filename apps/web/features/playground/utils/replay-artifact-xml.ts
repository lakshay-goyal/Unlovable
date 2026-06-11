export function splitArtifactXmlIntoReplayChunks(xml: string): string[] {
  const chunks: string[] = [];
  const actionRegex = /<boltAction\b[^>]*>\s*<!\[CDATA\[[\s\S]*?\]\]>\s*<\/boltAction>/g;
  const preambleMatch = /^[\s\S]*?(?=<boltAction\b)/.exec(xml);

  if (preambleMatch?.[0]) {
    chunks.push(preambleMatch[0]);
  }

  let match: RegExpExecArray | null;

  while ((match = actionRegex.exec(xml))) {
    chunks.push(match[0]);
  }

  if (!chunks.length && xml) {
    chunks.push(xml);
  }

  return chunks;
}
