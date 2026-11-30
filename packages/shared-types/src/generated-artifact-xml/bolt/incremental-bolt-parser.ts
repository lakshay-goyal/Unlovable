import type { ParsedBoltFile } from '../artifact-xml-types';
import type { CdataResumeState } from '../shared/xml-scanner';

// What one scanning step found. `stopped` means "wait for more text".
export type ScanStepResult =
  | { kind: 'stopped' }
  | { kind: 'metadata'; artifactId: string | null; title: string | null }
  | { kind: 'file'; file: ParsedBoltFile }
  | { kind: 'other_action' };

// The action whose opening tag was read but whose content has not closed yet.
export type OpenAction = {
  actionType: string | undefined;
  filePath: string | null;
  contentStartIndex: number;
  resumeState: CdataResumeState | null;
};
