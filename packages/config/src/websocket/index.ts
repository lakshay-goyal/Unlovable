export { sendWebSocketJson } from '@repo/pipeline-runtime';
import { PLAN_TOPIC_PREFIX } from '../constants/index.js';

export function getPlanTopic(jobId: string) {
  return `${PLAN_TOPIC_PREFIX}${jobId}`;
}

export { PLAN_TOPIC_PREFIX };
