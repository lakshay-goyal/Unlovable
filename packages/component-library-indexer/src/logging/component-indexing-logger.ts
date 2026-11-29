import { INGESTION_DEBUG } from '@repo/utils/config/component-indexing';

import type { LogLevel } from '@repo/shared-types/component-library-indexer/logging/component-indexing-logger';

function emit(level: LogLevel, event: string, data?: Record<string, unknown>) {
  if (level === 'debug' && !INGESTION_DEBUG) {
    return;
  }

  const payload = data ? ` ${JSON.stringify(data)}` : '';
  const line = `[ingestion] ${level.toUpperCase()} ${event}${payload}`;

  if (level === 'error') {
    console.error(line);
  } else if (level === 'warn') {
    console.warn(line);
  } else {
    console.log(line);
  }
}

export const log = {
  debug: (event: string, data?: Record<string, unknown>) => emit('debug', event, data),
  info: (event: string, data?: Record<string, unknown>) => emit('info', event, data),
  warn: (event: string, data?: Record<string, unknown>) => emit('warn', event, data),
  error: (event: string, data?: Record<string, unknown>) => emit('error', event, data),
};
