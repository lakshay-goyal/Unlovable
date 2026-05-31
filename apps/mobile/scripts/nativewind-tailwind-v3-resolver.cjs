const Module = require('module');
const childProcess = require('child_process');
const path = require('path');

const appRoot = path.resolve(__dirname, '..');
const nativewindPathSegment = `${path.sep}nativewind${path.sep}`;

function resolveTailwindFromMobile(request) {
  if (request === 'tailwindcss' || request.startsWith('tailwindcss/')) {
    return require.resolve(request, { paths: [appRoot] });
  }

  return undefined;
}

function install() {
  if (globalThis.__nativewindTailwindV3ResolverInstalled) {
    return;
  }

  const originalResolveFilename = Module._resolveFilename;
  const originalFork = childProcess.fork;

  Module._resolveFilename = function resolveFilename(request, parent, isMain, options) {
    const parentFilename = parent?.filename ?? '';
    const mobileTailwindPath =
      parentFilename.includes(nativewindPathSegment) && resolveTailwindFromMobile(request);

    if (mobileTailwindPath) {
      return mobileTailwindPath;
    }

    return originalResolveFilename.call(this, request, parent, isMain, options);
  };

  childProcess.fork = function fork(modulePath, args, options) {
    let forkArgs = args;
    let forkOptions = options;

    if (!Array.isArray(forkArgs)) {
      forkOptions = forkArgs;
      forkArgs = [];
    }

    if (
      typeof modulePath === 'string' &&
      modulePath.includes(`${path.sep}nativewind${path.sep}`) &&
      forkOptions?.stdio === 'pipe'
    ) {
      forkOptions = {
        ...forkOptions,
        stdio: ['pipe', 'pipe', 'pipe', 'ipc'],
      };
    }

    return originalFork.call(this, modulePath, forkArgs, forkOptions);
  };

  globalThis.__nativewindTailwindV3ResolverInstalled = true;
}

install();

module.exports = { install };
