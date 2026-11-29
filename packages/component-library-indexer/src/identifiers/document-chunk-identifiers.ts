import { createHash } from 'node:crypto';

/**
 * Build a deterministic UUID (RFC-4122 v5-style, SHA-1 namespaced) from a seed
 * string. Same seed → same id, so re-ingesting the same chunk upserts in place
 * instead of creating duplicates. Qdrant accepts UUID strings as point ids.
 */
export function createDeterministicChunkId(seed: string): string {
  const hash = createHash('sha1').update(seed).digest();
  const bytes = Buffer.from(hash.subarray(0, 16));

  // Set version (5) and RFC-4122 variant bits.
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;

  const hex = bytes.toString('hex');
  return (
    `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-` +
    `${hex.slice(16, 20)}-${hex.slice(20, 32)}`
  );
}

/**
 * Normalize a folder name into a safe Qdrant collection segment:
 * lowercase, non-alphanumerics → underscore, collapsed and trimmed.
 */
export function normalizeCollectionSegment(name: string): string {
  return name
    .trim()
    .replace(/([a-z0-9])([A-Z])/g, '$1_$2') // split camelCase boundaries
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/_+/g, '_')
    .replace(/^_|_$/g, '');
}
