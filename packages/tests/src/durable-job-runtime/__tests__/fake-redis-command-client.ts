// An in-memory stand-in for Redis, used by the spec 01 unit tests.
//
// It understands exactly the commands listed in the spec 01 command table and nothing else.
// Each command is one small method so a beginner can read what the real command does.
// Several "connections" share one `FakeRedisData`, just like several sockets share one server.

// An in-memory stand-in for Redis, used by the spec 01 unit tests.
//
// It understands exactly the commands listed in the spec 01 command table and nothing else.
// Each command is one small method so a beginner can read what the real command does.
// Several "connections" share one `FakeRedisData`, just like several sockets share one server.
// An in-memory stand-in for Redis, used by the spec 01 unit tests.
//
// It understands exactly the commands listed in the spec 01 command table and nothing else.
// Each command is one small method so a beginner can read what the real command does.
// Several "connections" share one `FakeRedisData`, just like several sockets share one server.
// An in-memory stand-in for Redis, used by the spec 01 unit tests.
//
// It understands exactly the commands listed in the spec 01 command table and nothing else.
// Each command is one small method so a beginner can read what the real command does.
// Several "connections" share one `FakeRedisData`, just like several sockets share one server.
import type {
  Clock,
  RedisCommandClient,
} from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';

export type FakeStreamEntry = { entryId: string; fields: Record<string, string> };
export type FakePendingEntry = { entryId: string; consumer: string; deliveredAtMs: number };

type FakeConsumerGroup = {
  lastDeliveredSequence: number;
  pending: Map<string, { consumer: string; deliveredAtMs: number }>;
};

type FakeStoredString = { value: string; expiresAtMs: number | null };

// Same text as the spec's command table. Real Redis runs the Lua; the fake recognises the text.
const RELEASE_LOCK_SCRIPT_TEXT =
  "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end";
const EXTEND_LOCK_SCRIPT_TEXT =
  "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('pexpire', KEYS[1], ARGV[2]) else return 0 end";

/** Everything the fake server remembers. Shared by every connection made from one fake. */
export class FakeRedisData {
  strings = new Map<string, FakeStoredString>();
  streams = new Map<string, FakeStreamEntry[]>();
  groups = new Map<string, FakeConsumerGroup>(); // key: `${stream} ${group}`
  published: { channel: string; message: string }[] = [];
  expiresInSeconds = new Map<string, number>();
  nextEntrySequence = 1;
  commandFailures: { command: string; error: Error }[] = [];
  commandsSent: string[] = [];
}

export class FakeRedisCommandClient implements RedisCommandClient {
  isClosed = false;

  constructor(
    private readonly clock: Clock,
    readonly data: FakeRedisData = new FakeRedisData()
  ) {}

  /** A second connection to the same fake server (the consumer opens one per loop). */
  newConnection(): FakeRedisCommandClient {
    return new FakeRedisCommandClient(this.clock, this.data);
  }

  close(): void {
    this.isClosed = true;
  }

  /** The next time `command` is sent, it throws `error` instead of running. */
  failNextCommand(command: string, error: Error): void {
    this.data.commandFailures.push({ command: command.toUpperCase(), error });
  }

  get published(): { channel: string; message: string }[] {
    return this.data.published;
  }

  get expiresInSeconds(): Map<string, number> {
    return this.data.expiresInSeconds;
  }

  streamEntries(stream: string): FakeStreamEntry[] {
    return [...(this.data.streams.get(stream) ?? [])];
  }

  pendingEntries(stream: string, group: string): FakePendingEntry[] {
    const consumerGroup = this.data.groups.get(`${stream} ${group}`);
    if (!consumerGroup) return [];
    return [...consumerGroup.pending.entries()].map(([entryId, pending]) => ({
      entryId,
      consumer: pending.consumer,
      deliveredAtMs: pending.deliveredAtMs,
    }));
  }

  /** The value of a plain string key, or null when it is missing or expired. */
  readString(key: string): string | null {
    return this.getLiveString(key)?.value ?? null;
  }

