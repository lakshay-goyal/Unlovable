export type { EditTurnJobProcessorDependencies } from '@repo/shared-types/code-generation-worker/features/edits/edit-turn-dependencies';
/**
 * The collaborators the edit and repair processors share (spec 07). Tests pass fakes; production
 * builds them once in `buildProductionEditDependencies` (edit-job-processor.ts).
 */
