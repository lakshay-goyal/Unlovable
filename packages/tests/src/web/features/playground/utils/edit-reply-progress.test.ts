import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, test } from 'bun:test';
import { readEditReplyProgress } from 'web/features/playground/utils/edit-reply-progress.ts';

const EDIT_REPLY = readFileSync(join(import.meta.dir, '__fixtures__', 'edit-reply.xml'), 'utf8');

function prefixEndingAt(marker: string, offset = 0): string {
  const index = EDIT_REPLY.indexOf(marker);
  if (index === -1) throw new Error(`marker not found: ${marker}`);
  return EDIT_REPLY.slice(0, index + offset);
}

describe('readEditReplyProgress', () => {
  test('a complete reply lists every edited file in order with its operation, all closed', () => {
    const progress = readEditReplyProgress(EDIT_REPLY);

    expect(progress.summary).toBe('Made the hero headline darker & added a footer.');
    expect(progress.edits).toEqual([
      { path: 'src/components/Hero.tsx', operation: 'update', closed: true },
      { path: 'src/components/Footer.tsx', operation: 'create', closed: true },
      { path: 'src/legacy/Old.tsx', operation: 'delete', closed: true },
      { path: 'src/App.tsx', operation: 'update', closed: true },
    ]);
  });

  test('tags written inside a file body are code, not edits', () => {
    const paths = readEditReplyProgress(EDIT_REPLY).edits.map((edit) => edit.path);

    expect(paths).not.toContain('fake.tsx');
  });

  test('while a file body streams, that file is open and the ones before it are closed', () => {
    const progress = readEditReplyProgress(prefixEndingAt('export function Footer'));

    expect(progress.edits).toEqual([
      { path: 'src/components/Hero.tsx', operation: 'update', closed: true },
      { path: 'src/components/Footer.tsx', operation: 'create', closed: false },
    ]);
  });

  test('a half-written opening tag is not shown until its path is complete', () => {
    const progress = readEditReplyProgress(prefixEndingAt('<edit path="src/components/Footer', 20));

    expect(progress.edits.map((edit) => edit.path)).toEqual(['src/components/Hero.tsx']);
  });

  test('the summary shows while it is still streaming', () => {
    const progress = readEditReplyProgress(prefixEndingAt('& added a footer'));

    expect(progress.summary).toBe('Made the hero headline darker');
    expect(progress.edits).toEqual([]);
  });

  test('nothing is known before the summary text starts', () => {
    expect(readEditReplyProgress('')).toEqual({ summary: null, edits: [] });
    expect(readEditReplyProgress('<edits base="r1">\n  <summary><![CDA')).toEqual({
      summary: null,
      edits: [],
    });
  });

  test('a summary written without CDATA has its XML entities decoded', () => {
    const progress = readEditReplyProgress(
      '<edits><summary>Fixed the &lt;Nav&gt; links &amp; spacing</summary></edits>'
    );

    expect(progress.summary).toBe('Fixed the <Nav> links & spacing');
  });

  test('an edit without a path is skipped and an unknown op counts as an update', () => {
    const progress = readEditReplyProgress(
      '<edits><edit op="patch"><![CDATA[x]]></edit><edit path="a.ts" op="mystery"><![CDATA[y]]></edit></edits>'
    );

    expect(progress.edits).toEqual([{ path: 'a.ts', operation: 'update', closed: true }]);
  });
});