  async send(command: string, args: string[]): Promise<unknown> {
    const upperCommand = command.toUpperCase();
    if (this.isClosed) {
      throw new Error(`FakeRedisCommandClient connection is closed (tried ${upperCommand}).`);
    }
    for (const arg of args) {
      if (typeof arg !== 'string') {
        throw new Error(
          `FakeRedisCommandClient: every argument must be a string (${upperCommand}).`
        );
      }
    }
    this.data.commandsSent.push(upperCommand);

    const failureIndex = this.data.commandFailures.findIndex((f) => f.command === upperCommand);
    if (failureIndex !== -1) {
      const [failure] = this.data.commandFailures.splice(failureIndex, 1);
      throw failure!.error;
    }

    switch (upperCommand) {
      case 'PING':
        return 'PONG';
      case 'SET':
        return this.set(args);
      case 'GET':
        return this.readString(args[0]!);
      case 'DEL':
        return this.del(args);
      case 'EXPIRE':
        return this.expire(args);
      case 'PUBLISH':
        return this.publish(args);
      case 'XADD':
        return this.xadd(args);
      case 'XGROUP':
        return this.xgroup(args);
      case 'XREADGROUP':
        return this.xreadgroup(args);
      case 'XCLAIM':
        return this.xclaim(args);
      case 'XAUTOCLAIM':
        return this.xautoclaim(args);
      case 'XACK':
        return this.xack(args);
      case 'XDEL':
        return this.xdel(args);
      case 'XRANGE':
        return this.xrange(args);
      case 'EVAL':
        return this.evalScript(args);
      default:
        throw new Error(`FakeRedisCommandClient does not support ${upperCommand}.`);
    }
  }

  // ---- strings -------------------------------------------------------------------------------

  private nowMs(): number {
    return this.clock.now().getTime();
  }

  private getLiveString(key: string): FakeStoredString | null {
    const stored = this.data.strings.get(key);
    if (!stored) return null;
    if (stored.expiresAtMs !== null && stored.expiresAtMs <= this.nowMs()) {
      this.data.strings.delete(key);
      return null;
    }
    return stored;
  }

  /** SET key value [NX] [EX seconds | PX milliseconds] → "OK", or null when NX and the key exists. */
  private set(args: string[]): string | null {
    const [key, value, ...options] = args as [string, string, ...string[]];
    let onlyIfMissing = false;
    let expiresAtMs: number | null = null;
    for (let index = 0; index < options.length; index += 1) {
      const option = options[index]!.toUpperCase();
      if (option === 'NX') onlyIfMissing = true;
      if (option === 'EX') expiresAtMs = this.nowMs() + Number(options[index + 1]) * 1000;
      if (option === 'PX') expiresAtMs = this.nowMs() + Number(options[index + 1]);
    }
    if (onlyIfMissing && this.getLiveString(key)) return null;
    this.data.strings.set(key, { value, expiresAtMs });
    return 'OK';
  }

  /** DEL key [key …] → how many keys existed. */
  private del(keys: string[]): number {
    let removed = 0;
    for (const key of keys) {
      if (this.getLiveString(key)) removed += 1;
      this.data.strings.delete(key);
      if (this.data.streams.delete(key)) removed += 1;
    }
    return removed;
  }

  /** EXPIRE key seconds → 1. The fake only remembers the number. */
  private expire(args: string[]): number {
    this.data.expiresInSeconds.set(args[0]!, Number(args[1]));
    return 1;
  }

  /** PUBLISH channel message → number of receivers (always 0 here). */
  private publish(args: string[]): number {
    this.data.published.push({ channel: args[0]!, message: args[1]! });
    return 0;
  }

  // ---- streams -------------------------------------------------------------------------------

  private streamFor(key: string): FakeStreamEntry[] {
    const existing = this.data.streams.get(key);
    if (existing) return existing;
    const created: FakeStreamEntry[] = [];
    this.data.streams.set(key, created);
    return created;
  }

  private groupFor(stream: string, group: string): FakeConsumerGroup {
    const consumerGroup = this.data.groups.get(`${stream} ${group}`);
    if (!consumerGroup) {
      throw new Error(`NOGROUP No such key '${stream}' or consumer group '${group}'`);
    }
    return consumerGroup;
  }

