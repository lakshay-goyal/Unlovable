import type { LegacyListReader } from '@repo/shared-types/code-generation-events-gateway/maintenance/migrate-legacy-queued-jobs';

const UNPARSEABLE_ITEM = Symbol('unparseable legacy list item');

/**
 * Legacy Redis lists backed by arrays. `blockingPopJson` removes the head item like BLPOP;
 * an empty list returns null (as BLPOP does after its timeout). An item pushed with
 * `pushUnparseableItem` is removed and then throws, like `JSON.parse` on a corrupt entry.
 */
export class FakeLegacyListReader implements LegacyListReader {
  private readonly lists = new Map<string, unknown[]>();

  pushItem(queue: string, item: unknown): void {
    const list = this.lists.get(queue) ?? [];
    list.push(item);
    this.lists.set(queue, list);
  }

  pushUnparseableItem(queue: string): void {
    this.pushItem(queue, UNPARSEABLE_ITEM);
  }

  remainingItems(queue: string): number {
    return this.lists.get(queue)?.length ?? 0;
  }

  async blockingPopJson<TValue>(queue: string, _timeoutSeconds?: number): Promise<TValue | null> {
    const list = this.lists.get(queue) ?? [];
    if (list.length === 0) return null;
    const item = list.shift();
    if (item === UNPARSEABLE_ITEM) {
      throw new SyntaxError('Unexpected token } in JSON at position 1');
    }
    return item as TValue;
  }
}
