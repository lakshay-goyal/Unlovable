import { assertRequiredSecretsArePresent } from '@repo/service-integrations/env';

import { startServer } from './server';

assertRequiredSecretsArePresent('backend');
startServer();
