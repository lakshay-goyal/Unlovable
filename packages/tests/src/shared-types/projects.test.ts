import { describe, expect, test } from 'bun:test';

import {
  llmCallPurposeEnum,
  previewSessionStatusEnum,
  revisionBuildStatusEnum,
  revisionSourceEnum,
  turnFailureReasonEnum,
  turnKindEnum,
  turnStatusEnum,
} from '@repo/database/schema';
import {
  NotImplementedYetError,
  previewEnsureReasons,
  previewSessionStatuses,
  revisionBuildStatuses,
  revisionSources,
  turnFailureReasons,
  turnKinds,
  turnStatuses,
} from '@repo/shared-types/src/index.ts';

describe('shared project constants', () => {
  // TP07 (R4)
  test('TP07 every status, kind and reason list equals its database enum value for value', () => {
    expect([...turnKinds]).toEqual(turnKindEnum.enumValues);
    expect([...turnStatuses]).toEqual(turnStatusEnum.enumValues);
    expect([...turnFailureReasons]).toEqual(turnFailureReasonEnum.enumValues);
    expect([...revisionSources]).toEqual(revisionSourceEnum.enumValues);
    expect([...revisionBuildStatuses]).toEqual(revisionBuildStatusEnum.enumValues);
    expect([...previewSessionStatuses]).toEqual(previewSessionStatusEnum.enumValues);
    expect(llmCallPurposeEnum.enumValues).toEqual([
      'create',
      'edit',
      'repair',
      'edit_self_correct',
      'edit_file_rewrite',
    ]);
  });

  test('TP07 preview ensure reasons are the five documented triggers', () => {
    expect([...previewEnsureReasons]).toEqual([
      'warm_for_create',
      'revision_committed',
      'user_opened_project',
      'heartbeat_resume',
      'legacy_restore',
    ]);
  });

  test('TP07 NotImplementedYetError names the function and the spec that builds it', () => {
    const error = new NotImplementedYetError('parseEditsXml', 'spec 02');

    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('NotImplementedYetError');
    expect(error.functionName).toBe('parseEditsXml');
    expect(error.ownerSpec).toBe('spec 02');
    expect(error.message).toBe(
      'parseEditsXml is not implemented yet. It is built by spec 02 of feature 001-architecture-revamp.'
    );
  });
});
