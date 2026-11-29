import { describe, expect, test } from 'bun:test';

import {
  assertRequiredSecretsArePresent,
  UnknownServiceNameError,
} from '@repo/service-integrations/src/env/required-secrets.ts';

describe('assertRequiredSecretsArePresent with Object prototype names', () => {
  // F5: names inherited from Object.prototype are not service names.
  for (const serviceName of ['constructor', '__proto__', 'toString', 'hasOwnProperty']) {
    test(`"${serviceName}" is an unknown service name`, () => {
      expect(() => assertRequiredSecretsArePresent(serviceName, {})).toThrow(
        UnknownServiceNameError
      );
    });
  }
});
