// Test helpers for the resumable SSE helper (spec 10 of feature 001-architecture-revamp).
// Test helpers for the resumable SSE helper (spec 10 of feature 001-architecture-revamp).
// Test helpers for the resumable SSE helper (spec 10 of feature 001-architecture-revamp).
// Test helpers for the resumable SSE helper (spec 10 of feature 001-architecture-revamp).
import { EventEmitter } from 'node:events';

import { InMemoryJobEventStream } from '../../../../durable-job-runtime/testing';

import type { PublishedStreamEvent } from '@repo/shared-types/durable-job-runtime/queue/job-queue-types';
import type { Request, Response } from 'express';

/** The express request the helper sees: only headers and the 'close' event matter. */
export class FakeSseRequest extends EventEmitter {
  constructor(private readonly headers: Record<string, string> = {}) {
    super();
  }

  header(name: string): string | undefined {
    return this.headers[name.toLowerCase()];
  }

  get(name: string): string | undefined {
    return this.header(name);
  }

  /** The browser tab closed or the network dropped. */
  simulateClientClose(): void {
    this.emit('close');
  }

  asExpressRequest(): Request {
    return this as unknown as Request;
  }
}

/** Records the status, headers and every string written, in order. */
export class FakeSseResponse extends EventEmitter {
  statusCode = 0;
  headersFlushed = false;
  ended = false;
  readonly headers = new Map<string, string>();
  readonly writes: string[] = [];

  status(code: number): this {
    this.statusCode = code;
    return this;
  }

  writeHead(code: number, headers?: Record<string, string>): this {
    this.statusCode = code;
    for (const [name, value] of Object.entries(headers ?? {})) this.setHeader(name, value);
    return this;
  }

  setHeader(name: string, value: string): this {
    this.headers.set(name.toLowerCase(), String(value));
    return this;
  }

  set(name: string, value: string): this {
    return this.setHeader(name, value);
  }

  header(name: string, value: string): this {
    return this.setHeader(name, value);
  }

  getHeader(name: string): string | undefined {
    return this.headers.get(name.toLowerCase());
  }

  flushHeaders(): void {
    this.headersFlushed = true;
    if (this.statusCode === 0) this.statusCode = 200;
  }

  write(chunk: string | Buffer): boolean {
    if (this.ended) throw new Error('write after end');
    this.writes.push(String(chunk));
    return true;
  }

  end(chunk?: string | Buffer): this {
    if (chunk !== undefined) this.writes.push(String(chunk));
    this.ended = true;
    return this;
  }

  get writableEnded(): boolean {
    return this.ended;
  }

  /** Everything written so far as one string, exactly as the client would read it. */
  text(): string {
    return this.writes.join('');
  }

  /** The `id:` values in the order they were written. */
  writtenIds(): string[] {
    return [...this.text().matchAll(/^id: (.+)$/gm)].map((match) => match[1] ?? '');
  }

  /** The parsed `data:` payloads in the order they were written. */
  writtenData(): unknown[] {
    return [...this.text().matchAll(/^data: (.+)$/gm)].map(
      (match) => JSON.parse(match[1] ?? '') as unknown
    );
  }

  asExpressResponse(): Response {
    return this as unknown as Response;
  }
}

/** A fake setInterval/clearInterval pair whose callbacks the test fires by hand. */
export class ManualIntervalTimers {
  readonly intervals: Array<{ callback: () => void; milliseconds: number; cleared: boolean }> = [];

  readonly setIntervalFunction = ((callback: () => void, milliseconds: number) => {
    const handle = { callback, milliseconds, cleared: false };
    this.intervals.push(handle);
    return handle;
  }) as unknown as typeof setInterval;

  readonly clearIntervalFunction = ((handle: { cleared: boolean } | undefined) => {
    if (handle) handle.cleared = true;
  }) as unknown as typeof clearInterval;

  /** Fire every interval that is still running (as if its period elapsed). */
  fireRunningIntervals(): void {
    for (const interval of this.intervals) {
      if (!interval.cleared) interval.callback();
    }
  }
}

/**
 * The in-memory event stream plus hooks to act in the middle of a catch-up read and to deliver
 * pub/sub messages that were never stored (ids out of order, already-sent ids).
 */
export class ControllableJobEventStream extends InMemoryJobEventStream {
  private readonly liveHandlers: Array<{
    channel: string;
    onMessage(message: PublishedStreamEvent<unknown>): void;
  }> = [];
  private actionBeforeNextRead: (() => Promise<void> | void) | null = null;
  private readError: Error | null = null;

  /** Runs once, inside the next readEventsAfter call, before it reads the stored events. */
  doBeforeNextRead(action: () => Promise<void> | void): void {
    this.actionBeforeNextRead = action;
  }

  /** Every readEventsAfter call rejects with this error (Redis down). */
  failReadsWith(error: Error): void {
    this.readError = error;
  }

  /** Publishes a pub/sub message on the channel without storing it in any stream. */
  deliverLiveMessage(channel: string, message: PublishedStreamEvent<{ type: string }>): void {
    for (const handler of this.liveHandlers) {
      if (handler.channel === channel) handler.onMessage(message);
    }
  }

  override async readEventsAfter<TEvent>(input: {
    streamKey: string;
    afterStreamId: string;
    maxCount: number;
  }) {
    if (this.readError) throw this.readError;
    const action = this.actionBeforeNextRead;
    this.actionBeforeNextRead = null;
    if (action) await action();
    return super.readEventsAfter<TEvent>(input);
  }

  override async subscribeToChannel<TEvent>(input: {
    channel: string;
    onMessage(message: PublishedStreamEvent<TEvent>): void;
  }): Promise<() => Promise<void>> {
    const handler = input;
    this.liveHandlers.push(handler);
    const unsubscribeStored = await super.subscribeToChannel(input);
    return async () => {
      const index = this.liveHandlers.indexOf(handler);
      if (index >= 0) this.liveHandlers.splice(index, 1);
      await unsubscribeStored();
    };
  }
}

/** Lets queued promise callbacks and timers-of-zero run until the condition holds. */
export async function waitUntil(condition: () => boolean, attempts = 200): Promise<void> {
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    if (condition()) return;
    await new Promise((resolve) => setImmediate(resolve));
  }
}
