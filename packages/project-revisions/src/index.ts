export * from './revision-types';
export { readRevisionStorageConfiguration } from './revision-storage-config';
export { createRevisionStoreFromEnvironment } from './storage-backed-revision-store';
export { applyFileEditsToFiles } from './search-replace/apply-file-edits';
export { createUnifiedPatchBetweenFileSets } from './unified-diff';
