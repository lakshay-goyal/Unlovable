// Turns raw Redis Stream replies into plain objects.
//
// Bun's RedisClient speaks RESP3, where `XREADGROUP` may come back as an object map instead of
// nested arrays, so one parser accepts both shapes. Used by the job consumer (re-exported from
// `redis-stream-job-consumer.ts` for its tests) and by the event stream reader. Built by spec 01.

// Turns raw Redis Stream replies into plain objects.
//
// Bun's RedisClient speaks RESP3, where `XREADGROUP` may come back as an object map instead of
// nested arrays, so one parser accepts both shapes. Used by the job consumer (re-exported from
// `redis-stream-job-consumer.ts` for its tests) and by the event stream reader. Built by spec 01.
// Turns raw Redis Stream replies into plain objects.
//
// Bun's RedisClient speaks RESP3, where `XREADGROUP` may come back as an object map instead of
// nested arrays, so one parser accepts both shapes. Used by the job consumer (re-exported from
// `redis-stream-job-consumer.ts` for its tests) and by the event stream reader. Built by spec 01.
// Turns raw Redis Stream replies into plain objects.
//
// Bun's RedisClient speaks RESP3, where `XREADGROUP` may come back as an object map instead of
// nested arrays, so one parser accepts both shapes. Used by the job consumer (re-exported from
// `redis-stream-job-consumer.ts` for its tests) and by the event stream reader. Built by spec 01.
import { parseJobEnvelope } from '@repo/validation-schemas';

import { JOB_ENVELOPE_FIELD_NAME } from './redis-stream-job-queue';

import type { JobEnvelope } from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';
import type { RawStreamEntry } from '@repo/shared-types/durable-job-runtime/queue/redis-stream-entry-parsers';

/**
 * Reads `XREADGROUP` / `XRANGE`-style replies: `null`, an array of `[streamKey, entries]` pairs,
 * or an object `{ [streamKey]: entries }`. Each entry is `[entryId, [name1, value1, …]]`.
 */
export function readStreamEntriesFromReply(reply: unknown): RawStreamEntry[] {
  if (reply === null || reply === undefined) return [];

  const entryLists: unknown[] = [];
  if (Array.isArray(reply)) {
    for (const streamAndEntries of reply) {
      if (Array.isArray(streamAndEntries)) entryLists.push(streamAndEntries[1]);
    }
  } else if (typeof reply === 'object') {
    entryLists.push(...Object.values(reply as Record<string, unknown>));
  }

  const entries: RawStreamEntry[] = [];
  for (const entryList of entryLists) {
    entries.push(...readEntryList(entryList));
  }
  return entries;
}

/** Reads the entries out of an `XAUTOCLAIM` reply: `[nextId, entries, deletedIds]`. */
export function readEntriesFromAutoClaimReply(reply: unknown): RawStreamEntry[] {
  if (!Array.isArray(reply)) return [];
  return readEntryList(reply[1]);
}

/** Returns the job envelope stored in an entry, or null when it is missing or malformed. */
export function readEnvelopeFromStreamEntry(entry: RawStreamEntry): JobEnvelope<unknown> | null {
  const envelopeJson = entry.fields[JOB_ENVELOPE_FIELD_NAME];
  if (envelopeJson === undefined) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(envelopeJson);
  } catch {
    return null;
  }
  // zod checks jobId, attempt, times, traceId and payload (see `jobEnvelopeSchema`).
  return parseJobEnvelope(parsed);
}

/** `[[entryId, [name, value, …]], …]` → entries. Entries without fields (deleted) are skipped. */
function readEntryList(entryList: unknown): RawStreamEntry[] {
  if (!Array.isArray(entryList)) return [];

  const entries: RawStreamEntry[] = [];
  for (const rawEntry of entryList) {
    if (!Array.isArray(rawEntry)) continue;
    const fields = readFieldList(rawEntry[1]);
    if (fields === null) continue;
    entries.push({ entryId: String(rawEntry[0]), fields });
  }
  return entries;
}

/** `[name1, value1, name2, value2]` (or an object map in RESP3) → `{ name1: value1, … }`. */
function readFieldList(fieldList: unknown): Record<string, string> | null {
  if (fieldList === null || typeof fieldList !== 'object') return null;

  const fields: Record<string, string> = {};
  if (!Array.isArray(fieldList)) {
    for (const [name, value] of Object.entries(fieldList)) fields[name] = String(value);
    return fields;
  }
  for (let index = 0; index + 1 < fieldList.length; index += 2) {
    fields[String(fieldList[index])] = String(fieldList[index + 1]);
  }
  return fields;
}
