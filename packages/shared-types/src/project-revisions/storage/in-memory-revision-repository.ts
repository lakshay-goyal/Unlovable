import type { NewRevisionValues } from '../repository/revision-repository';

/** The other writer's revision; it always has the caller's project and turn. */
export type ConcurrentWinner = Omit<NewRevisionValues, 'projectId' | 'turnId'>;
