import type { CodeGenerationStreamEvent } from '../../../../index';
import type { CodegenCreateJobPayload, ProjectStreamEvent } from '../../../../projects';

/** Who is publishing and when: shared by every legacy event of one job. */
export type CreateJobEventContext = {
  payload: CodegenCreateJobPayload;
  jobId: string;
  workerName: string;
  createdAt: string;
};

export type LegacyEventOf<TType extends CodeGenerationStreamEvent['type']> = Extract<
  CodeGenerationStreamEvent,
  { type: TType }
>;

export type ProjectEventOf<TType extends ProjectStreamEvent['type']> = Extract<
  ProjectStreamEvent,
  { type: TType }
>;
