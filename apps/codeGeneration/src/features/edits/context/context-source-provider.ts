/**
 * The seam every edit-context source plugs into (spec 07). Today only the repository-files provider
 * exists; future MCP, web-crawl or skill providers implement the same interface.
 * Used by `EditContextBuilder` and the providers it runs.
 */
import type { RevisionFile } from '@repo/revisions';
import type { TechStack } from '@repo/types';

export type EditContextRequest = {
  projectId: string;
  turnId: string;
  techStack: TechStack;
  userMessage: string;
  /** Every file of the base revision. */
  files: RevisionFile[];
  /** Repair: paths named in the error text, in order of first mention. Edit: []. */
  focusPaths: string[];
  /** serviceConfiguration.editContextMaxCharacters */
  maxCharacters: number;
};

export type ContextSnippet = {
  /** Which provider produced the snippet, e.g. 'repository-files'. */
  sourceName: string;
  /** Shown as a heading in the prompt. */
  title: string;
  /** Full text, never clipped. */
  text: string;
  /** Non-null when the snippet is an editable file. */
  filePath: string | null;
};

/** The seam for future context sources (MCP servers, web crawling, skills). */
export interface ContextSourceProvider {
  readonly providerName: string;
  collectContext(request: EditContextRequest): Promise<ContextSnippet[]>;
}
