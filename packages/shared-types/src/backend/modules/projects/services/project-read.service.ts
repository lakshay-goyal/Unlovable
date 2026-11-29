import type { RevisionStore } from '../../../../project-revisions/revision-types';
import type { ProjectReadRepository } from '../repositories/project-read.repository';

export type ProjectReadServiceDependencies = {
  projectReadRepository: ProjectReadRepository;
  revisionStore: RevisionStore;
  getLanguageFromFilePath: (filePath: string) => string;
};
