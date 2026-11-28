/** Marker inside a scripted body: the stream waits here until the test calls releasePause(). */
export const PAUSE_STREAM = Symbol('pause-stream');

/** Marker inside a scripted body: the connection breaks here (not caused by our abort). */
export const BREAK_CONNECTION = Symbol('break-connection');

export type ScriptedBodyPart = string | Uint8Array | typeof PAUSE_STREAM | typeof BREAK_CONNECTION;

export type ScriptedResponse =
  | { kind: 'stream'; status?: number; bodyParts: ScriptedBodyPart[] }
  | { kind: 'text'; status: number; bodyText: string }
  | { kind: 'network_error'; message: string };

/** The abort signal fetch receives; it carries the reason passed to abort(). */
type RequestAbortSignal = EventTarget & { readonly aborted: boolean; readonly reason: unknown };

export type RecordedRequest = {
  url: string;
  method: string | undefined;
  headers: Record<string, string>;
  body: Record<string, unknown>;
};

type ScriptedFetchOptions = {
  /** Called right before each body part is handed to the reader (used to move a fake clock). */
  beforeEachBodyPart?: () => void;
};

/**
 * A fetch replacement that answers each call with the next scripted response. Stream bodies are
 * pulled one part at a time (highWaterMark 0), so a pause means the client has processed every
 * earlier part and is waiting for more bytes. The body stream errors with the abort reason when
 * the request signal aborts.
 */
export class ScriptedFetch {
  readonly requests: RecordedRequest[] = [];
  private readonly scriptedResponses: ScriptedResponse[] = [];
  private releaseCurrentPause: (() => void) | null = null;
  private pauseWaiters: Array<() => void> = [];
  private readonly textEncoder = new TextEncoder();

  constructor(private readonly options: ScriptedFetchOptions = {}) {}

  script(response: ScriptedResponse): this {
    this.scriptedResponses.push(response);
    return this;
  }

  /** Resolves once the stream reaches a PAUSE_STREAM marker and the client asked for more bytes. */
  waitUntilPaused(): Promise<void> {
    if (this.releaseCurrentPause) return Promise.resolve();
    return new Promise((resolve) => this.pauseWaiters.push(resolve));
  }

  releasePause(): void {
    const release = this.releaseCurrentPause;
    this.releaseCurrentPause = null;
    release?.();
  }

  readonly fetchImplementation = (async (
    input: string | URL | Request,
    init?: RequestInit
  ): Promise<Response> => {
    this.requests.push(this.recordRequest(input, init));
    const signal = (init?.signal ?? null) as RequestAbortSignal | null;
    if (signal?.aborted) throw signal.reason;

    const scriptedResponse = this.scriptedResponses.shift();
    if (!scriptedResponse) throw new Error('ScriptedFetch has no scripted response left.');
    if (scriptedResponse.kind === 'network_error') throw new TypeError(scriptedResponse.message);
    if (scriptedResponse.kind === 'text') {
      return new Response(scriptedResponse.bodyText, { status: scriptedResponse.status });
    }
    return new Response(this.buildBodyStream(scriptedResponse.bodyParts, signal), {
      status: scriptedResponse.status ?? 200,
      headers: { 'Content-Type': 'text/event-stream' },
    });
  }) as unknown as typeof fetch;

  private buildBodyStream(
    bodyParts: ScriptedBodyPart[],
    signal: RequestAbortSignal | null
  ): ReadableStream<Uint8Array> {
    const remainingParts = [...bodyParts];
    let streamController: ReadableStreamDefaultController<Uint8Array> | null = null;
    let streamFinished = false;

    signal?.addEventListener('abort', () => {
      if (streamFinished || !streamController) return;
      streamFinished = true;
      streamController.error(signal.reason);
      this.releasePause();
    });

    return new ReadableStream<Uint8Array>(
      {
        start: (controller) => {
          streamController = controller;
        },
        pull: async (controller) => {
          while (remainingParts.length > 0) {
            if (streamFinished) return;
            const part = remainingParts.shift()!;
            if (part === PAUSE_STREAM) {
              await new Promise<void>((resolve) => {
                this.releaseCurrentPause = resolve;
                const waiters = this.pauseWaiters;
                this.pauseWaiters = [];
                for (const notifyWaiter of waiters) notifyWaiter();
              });
              continue;
            }
            if (part === BREAK_CONNECTION) {
              streamFinished = true;
              controller.error(new TypeError('The network connection was lost.'));
              return;
            }
            this.options.beforeEachBodyPart?.();
            controller.enqueue(typeof part === 'string' ? this.textEncoder.encode(part) : part);
            return;
          }
          if (!streamFinished) {
            streamFinished = true;
            controller.close();
          }
        },
      },
      { highWaterMark: 0 }
    );
  }

  private recordRequest(input: string | URL | Request, init?: RequestInit): RecordedRequest {
    const headers: Record<string, string> = {};
    new Headers(init?.headers).forEach((value, name) => {
      headers[name.toLowerCase()] = value;
    });
    const bodyText = typeof init?.body === 'string' ? init.body : '{}';
    return {
      url: typeof input === 'string' ? input : input instanceof URL ? input.href : input.url,
      method: init?.method,
      headers,
      body: JSON.parse(bodyText) as Record<string, unknown>,
    };
  }
}

/** Splits an SSE transcript into one body part per event (each part ends with its blank line). */
export function splitTranscriptIntoEvents(transcript: string): string[] {
  return transcript.split(/(?<=\n\n)/).filter((part) => part.length > 0);
}

/** Splits a transcript into fixed-size byte chunks, cutting through lines and characters. */
export function splitTranscriptIntoByteChunks(transcript: string, chunkSize: number): Uint8Array[] {
  const bytes = new TextEncoder().encode(transcript);
  const chunks: Uint8Array[] = [];
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    chunks.push(bytes.slice(offset, offset + chunkSize));
  }
  return chunks;
}
