import { assertRequiredSecretsArePresent } from '@repo/utils/env/secrets/required-secrets';

import { startServer } from './server';

assertRequiredSecretsArePresent('backend');
startServer();
