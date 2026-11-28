import { describe, expect, test } from 'bun:test';
import type { Request } from 'express';

import { UnauthorizedError } from 'backend/src/errors/api-error.ts';
import { requireSessionUserId } from 'backend/src/utils/require-session-user.ts';

const request = {} as Request;

describe('requireSessionUserId', () => {
  // TP32 (R13, E11)
  test('TP32 a request without a session is rejected as unauthorized', async () => {
    await expect(requireSessionUserId(request, async () => null)).rejects.toBeInstanceOf(
      UnauthorizedError
    );
  });

  test('TP32 a session without a user id is rejected as unauthorized', async () => {
    await expect(
      requireSessionUserId(request, async () => ({ user: {} }) as never)
    ).rejects.toBeInstanceOf(UnauthorizedError);
  });

  test('TP32 a signed-in request returns the user id', async () => {
    await expect(
      requireSessionUserId(request, async () => ({ user: { id: 'user-1' } }) as never)
    ).resolves.toBe('user-1');
  });
});
