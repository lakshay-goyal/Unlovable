import { CODEGEN_EVENTS_CHANNEL } from '@repo/config';
import { logPlanProcess, type CodeGenerationStreamEvent } from '@repo/config/plans';
import { redisJsonClient } from '@repo/config/redis';

import { env } from '../../../config/env';

type CodeGenerationEventListener = (event: CodeGenerationStreamEvent) => void;

/**
 * Fans out Redis pub/sub code generation events to per-request SSE listeners.
 * A single Redis subscription is shared across all connected clients.
 */
class CodeGenerationEventsService {
  private readonly listeners = new Map<string, Set<CodeGenerationEventListener>>();
  private subscriberClient = redisJsonClient(env.redisUrl);
  private subscriptionPromise: Promise<void> | null = null;

  async subscribe(
    codeGenerationId: string,
    listener: CodeGenerationEventListener
  ): Promise<() => void> {
    await this.ensureSubscribed();

    const eventListeners = this.listeners.get(codeGenerationId) ?? new Set();
    eventListeners.add(listener);
    this.listeners.set(codeGenerationId, eventListeners);

    return () => {
      eventListeners.delete(listener);

      if (eventListeners.size === 0) {
        this.listeners.delete(codeGenerationId);
      }
    };
  }

  private async ensureSubscribed(): Promise<void> {
    this.subscriptionPromise ??= this.subscriberClient
      .subscribeJson<CodeGenerationStreamEvent>(CODEGEN_EVENTS_CHANNEL, (event) => {
        const eventListeners = this.listeners.get(event.codeGenerationId);

        // Diagnostic: confirms the backend Redis subscription is alive and shows
        // how many SSE clients are attached for this codeGenerationId. If these
        // lines stop after a redeploy the subscription died; if they appear with
        // listeners > 0 but the browser sees nothing, the break is downstream
        // (SSE write / proxy buffering).
        logPlanProcess(
          event.type === 'xml_chunk' ? 'debug' : 'info',
          'backend.codegen.sse.redis.event',
          {
            eventType: event.type,
            codeGenerationId: event.codeGenerationId,
            listeners: eventListeners?.size ?? 0,
          }
        );

        if (!eventListeners?.size) {
          return;
        }

        for (const listener of eventListeners) {
          try {
            listener(event);
          } catch (error) {
            logPlanProcess('error', 'backend.codegen.sse.listener.failed', {
              codeGenerationId: event.codeGenerationId,
              eventType: event.type,
              error: error instanceof Error ? error.message : 'Unknown listener error',
            });
          }
        }
      })
      .catch((error: unknown) => {
        this.subscriptionPromise = null;
        void this.subscriberClient.disconnect();
        this.subscriberClient = redisJsonClient(env.redisUrl);
        throw error;
      });

    await this.subscriptionPromise;
  }
}

export const codeGenerationEventsService = new CodeGenerationEventsService();
