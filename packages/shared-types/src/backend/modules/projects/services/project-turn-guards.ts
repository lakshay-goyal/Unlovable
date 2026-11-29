import type { TechStack } from '../../../../index';
import type { ProjectForTurnRow } from '../repositories/project-turns.repository';

/** A project that has code: its HEAD revision and tech stack are known. */
export type ProjectWithHead = ProjectForTurnRow & { headRevisionId: string; techStack: TechStack };
