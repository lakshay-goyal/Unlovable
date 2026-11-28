import type { PlanResponse, StreamMetadata } from '../../../../index';

export interface FetchPlanResult {
  response: Response;
  plan: PlanResponse['data']['plan'] | null;
  stream: StreamMetadata | null;
}
