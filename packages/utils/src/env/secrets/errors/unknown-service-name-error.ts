import { REQUIRED_SECRETS_BY_SERVICE } from '../required-secrets-contract';

export class UnknownServiceNameError extends Error {
  constructor(public readonly serviceName: string) {
    super(
      `assertRequiredSecretsArePresent was called with an unknown service name "${serviceName}". Known names: ${Object.keys(REQUIRED_SECRETS_BY_SERVICE).join(', ')}.`
    );
    this.name = 'UnknownServiceNameError';
  }
}
