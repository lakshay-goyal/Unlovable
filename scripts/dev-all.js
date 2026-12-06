const { spawn } = require('node:child_process');
const os = require('node:os');
const path = require('node:path');

const {
  readDevelopmentConfiguration,
  createLocalServiceEnvironment,
} = require('@repo/utils/config/development');
const { readEnvFile } = require('@repo/utils/env/load-files');

const repoRoot = path.resolve(__dirname, '..');
const { loadMobileEnv } = require(path.join(repoRoot, 'apps/mobile/scripts/load-env'));
const mobileEnv = loadMobileEnv(path.join(repoRoot, 'apps/mobile'));
const { backendPort } = readDevelopmentConfiguration(process.env, mobileEnv);
const childProcesses = new Set();

function getLanHost() {
  const interfaces = os.networkInterfaces();

  for (const entries of Object.values(interfaces)) {
    for (const entry of entries ?? []) {
      if (entry.family === 'IPv4' && !entry.internal) {
        return entry.address;
      }
    }
  }

  return 'localhost';
}

function spawnChild(name, command, args, options = {}) {
  const child = spawn(command, args, {
    cwd: options.cwd ?? repoRoot,
    env: options.env ?? process.env,
    stdio: options.stdio ?? 'inherit',
  });

  childProcesses.add(child);

  child.once('error', (error) => {
    childProcesses.delete(child);

    if (error.code === 'ENOENT' && name === 'ngrok') {
      console.error(
        'ngrok is not installed or not on PATH. Install it (brew install ngrok, then ' +
          'ngrok config add-authtoken <token>) or run `bun run dev:local` to start without a tunnel.'
      );
    } else {
      console.error(`${name} failed to start: ${error.message}`);
    }

    shutdown('SIGTERM', 1);
  });

  child.once('exit', (code, signal) => {
    childProcesses.delete(child);

    if (!shuttingDown && name !== 'ngrok') {
      console.error(`${name} exited${signal ? ` with ${signal}` : ` with code ${code}`}`);
      shutdown(signal ?? 'SIGTERM', code ?? 1);
    }
  });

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
  return tunnels.find((tunnel) => {
    const address = tunnel.config?.addr ?? '';

    return tunnel.proto === 'https' && address.endsWith(`:${backendPort}`);
  });
}

async function getNgrokURL() {
  const existingTunnel = findBackendTunnel(await readNgrokTunnels());

  if (existingTunnel?.public_url) {
    return existingTunnel.public_url;
  }

  // Nothing reads ngrok's output (the tunnel URL comes from its local API), and an
  // unread pipe fills after ~64 KB and blocks ngrok: discard logs, surface errors.
  spawnChild('ngrok', 'ngrok', ['http', backendPort, '--log=stdout'], {
    stdio: ['ignore', 'ignore', 'inherit'],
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

let shuttingDown = false;

function shutdown(signal = 'SIGTERM', exitCode = 0) {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;

  for (const child of childProcesses) {
    child.kill(signal);
  }

  setTimeout(() => process.exit(exitCode), 500).unref();
}

process.once('SIGINT', () => shutdown('SIGINT', 130));
process.once('SIGTERM', () => shutdown('SIGTERM', 143));

async function main() {
  const rootEnv = readEnvFile(path.join(repoRoot, '.env'));
  const ngrokURL = await getNgrokURL();
  const lanHost = getLanHost();
  const env = createLocalServiceEnvironment(rootEnv, process.env, lanHost, ngrokURL);

  spawnChild('backend', 'bun', ['--hot', 'src/index.ts'], {
    cwd: path.join(repoRoot, 'apps/backend'),
    env,
  });
  spawnChild('plan-orchestrator', 'bun', ['run', 'dev'], {
    cwd: path.join(repoRoot, 'apps/plan-events-gateway'),
    env,
  });
  spawnChild('plan-generation', 'bun', ['run', 'dev'], {
    cwd: path.join(repoRoot, 'apps/plan-generation-worker'),
    env,
  });
  spawnChild('codegen-orchestrator', 'bun', ['run', 'dev'], {
    cwd: path.join(repoRoot, 'apps/code-generation-events-gateway'),
    env,
  });
  spawnChild('code-generation', 'bun', ['run', 'dev'], {
    cwd: path.join(repoRoot, 'apps/code-generation-worker'),
    env,
  });
  spawnChild('web', 'bun', ['run', 'dev'], {
    cwd: path.join(repoRoot, 'apps/web'),
    env,
  });
  spawnChild('mobile', 'bun', ['run', 'dev'], {
    cwd: path.join(repoRoot, 'apps/mobile'),
    env: {
      ...mobileEnv,
      ...env,
    },
  });
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  shutdown('SIGTERM', 1);
});
