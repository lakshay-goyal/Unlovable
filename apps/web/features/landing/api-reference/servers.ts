export const backendServer = { url: 'http://localhost:3002', description: 'Backend API' } as const;

export const webServer = { url: 'http://localhost:3001', description: 'Web frontend' } as const;

export const planOrchestratorServer = {
  url: 'http://localhost:3003',
  description: 'Plan orchestrator',
} as const;

export const codegenOrchestratorServer = {
  url: 'http://localhost:3004',
  description: 'Codegen orchestrator',
} as const;

export const sandboxControlServer = {
  url: 'http://localhost:3005',
  description: 'Sandbox control',
} as const;
