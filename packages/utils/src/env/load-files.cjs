const fs = require('node:fs');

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

function mergeOrigins(...values) {
  return [
    ...new Set(
      values
        .flatMap((value) => (value ? value.split(',') : []))
        .map((value) => value.trim())
        .filter(Boolean)
    ),
  ].join(',');
}

module.exports = { readEnvFile, mergeOrigins };
