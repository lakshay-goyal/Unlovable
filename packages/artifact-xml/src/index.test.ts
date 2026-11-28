import { describe, expect, test } from 'bun:test';

import { NotImplementedYetError } from '@repo/types';

import { parseBoltArtifactXml } from './index';

// Spec 02 replaces these assertions when it implements the parser.
describe('artifact-xml before spec 02', () => {
  // TP16 (R8)
  test('TP16 parsing a Bolt artifact names spec 02 as its builder', () => {
    let error: unknown = null;
    try {
      parseBoltArtifactXml('<boltArtifact id="a" title="A"></boltArtifact>');
    } catch (caught) {
      error = caught;
    }

    expect(error).toBeInstanceOf(NotImplementedYetError);
    expect((error as NotImplementedYetError).ownerSpec).toBe('spec 02');
    expect((error as NotImplementedYetError).functionName).toBe('parseBoltArtifactXml');
  });
});
