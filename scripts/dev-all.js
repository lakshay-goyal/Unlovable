const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");

const repoRoot = path.resolve(__dirname, "..");
const backendPort = process.env.PORT ?? process.env.EXPO_PUBLIC_BACKEND_PORT ?? "3002";
const childProcesses = new Set();

function readRootEnv() {
  const envPath = path.join(repoRoot, ".env");

  if (!fs.existsSync(envPath)) {
    return {};
  }

  return Object.fromEntries(
    fs
      .readFileSync(envPath, "utf8")
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => line && !line.startsWith("#"))
      .map((line) => {
        const index = line.indexOf("=");

        if (index === -1) {
          return undefined;
        }

        const key = line.slice(0, index).trim();
        const value = line
          .slice(index + 1)
          .trim()
          .replace(/^(['"])(.*)\1$/, "$2");

        return [key, value];
      })
      .filter(Boolean),
  );
}

function mergeList(...values) {
  return [
    ...new Set(
      values
        .flatMap((value) => (value ? value.split(",") : []))
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ].join(",");
}

function getLanHost() {
  const interfaces = os.networkInterfaces();

  for (const entries of Object.values(interfaces)) {
    for (const entry of entries ?? []) {
      if (entry.family === "IPv4" && !entry.internal) {
        return entry.address;
      }
    }
  }

  return "localhost";
}

function spawnChild(name, command, args, options = {}) {
  const child = spawn(command, args, {
    cwd: options.cwd ?? repoRoot,
    env: options.env ?? process.env,
    stdio: options.stdio ?? "inherit",
  });

  childProcesses.add(child);

  child.once("exit", (code, signal) => {
    childProcesses.delete(child);

    if (!shuttingDown && name !== "ngrok") {
      console.error(`${name} exited${signal ? ` with ${signal}` : ` with code ${code}`}`);
      shutdown(signal ?? "SIGTERM", code ?? 1);
    }
  });

  return child;
}

async function readNgrokTunnels() {
  try {
    const response = await fetch("http://127.0.0.1:4040/api/tunnels");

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
    const address = tunnel.config?.addr ?? "";

    return tunnel.proto === "https" && address.endsWith(`:${backendPort}`);
  });
}

async function getNgrokURL() {
  const existingTunnel = findBackendTunnel(await readNgrokTunnels());

  if (existingTunnel?.public_url) {
    return existingTunnel.public_url;
  }

  spawnChild("ngrok", "ngrok", ["http", backendPort, "--log=stdout"], {
    stdio: ["ignore", "pipe", "pipe"],
  });

  const start = Date.now();

  while (Date.now() - start < 20_000) {
    const tunnel = findBackendTunnel(await readNgrokTunnels());

    if (tunnel?.public_url) {
      return tunnel.public_url;
    }

    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  throw new Error("ngrok did not expose the backend within 20 seconds.");
}

let shuttingDown = false;

function shutdown(signal = "SIGTERM", exitCode = 0) {
  if (shuttingDown) {
    return;
  }

  shuttingDown = true;

  for (const child of childProcesses) {
    child.kill(signal);
  }

  setTimeout(() => process.exit(exitCode), 500).unref();
}

process.once("SIGINT", () => shutdown("SIGINT", 130));
process.once("SIGTERM", () => shutdown("SIGTERM", 143));

async function main() {
  const rootEnv = readRootEnv();
  const ngrokURL = await getNgrokURL();
  const lanHost = getLanHost();
  const authScheme =
    process.env.EXPO_PUBLIC_AUTH_SCHEME ??
    rootEnv.EXPO_PUBLIC_AUTH_SCHEME ??
    rootEnv.EXPO_AUTH_SCHEME ??
    "unlovable";
  const env = {
    ...rootEnv,
    ...process.env,
    BETTER_AUTH_URL: ngrokURL,
    BETTER_AUTH_JWT_ISSUER: ngrokURL,
    EXPO_PUBLIC_AUTH_URL: ngrokURL,
    NEXT_PUBLIC_AUTH_URL: ngrokURL,
    NEXT_PUBLIC_BETTER_AUTH_URL: ngrokURL,
    PLAN_ORCHESTRATOR_WS_URL:
      process.env.PLAN_ORCHESTRATOR_WS_URL ??
      rootEnv.PLAN_ORCHESTRATOR_WS_URL ??
      `ws://${lanHost}:3003`,
    CODEGEN_ORCHESTRATOR_WS_URL:
      process.env.CODEGEN_ORCHESTRATOR_WS_URL ??
      rootEnv.CODEGEN_ORCHESTRATOR_WS_URL ??
      `ws://${lanHost}:3004`,
    CODEGENERATION_CONTROL_URL:
      process.env.CODEGENERATION_CONTROL_URL ??
      rootEnv.CODEGENERATION_CONTROL_URL ??
      `http://${lanHost}:3005`,
    BETTER_AUTH_TRUSTED_ORIGINS: mergeList(
      rootEnv.BETTER_AUTH_TRUSTED_ORIGINS,
      process.env.BETTER_AUTH_TRUSTED_ORIGINS,
      ngrokURL,
      rootEnv.NEXT_PUBLIC_WEB_URL,
      process.env.NEXT_PUBLIC_WEB_URL,
      `${authScheme}://`,
    ),
    BACKEND_ALLOWED_ORIGINS: mergeList(
      rootEnv.BACKEND_ALLOWED_ORIGINS,
      process.env.BACKEND_ALLOWED_ORIGINS,
      rootEnv.NEXT_PUBLIC_WEB_URL,
      process.env.NEXT_PUBLIC_WEB_URL,
      "http://localhost:3000",
      "http://localhost:3001",
      "http://127.0.0.1:3000",
      "http://127.0.0.1:3001",
    ),
  };

  console.log(`Backend auth URL: ${ngrokURL}`);
  console.log(`Google redirect URL: ${ngrokURL}/api/auth/callback/google`);
  console.log(`Plan stream URL: ${env.PLAN_ORCHESTRATOR_WS_URL}`);
  console.log(`Codegen stream URL: ${env.CODEGEN_ORCHESTRATOR_WS_URL}`);
  console.log(`Sandbox control URL: ${env.CODEGENERATION_CONTROL_URL}`);

  spawnChild("backend", "bun", ["--hot", "src/index.ts"], {
    cwd: path.join(repoRoot, "apps/backend"),
    env,
  });
  spawnChild("plan-orchestrator", "bun", ["run", "dev"], {
    cwd: path.join(repoRoot, "apps/planOrchestrator"),
    env,
  });
  spawnChild("plan-generation", "bun", ["run", "dev"], {
    cwd: path.join(repoRoot, "apps/planGeneration"),
    env,
  });
  spawnChild("codegen-orchestrator", "bun", ["run", "dev"], {
    cwd: path.join(repoRoot, "apps/codegenOrchestrator"),
    env,
  });
  spawnChild("code-generation", "bun", ["run", "dev"], {
    cwd: path.join(repoRoot, "apps/codeGeneration"),
    env,
  });
  spawnChild("web", "bun", ["run", "dev"], {
    cwd: path.join(repoRoot, "apps/web"),
    env,
  });
  spawnChild("docs", "bun", ["run", "dev"], {
    cwd: path.join(repoRoot, "apps/docs"),
    env,
  });
  spawnChild("mobile", "bun", ["run", "dev"], {
    cwd: path.join(repoRoot, "apps/mobile"),
    env: {
      ...env,
      MOBILE_START_BACKEND: "0",
      MOBILE_USE_NGROK: "0",
    },
  });
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  shutdown("SIGTERM", 1);
});
