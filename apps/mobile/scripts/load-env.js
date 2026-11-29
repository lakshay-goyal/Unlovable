const path = require('node:path');

const { readEnvFile } = require('@repo/utils/env/load-files');

function loadMobileEnv(mobileRoot = path.resolve(__dirname, '..')) {
  return {
    ...readEnvFile(path.join(mobileRoot, '.env')),
    ...readEnvFile(path.join(mobileRoot, '.env.local')),
  };
}

module.exports = { loadMobileEnv };
