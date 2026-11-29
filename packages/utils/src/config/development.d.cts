type Environment = Record<string, string | undefined>;
export function readDevelopmentConfiguration(
  environment: Environment,
  mobileEnvironment?: Environment
): { backendPort: string };
export function readMobileDevelopmentConfiguration(environment: Environment): {
  backendPort: string;
  shouldStartBackend: boolean;
  shouldUseNgrok: boolean;
  shouldTunnelExpo: boolean;
  authScheme: string;
};
export function createLocalServiceEnvironment(
  rootEnvironment: Environment,
  environment: Environment,
  lanHost: string,
  ngrokURL: string
): Environment;
