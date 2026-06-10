const { spawn } = require('node:child_process');
const path = require('node:path');

const { loadMobileEnv } = require('./load-env');

const mobileRoot = path.resolve(__dirname, '..');
const repoRoot = path.resolve(mobileRoot, '../..');
const mobileEnv = loadMobileEnv(mobileRoot);
const runtimeEnv = {
  ...mobileEnv,
  ...process.env,
};

const backendPort =
  runtimeEnv.EXPO_PUBLIC_BACKEND_PORT ?? runtimeEnv.PORT ?? '3002';
const shouldStartBackend = runtimeEnv.MOBILE_START_BACKEND !== '0';
const shouldUseNgrok = runtimeEnv.MOBILE_USE_NGROK === '1';

const childProcesses = new Set();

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

function spawnChild(command, args, options = {}) {
  const child = spawn(command, args, {
    cwd: options.cwd ?? repoRoot,
    env: options.env ?? runtimeEnv,
    stdio: options.stdio ?? 'inherit',
  });

  childProcesses.add(child);
  child.once('exit', () => childProcesses.delete(child));

  return child;
}

async function readNgrokTunnels() {
  try {
    const response = await fetch('http://127.0.0.1:4040/api/tunnels');

    if (!response.ok) {
      return [];
    }

    const body = await response.json();

    return Array.isArray(body.tunnels) ? body.tunnels : [];
  } catch {
    return [];
  }
}

function findBackendTunnel(tunnels) {
  const addrSuffix = `:${backendPort}`;

  return tunnels.find((tunnel) => {
    const configAddress = tunnel.config?.addr ?? '';

    return tunnel.proto === 'https' && configAddress.endsWith(addrSuffix);
  });
}

async function getNgrokURL() {
  const existingTunnel = findBackendTunnel(await readNgrokTunnels());

  if (existingTunnel?.public_url) {
    return existingTunnel.public_url;
  }

  spawnChild('ngrok', ['http', backendPort, '--log=stdout'], {
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const start = Date.now();

  while (Date.now() - start < 20_000) {
    const tunnel = findBackendTunnel(await readNgrokTunnels());

    if (tunnel?.public_url) {
      return tunnel.public_url;
    }

    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  throw new Error('ngrok did not expose the backend within 20 seconds.');
}

function cleanup(signal) {
  for (const child of childProcesses) {
    child.kill(signal);
  }
}

process.once('SIGINT', () => {
  cleanup('SIGINT');
  process.exit(130);
});

process.once('SIGTERM', () => {
  cleanup('SIGTERM');
  process.exit(143);
});

async function main() {
  const env = { ...runtimeEnv };

  if (shouldUseNgrok) {
    const ngrokURL = await getNgrokURL();

    env.BETTER_AUTH_URL = ngrokURL;
    env.EXPO_PUBLIC_AUTH_URL = ngrokURL;
    env.NEXT_PUBLIC_AUTH_URL = ngrokURL;
    env.NEXT_PUBLIC_BETTER_AUTH_URL = ngrokURL;
    env.BETTER_AUTH_TRUSTED_ORIGINS = mergeOrigins(
      env.BETTER_AUTH_TRUSTED_ORIGINS,
      ngrokURL,
      env.NEXT_PUBLIC_WEB_URL,
      `${env.EXPO_PUBLIC_AUTH_SCHEME ?? env.EXPO_AUTH_SCHEME ?? 'unlovable'}://`
    );
  }

  if (shouldStartBackend) {
    spawnChild('bun', ['--env-file=.env', '--hot', 'apps/backend/src/index.ts'], {
      env,
    });
  }

  const expoArgs = ['x', 'expo', 'start', '--dev-client'];

  if (runtimeEnv.MOBILE_EXPO_TUNNEL === '1') {
    expoArgs.push('--tunnel');
  }

  const expo = spawnChild('bun', expoArgs, {
    cwd: mobileRoot,
    env,
  });

  expo.once('exit', (code) => {
    cleanup('SIGTERM');
    process.exit(code ?? 0);
  });
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  cleanup('SIGTERM');
  process.exit(1);
});
