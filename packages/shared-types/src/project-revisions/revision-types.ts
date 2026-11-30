export { RevisionConflictError } from './errors/revision-conflict-error';
export { EmptyRevisionError } from './errors/empty-revision-error';
export { RevisionNotFoundError } from './errors/revision-not-found-error';
export { RevisionIntegrityError } from './errors/revision-integrity-error';
export { InvalidRevisionFilePathError } from './errors/invalid-revision-file-path-error';
export type {
  RevisionFile,
  RevisionManifest,
  CommitRevisionInput,
  CommittedRevision,
  RevisionStore,
  EditMatchStrategy,
  FileEditOutcome,
  ApplyFileEditsResult,
} from './revision-contracts';
