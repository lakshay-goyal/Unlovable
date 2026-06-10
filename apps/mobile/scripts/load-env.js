const fs = require('node:fs');
const path = require('node:path');

function parseEnvContent(content) {
  return Object.fromEntries(
    content
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith('#'))
      .map((line) => {
        const index = line.indexOf('=');

        if (index === -1) {
          return undefined;
        }

        const key = line.slice(0, index).trim();
        const value = line
          .slice(index + 1)
          .trim()
          .replace(/^(['"])(.*)\1$/, '$2');

        return [key, value];
      })
      .filter(Boolean)
  );
}

function readEnvFile(filePath) {
  if (!fs.existsSync(filePath)) {
    return {};
  }

  return parseEnvContent(fs.readFileSync(filePath, 'utf8'));
}

function loadMobileEnv(mobileRoot = path.resolve(__dirname, '..')) {
  return {
    ...readEnvFile(path.join(mobileRoot, '.env')),
    ...readEnvFile(path.join(mobileRoot, '.env.local')),
  };
}

module.exports = {
  loadMobileEnv,
  parseEnvContent,
  readEnvFile,
};
