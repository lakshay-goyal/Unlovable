import ResponseWriter from '../../../http/response-writer';
import { checkBackendReadiness } from '../services/readiness.service';

import type { ReadinessReport } from '@repo/shared-types/backend/modules/health/services/readiness.service';
import type { RequestHandler } from 'express';

/** Liveness: answers without touching Postgres or Redis. */
export const getHealth: RequestHandler = (_request, response) => {
  ResponseWriter.success(response, { ok: true }, 'Backend is healthy.');
};

export function createReadinessController(
  checkReadiness: () => Promise<ReadinessReport>
): RequestHandler {
  return async (_request, response) => {
    const report = await checkReadiness();
    if (report.database === 'ok' && report.redis === 'ok') {
      ResponseWriter.success(response, report, 'Backend is ready.');
      return;
    }
    // Written out because ResponseWriter.serviceUnavailable has no data field.
    response.status(503).json({
      success: false,
      statusCode: 503,
      message: `Backend is not ready: database=${report.database}, redis=${report.redis}.`,
      data: report,
    });
  };
}

export const getReadiness = createReadinessController(checkBackendReadiness);