  /** XADD stream [MAXLEN ~ n] * field value [field value …] → the new entry id "<n>-0". */
  private xadd(args: string[]): string {
    const [stream, ...rest] = args as [string, ...string[]];
    let index = 0;
    let maximumLength: number | null = null;
    if (rest[index]?.toUpperCase() === 'MAXLEN') {
      index += 1;
      if (rest[index] === '~' || rest[index] === '=') index += 1;
      maximumLength = Number(rest[index]);
      index += 1;
    }
    if (rest[index] !== '*') {
      throw new Error('FakeRedisCommandClient only supports XADD with an automatic id (*).');
    }
    index += 1;
    const fields: Record<string, string> = {};
    for (; index < rest.length; index += 2) {
      fields[rest[index]!] = rest[index + 1]!;
    }
    const entryId = `${this.data.nextEntrySequence}-0`;
    this.data.nextEntrySequence += 1;
    const entries = this.streamFor(stream);
    entries.push({ entryId, fields });
    if (maximumLength !== null && entries.length > maximumLength) {
      entries.splice(0, entries.length - maximumLength);
    }
    return entryId;
  }

  /** XGROUP CREATE stream group 0 MKSTREAM → "OK", or a BUSYGROUP error when it exists. */
  private xgroup(args: string[]): string {
    const [subcommand, stream, group] = args as [string, string, string];
    if (subcommand.toUpperCase() !== 'CREATE') {
      throw new Error(`FakeRedisCommandClient does not support XGROUP ${subcommand}.`);
    }
    const key = `${stream} ${group}`;
    if (this.data.groups.has(key)) {
      throw new Error('BUSYGROUP Consumer Group name already exists');
    }
    this.streamFor(stream);
    this.data.groups.set(key, { lastDeliveredSequence: 0, pending: new Map() });
    return 'OK';
  }

  /**
   * XREADGROUP GROUP group worker COUNT n BLOCK ms STREAMS stream >
   * → [[stream, [[entryId, [field, value, …]], …]]], or null when nothing new arrived.
   */
  private async xreadgroup(args: string[]): Promise<unknown> {
    const group = args[1]!;
    const worker = args[2]!;
    const count = Number(args[args.indexOf('COUNT') + 1] ?? '1');
    const stream = args[args.indexOf('STREAMS') + 1]!;
    const consumerGroup = this.groupFor(stream, group);

    const newEntries = this.streamFor(stream)
      .filter((entry) => sequenceOf(entry.entryId) > consumerGroup.lastDeliveredSequence)
      .slice(0, count);

    if (newEntries.length === 0) {
      // A real BLOCK waits up to its timeout for new entries. The fake does not wait on the wall
      // clock: it gives every other loop (and the test) one event-loop turn, then reports
      // "nothing arrived".
      await letOtherLoopsRun();
      return null;
    }

    for (const entry of newEntries) {
      consumerGroup.lastDeliveredSequence = sequenceOf(entry.entryId);
      consumerGroup.pending.set(entry.entryId, { consumer: worker, deliveredAtMs: this.nowMs() });
    }
    return [[stream, newEntries.map(toReplyEntry)]];
  }

  /** XCLAIM stream group worker minIdleMs id [id …] JUSTID → the ids now owned by worker. */
  private xclaim(args: string[]): string[] {
    const [stream, group, worker, minimumIdle, ...rest] = args as [
      string,
      string,
      string,
      string,
      ...string[],
    ];
    const consumerGroup = this.groupFor(stream, group);
    const entryIds = rest.filter((value) => value.toUpperCase() !== 'JUSTID');
    const claimed: string[] = [];
    for (const entryId of entryIds) {
      const pending = consumerGroup.pending.get(entryId);
      if (!pending) continue;
      if (this.nowMs() - pending.deliveredAtMs < Number(minimumIdle)) continue;
      consumerGroup.pending.set(entryId, { consumer: worker, deliveredAtMs: this.nowMs() });
      claimed.push(entryId);
    }
    return claimed;
  }

