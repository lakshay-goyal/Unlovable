import { describe, expect, test } from 'bun:test';

import {
  InvalidJobPayloadError,
  parseCodegenJobPayload,
  parsePlanJobPayload,
  parsePreviewJobPayload,
} from '@repo/validation-schemas/src/jobs/job-payloads.ts';

function validCreateJobPayload() {
  return {
    kind: 'codegen.create',
    projectId: 'project-1',
    threadId: 'thread-1',
    turnId: 'turn-1',
    codeGenerationId: 'cg-1',
    planId: 'plan-1',
    userId: 'user-1',
    prompt: 'A todo app',
    techStack: 'reactjs',
    mode: 'build',
    generatedPlan: {
      title: 'Todo',
      summary: 'A todo app',
      sections: [{ title: 'Pages', items: ['Home'] }],
      components: [{ id: 'button', score: 0.9 }],
    },
    queryMeaning: null,
  };
}

function validRepairJobPayload() {
  return {
    kind: 'codegen.repair',
    projectId: 'project-1',
    threadId: 'thread-1',
    turnId: 'turn-2',
    parentTurnId: 'turn-1',
    userId: 'user-1',
    baseRevisionId: 'rev-1',
    repairAttempt: 1,
    errorText: 'Module not found',
    techStack: 'nextjs',
  };
}

function validPlanJobPayload() {
  return {
    kind: 'plan.generate',
    planId: 'plan-1',
    userId: 'user-1',
    prompt: 'A todo app',
    techStack: 'nextjs',
    mode: 'plan',
    createdAt: '2026-11-28T00:00:00.000Z',
  };
}

function caughtError(run: () => unknown): unknown {
  try {
    run();
  } catch (error) {
    return error;
  }
  return null;
}

describe('job payload parsing', () => {
  // TP09 (R6, E4)
  test('TP09 a valid create job with an extra generatedPlan.components key is returned unchanged', () => {
    const raw = validCreateJobPayload();
    const parsed = parseCodegenJobPayload(raw);

    expect(parsed).toBe(raw as never);
    expect(
      (parsed as { generatedPlan: { components?: unknown } }).generatedPlan.components
    ).toEqual([{ id: 'button', score: 0.9 }]);
  });

  test('TP09 valid edit, repair, plan, ensure and stop payloads all parse', () => {
    const edit = {
      kind: 'codegen.edit',
      projectId: 'project-1',
      threadId: 'thread-1',
      turnId: 'turn-1',
      userId: 'user-1',
      baseRevisionId: 'rev-1',
      userMessage: 'Make the header blue',
      techStack: 'reactjs',
    };
    const ensure = {
      kind: 'preview.ensure',
      projectId: 'project-1',
      userId: 'user-1',
      revisionId: null,
      triggeredByTurnId: null,
      reason: 'warm_for_create',
    };
    const stop = {
      kind: 'preview.stop',
      projectId: 'project-1',
      userId: 'user-1',
      reason: 'user_requested',
    };

    expect(parseCodegenJobPayload(edit)).toBe(edit as never);
    expect(parseCodegenJobPayload(validRepairJobPayload())).toEqual(
      validRepairJobPayload() as never
    );
    expect(parsePlanJobPayload(validPlanJobPayload())).toEqual(validPlanJobPayload() as never);
    expect(parsePreviewJobPayload(ensure)).toBe(ensure as never);
    expect(parsePreviewJobPayload(stop)).toBe(stop as never);
  });

  // TP10 (R6, E3)
  test('TP10 a codegen payload without turnId is rejected naming turnId', () => {
    const { turnId: _removed, ...withoutTurnId } = validCreateJobPayload();
    const error = caughtError(() => parseCodegenJobPayload(withoutTurnId));

    expect(error).toBeInstanceOf(InvalidJobPayloadError);
    expect((error as Error).message).toContain('"turnId"');
    expect((error as Error).message).toStartWith('Job payload is invalid at');
  });

  // TP11 (R6)
  test('TP11 a preview payload with an unknown reason is rejected', () => {
    const error = caughtError(() =>
      parsePreviewJobPayload({
        kind: 'preview.ensure',
        projectId: 'project-1',
        userId: 'user-1',
        revisionId: null,
        triggeredByTurnId: null,
        reason: 'because',
      })
    );

    expect(error).toBeInstanceOf(InvalidJobPayloadError);
    expect((error as Error).message).toContain('"reason"');
  });

  test('TP11 a plan payload with an unknown techStack is rejected', () => {
    const error = caughtError(() =>
      parsePlanJobPayload({ ...validPlanJobPayload(), techStack: 'angular' })
    );

    expect(error).toBeInstanceOf(InvalidJobPayloadError);
    expect((error as Error).message).toContain('"techStack"');
  });

  test('TP11 an empty id is rejected', () => {
    const error = caughtError(() =>
      parseCodegenJobPayload({ ...validCreateJobPayload(), projectId: '' })
    );

    expect(error).toBeInstanceOf(InvalidJobPayloadError);
    expect((error as Error).message).toContain('"projectId"');
  });

  // TP44 (R6) — edge cases from edge-case-finder
  test('TP44 a payload that is null, a string or an array is rejected with a readable root path', () => {
    for (const raw of [null, '{"kind":"codegen.create"}', []]) {
      const error = caughtError(() => parseCodegenJobPayload(raw));

      expect(error).toBeInstanceOf(InvalidJobPayloadError);
      expect((error as Error).message).not.toContain('at ""');
    }
  });

  test('TP44 a missing or unknown kind is rejected naming "kind"', () => {
    const { kind: _removed, ...withoutKind } = validCreateJobPayload();

    for (const raw of [withoutKind, { ...validCreateJobPayload(), kind: 'codegen.banana' }]) {
      const error = caughtError(() => parseCodegenJobPayload(raw));

      expect(error).toBeInstanceOf(InvalidJobPayloadError);
      expect((error as Error).message).toContain('"kind"');
    }
  });

  test('TP44 a repair attempt of 0 or 1.5 is rejected naming repairAttempt', () => {
    for (const repairAttempt of [0, 1.5]) {
      const error = caughtError(() =>
        parseCodegenJobPayload({ ...validRepairJobPayload(), repairAttempt })
      );

      expect(error).toBeInstanceOf(InvalidJobPayloadError);
      expect((error as Error).message).toContain('"repairAttempt"');
    }
  });
});
