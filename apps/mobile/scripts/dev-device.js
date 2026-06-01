const { spawn } = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

const backendPort = process.env.EXPO_PUBLIC_BACKEND_PORT ?? process.env.PORT ?? "3002";
const repoRoot = path.resolve(__dirname, "../../..");
const mobileRoot = path.resolve(__dirname, "..");
const shouldStartBackend = process.env.MOBILE_START_BACKEND !== "0";
const shouldUseNgrok = process.env.MOBILE_USE_NGROK === "1";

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

function mergeOrigins(...values) {
  return [
    ...new Set(
      values
        .flatMap((value) => (value ? value.split(",") : []))
        .map((value) => value.trim())
        .filter(Boolean),
    ),
  ].join(",");
}

function spawnChild(command, args, options = {}) {
  const child = spawn(command, args, {
    cwd: options.cwd ?? repoRoot,
    env: options.env ?? process.env,
    stdio: options.stdio ?? "inherit",
  });

  childProcesses.add(child);
  child.once("exit", () => childProcesses.delete(child));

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
  const addrSuffix = `:${backendPort}`;

  return tunnels.find((tunnel) => {
    const configAddress = tunnel.config?.addr ?? "";

    return tunnel.proto === "https" && configAddress.endsWith(addrSuffix);
  });
}

async function getNgrokURL() {
  const existingTunnel = findBackendTunnel(await readNgrokTunnels());

  if (existingTunnel?.public_url) {
    return existingTunnel.public_url;
  }

  spawnChild("ngrok", ["http", backendPort, "--log=stdout"], {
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

function cleanup(signal) {
  for (const child of childProcesses) {
    child.kill(signal);
  }
}

process.once("SIGINT", () => {
  cleanup("SIGINT");
  process.exit(130);
});

process.once("SIGTERM", () => {
  cleanup("SIGTERM");
  process.exit(143);
});

async function main() {
  const rootEnv = readRootEnv();
  const env = {
    ...rootEnv,
    ...process.env,
  };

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
      `${env.EXPO_PUBLIC_AUTH_SCHEME ?? env.EXPO_AUTH_SCHEME ?? "unlovable"}://`,
    );

    console.log(`Backend auth URL: ${ngrokURL}`);
    console.log(`Google redirect URL: ${ngrokURL}/api/auth/callback/google`);
  }

  if (shouldStartBackend) {
    spawnChild("bun", ["--env-file=.env", "--hot", "apps/backend/src/index.ts"], {
      env,
    });
  }

  const expoArgs = ["x", "expo", "start", "--dev-client"];

  if (process.env.MOBILE_EXPO_TUNNEL === "1") {
    expoArgs.push("--tunnel");
  }

  const expo = spawnChild("bun", expoArgs, {
    cwd: mobileRoot,
    env,
  });

  expo.once("exit", (code) => {
    cleanup("SIGTERM");
    process.exit(code ?? 0);
  });
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  cleanup("SIGTERM");
  process.exit(1);
});
