export { sendWebSocketJson } from "@repo/pipeline-runtime";

export function getPlanTopic(jobId: string) {
  return `plan:${jobId}`;
}
