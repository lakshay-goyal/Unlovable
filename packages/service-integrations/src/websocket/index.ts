import { PLAN_TOPIC_PREFIX } from '../constants/index';
export { sendWebSocketJson } from '@repo/durable-job-runtime';

export function getPlanTopic(jobId: string) {
  return `${PLAN_TOPIC_PREFIX}${jobId}`;
}

export { PLAN_TOPIC_PREFIX };
