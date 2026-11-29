import type { StreamMetadata } from '../../../../index';
import type { PlanRow } from '../repositories/plans.repository';

export type PlanReadResult = { plan: PlanRow | null; stream: StreamMetadata | undefined };
