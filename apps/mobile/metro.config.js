const path = require('path');
const { createRequire } = require('module');
const Module = require('module');

const projectRoot = __dirname;
const monorepoRoot = path.resolve(projectRoot, '../..');
const mobileRequire = createRequire(path.join(projectRoot, 'package.json'));
const mobileTailwindRoot = path.dirname(
  mobileRequire.resolve('tailwindcss/package.json')
);

if (!mobileRequire('tailwindcss/package.json').version.startsWith('3.')) {
  throw new Error(
    `NativeWind requires Tailwind CSS v3 in apps/mobile, but found v${mobileRequire('tailwindcss/package.json').version}`
  );
}

// NativeWind resolves tailwindcss from the hoisted root install (v4) unless we
// redirect every tailwindcss require to the mobile workspace copy (v3).
const originalResolveFilename = Module._resolveFilename;

Module._resolveFilename = function (request, parent, isMain, options) {
  if (request === 'tailwindcss' || request.startsWith('tailwindcss/')) {
    const tailwindTarget =
      request === 'tailwindcss'
        ? mobileTailwindRoot
        : path.join(mobileTailwindRoot, request.slice('tailwindcss/'.length));

    return originalResolveFilename.call(this, tailwindTarget, parent, isMain, options);
  }

  return originalResolveFilename.call(this, request, parent, isMain, options);
};

const { getDefaultConfig } = require('expo/metro-config');
const { FileStore } = require('metro-cache');
const { withNativeWind } = require('nativewind/metro');

const config = getDefaultConfig(projectRoot, { isCSSEnabled: true });

config.watchFolders = [monorepoRoot];
config.resolver.nodeModulesPaths = [
  path.resolve(projectRoot, 'node_modules'),
  path.resolve(monorepoRoot, 'node_modules'),
];
config.resolver.alias = {
  ...config.resolver.alias,
  tailwindcss: mobileTailwindRoot,
};
config.cacheStores = [
  new FileStore({
    root: path.join(projectRoot, 'node_modules', '.cache', 'metro'),
  }),
];

module.exports = withNativeWind(config, {
  input: './src/global.css',
  configPath: './tailwind.config.js',
});
