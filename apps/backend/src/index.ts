import { assertRequiredSecretsArePresent } from '@repo/utils/env/required-secrets';

import { startServer } from './server';

assertRequiredSecretsArePresent('backend');
startServer();
