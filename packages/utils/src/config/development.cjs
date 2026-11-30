const {
  DEFAULT_BACKEND_PORT,
  DEFAULT_AUTH_SCHEME,
  DEFAULT_PLAN_ORCHESTRATOR_URL,
  DEFAULT_CODEGEN_ORCHESTRATOR_URL,
  DEFAULT_CODEGENERATION_CONTROL_URL,
  DEFAULT_BACKEND_ALLOWED_ORIGINS,
} = require('../constants/network/network.cjs');
const { mergeOrigins } = require('../env/load-files.cjs');

function readDevelopmentConfiguration(environment, mobileEnvironment = {}) {
  return {
    backendPort:
      environment.PORT ??
      environment.EXPO_PUBLIC_BACKEND_PORT ??
      mobileEnvironment.EXPO_PUBLIC_BACKEND_PORT ??
      DEFAULT_BACKEND_PORT,
  };
}

function readMobileDevelopmentConfiguration(environment) {
  return {
    backendPort: environment.EXPO_PUBLIC_BACKEND_PORT ?? environment.PORT ?? DEFAULT_BACKEND_PORT,
    shouldStartBackend: environment.MOBILE_START_BACKEND !== '0',
    shouldUseNgrok: environment.MOBILE_USE_NGROK === '1',
    shouldTunnelExpo: environment.MOBILE_EXPO_TUNNEL === '1',
    authScheme:
      environment.EXPO_PUBLIC_AUTH_SCHEME ?? environment.EXPO_AUTH_SCHEME ?? DEFAULT_AUTH_SCHEME,
  };
}

function createLocalServiceEnvironment(rootEnvironment, environment, lanHost, ngrokURL) {
  const authScheme =
    environment.EXPO_PUBLIC_AUTH_SCHEME ??
    rootEnvironment.EXPO_PUBLIC_AUTH_SCHEME ??
    rootEnvironment.EXPO_AUTH_SCHEME ??
    DEFAULT_AUTH_SCHEME;
  const lanUrl = (url, protocol) => {
    const parsed = new URL(url);
    return `${protocol}://${lanHost}:${parsed.port}`;
  };
  return {
    ...rootEnvironment,
    ...environment,
    BETTER_AUTH_URL: ngrokURL,
    BETTER_AUTH_JWT_ISSUER: ngrokURL,
    EXPO_PUBLIC_AUTH_URL: ngrokURL,
    NEXT_PUBLIC_AUTH_URL: ngrokURL,
    NEXT_PUBLIC_BETTER_AUTH_URL: ngrokURL,
    PLAN_ORCHESTRATOR_WS_URL:
      environment.PLAN_ORCHESTRATOR_WS_URL ??
      rootEnvironment.PLAN_ORCHESTRATOR_WS_URL ??
      lanUrl(DEFAULT_PLAN_ORCHESTRATOR_URL, 'ws'),
    CODEGEN_ORCHESTRATOR_WS_URL:
      environment.CODEGEN_ORCHESTRATOR_WS_URL ??
      rootEnvironment.CODEGEN_ORCHESTRATOR_WS_URL ??
      lanUrl(DEFAULT_CODEGEN_ORCHESTRATOR_URL, 'ws'),
    CODEGENERATION_CONTROL_URL:
      environment.CODEGENERATION_CONTROL_URL ??
      rootEnvironment.CODEGENERATION_CONTROL_URL ??
      lanUrl(DEFAULT_CODEGENERATION_CONTROL_URL, 'http'),
    BETTER_AUTH_TRUSTED_ORIGINS: mergeOrigins(
      rootEnvironment.BETTER_AUTH_TRUSTED_ORIGINS,
      environment.BETTER_AUTH_TRUSTED_ORIGINS,
      ngrokURL,
      rootEnvironment.NEXT_PUBLIC_WEB_URL,
      environment.NEXT_PUBLIC_WEB_URL,
      `${authScheme}://`
    ),
    BACKEND_ALLOWED_ORIGINS: mergeOrigins(
      rootEnvironment.BACKEND_ALLOWED_ORIGINS,
      environment.BACKEND_ALLOWED_ORIGINS,
      rootEnvironment.NEXT_PUBLIC_WEB_URL,
      environment.NEXT_PUBLIC_WEB_URL,
      ...DEFAULT_BACKEND_ALLOWED_ORIGINS
    ),
  };
}

module.exports = {
  readDevelopmentConfiguration,
  readMobileDevelopmentConfiguration,
  createLocalServiceEnvironment,
};