  /**
   * XAUTOCLAIM stream group worker minIdleMs start COUNT n
   * → [nextId, [[entryId, fields], …], [deletedId, …]] (Redis 7 shape).
   */
  private xautoclaim(args: string[]): unknown {
    const [stream, group, worker, minimumIdle] = args as [string, string, string, string];
    const count = Number(args[args.indexOf('COUNT') + 1] ?? '100');
    const consumerGroup = this.groupFor(stream, group);
    const entries = this.streamFor(stream);
    const claimedEntries: FakeStreamEntry[] = [];
    const deletedIds: string[] = [];

    const idlePending = [...consumerGroup.pending.entries()]
      .filter(([, pending]) => this.nowMs() - pending.deliveredAtMs >= Number(minimumIdle))
      .sort(([a], [b]) => sequenceOf(a) - sequenceOf(b))
      .slice(0, count);

    for (const [entryId] of idlePending) {
      const entry = entries.find((candidate) => candidate.entryId === entryId);
      if (!entry) {
        consumerGroup.pending.delete(entryId);
        deletedIds.push(entryId);
        continue;
      }
      consumerGroup.pending.set(entryId, { consumer: worker, deliveredAtMs: this.nowMs() });
      claimedEntries.push(entry);
    }
    return ['0-0', claimedEntries.map(toReplyEntry), deletedIds];
  }

  /** XACK stream group id [id …] → how many ids were pending. */
  private xack(args: string[]): number {
    const [stream, group, ...entryIds] = args as [string, string, ...string[]];
    const consumerGroup = this.groupFor(stream, group);
    let acknowledged = 0;
    for (const entryId of entryIds) {
      if (consumerGroup.pending.delete(entryId)) acknowledged += 1;
    }
    return acknowledged;
  }

  /** XDEL stream id [id …] → how many entries were removed. */
  private xdel(args: string[]): number {
    const [stream, ...entryIds] = args as [string, ...string[]];
    const entries = this.streamFor(stream);
    let removed = 0;
    for (const entryId of entryIds) {
      const index = entries.findIndex((entry) => entry.entryId === entryId);
      if (index !== -1) {
        entries.splice(index, 1);
        removed += 1;
      }
    }
    return removed;
  }

  /** XRANGE stream start end [COUNT n]; start may be "-", "<id>" or "(<id>" (exclusive). */
  private xrange(args: string[]): unknown {
    const [stream, start, end] = args as [string, string, string];
    const countIndex = args.findIndex((value) => value.toUpperCase() === 'COUNT');
    const count = countIndex === -1 ? Number.POSITIVE_INFINITY : Number(args[countIndex + 1]);
    if (end !== '+') {
      throw new Error('FakeRedisCommandClient only supports XRANGE … + (open end).');
    }
    const entries = this.data.streams.get(stream) ?? [];
    const matching = entries.filter((entry) => {
      if (start === '-') return true;
      if (start.startsWith('(')) return sequenceOf(entry.entryId) > sequenceOf(start.slice(1));
      return sequenceOf(entry.entryId) >= sequenceOf(start);
    });
    return matching.slice(0, count).map(toReplyEntry);
  }

  // ---- scripts -------------------------------------------------------------------------------

  /** EVAL script 1 key token [ttlMs]: only the two lock scripts from the spec are understood. */
  private evalScript(args: string[]): number {
    const [script, , key, token, ttlMs] = args as [string, string, string, string, string?];
    const stored = this.getLiveString(key);
    const ownsLock = stored !== null && stored.value === token;
    if (script === RELEASE_LOCK_SCRIPT_TEXT) {
      if (!ownsLock) return 0;
      this.data.strings.delete(key);
      return 1;
    }
    if (script === EXTEND_LOCK_SCRIPT_TEXT) {
      if (!ownsLock) return 0;
      stored.expiresAtMs = this.nowMs() + Number(ttlMs);
      return 1;
    }
    throw new Error('FakeRedisCommandClient does not support this EVAL script.');
  }
}

function sequenceOf(entryId: string): number {
  return Number(entryId.split('-')[0]);
}

function toReplyEntry(entry: FakeStreamEntry): [string, string[]] {
  const flatFields: string[] = [];
  for (const [name, value] of Object.entries(entry.fields)) {
    flatFields.push(name, value);
  }
  return [entry.entryId, flatFields];
}

/**
 * Gives every other pending callback one event-loop turn (`setImmediate`), without waiting on
 * the wall clock. New tests use this, or a consumer-visible condition, instead of a real pause.
 */
function letOtherLoopsRun(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

/**
 * A real wall-clock wait. Kept only for the frozen spec 01 consumer tests: TP07 ("a slow job
 * keeps its lease alive") needs real time to pass so the consumer's default `setInterval` lease
 * timer can fire. New tests must not use it; inject `sleep`, `clock` and `leaseTimers` instead.
 */
export function waitRealMilliseconds(milliseconds: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, milliseconds));
}
