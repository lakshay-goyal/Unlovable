import { describe, expect, test } from 'bun:test';

import { isStoredArtifactReady } from 'backend/src/modules/plans/services/artifact-storage.service.ts';

describe('isStoredArtifactReady', () => {
  // TP18 (R15)
  test('TP18 a completed generation is ready when it has a project, an S3 key, legacy XML or legacy files', () => {
    // Arrange
    const readyRecords = [
      { status: 'completed', projectId: 'project-1' },
      { status: 'completed', artifactS3Key: 'artifacts/cg.xml' },
      { status: 'completed', artifactXml: '<boltArtifact/>' },
      { status: 'completed', files: [{ path: 'src/App.tsx', content: 'x' }] },
      // History rows carry booleans instead of the bodies (R14).
      { status: 'completed', hasArtifactXml: true },
      { status: 'completed', hasFiles: true },
    ];

    // Act
    const readiness = readyRecords.map((record) => isStoredArtifactReady(record));

    // Assert
    expect(readiness).toEqual([true, true, true, true, true, true]);
  });

  test('TP18 a running generation, or a completed one with nothing stored, is not ready', () => {
    // Arrange
    const notReadyRecords = [
      { status: 'running', projectId: 'project-1', artifactS3Key: 'artifacts/cg.xml' },
      { status: 'completed' },
      { status: 'completed', projectId: null, hasArtifactXml: false, hasFiles: false, files: [] },
    ];

    // Act
    const readiness = notReadyRecords.map((record) => isStoredArtifactReady(record));

    // Assert
    expect(readiness).toEqual([false, false, false]);
  });
});
