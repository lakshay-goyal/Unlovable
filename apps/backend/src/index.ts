import { assertRequiredSecretsArePresent } from '@repo/config/env';

import { startServer } from './server';

assertRequiredSecretsArePresent('backend');
startServer();
