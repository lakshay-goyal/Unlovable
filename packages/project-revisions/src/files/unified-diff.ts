import { createTwoFilesPatch, FILE_HEADERS_ONLY } from 'diff';

import { DIFF_CONTEXT_LINES } from '@repo/utils/constants/revisions/project-revisions';

// Builds the stored form of a change: a `git diff`-style unified patch between
// two file sets, plus the sorted list of changed paths (spec 04 R10, R11).
// Each changed file gets one section: a `diff --git` line, then the
// `--- a/…` / `+++ b/…` headers and hunks from the `diff` package.
// `/dev/null` stands for the missing side of an added or removed file.

// Builds the stored form of a change: a `git diff`-style unified patch between
// two file sets, plus the sorted list of changed paths (spec 04 R10, R11).
// Each changed file gets one section: a `diff --git` line, then the
// `--- a/…` / `+++ b/…` headers and hunks from the `diff` package.
// `/dev/null` stands for the missing side of an added or removed file.
// Builds the stored form of a change: a `git diff`-style unified patch between
// two file sets, plus the sorted list of changed paths (spec 04 R10, R11).
// Each changed file gets one section: a `diff --git` line, then the
// `--- a/…` / `+++ b/…` headers and hunks from the `diff` package.
// `/dev/null` stands for the missing side of an added or removed file.
// Builds the stored form of a change: a `git diff`-style unified patch between
// two file sets, plus the sorted list of changed paths (spec 04 R10, R11).
// Each changed file gets one section: a `diff --git` line, then the
// `--- a/…` / `+++ b/…` headers and hunks from the `diff` package.
// `/dev/null` stands for the missing side of an added or removed file.
import type { RevisionFile } from '@repo/shared-types/project-revisions/revision-types';

const MISSING_FILE_NAME = '/dev/null';

function indexContentByPath(files: RevisionFile[]): Map<string, string> {
  const contentByPath = new Map<string, string>();
  for (const file of files) contentByPath.set(file.path, file.content);
  return contentByPath;
}

export function createUnifiedPatchBetweenFileSets(input: {
  baseFiles: RevisionFile[];
  nextFiles: RevisionFile[];
}): { patchText: string; changedPaths: string[] } {
  // Step 1: index both sides and walk every path once, in sorted order.
  const baseContentByPath = indexContentByPath(input.baseFiles);
  const nextContentByPath = indexContentByPath(input.nextFiles);
  const allPaths = [...new Set([...baseContentByPath.keys(), ...nextContentByPath.keys()])].sort();

  const sections: string[] = [];
  const changedPaths: string[] = [];
  for (const path of allPaths) {
    const baseContent = baseContentByPath.get(path);
    const nextContent = nextContentByPath.get(path);
    // Step 2: unchanged files get no section.
    if (baseContent === nextContent) continue;

    // Step 3: build this file's section; the missing side is /dev/null.
    const oldName = baseContent === undefined ? MISSING_FILE_NAME : `a/${path}`;
    const newName = nextContent === undefined ? MISSING_FILE_NAME : `b/${path}`;
    const section = createTwoFilesPatch(
      oldName,
      newName,
      baseContent ?? '',
      nextContent ?? '',
      undefined,
      undefined,
      { context: DIFF_CONTEXT_LINES, headerOptions: FILE_HEADERS_ONLY }
    );
    sections.push(`diff --git a/${path} b/${path}\n${section}`);
    changedPaths.push(path);
  }

  return { patchText: sections.join(''), changedPaths };
}
