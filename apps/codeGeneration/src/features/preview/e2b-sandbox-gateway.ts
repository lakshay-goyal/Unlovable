// Built by spec 08 of feature 001-architecture-revamp. Returns a placeholder so modules that
// create the gateway at import time still load.
import { NotImplementedYetError } from '@repo/types';

import type { SandboxGateway } from './sandbox-gateway';

export function createE2bSandboxGateway(): SandboxGateway {
  return {
    createSandbox: async () => {
      throw new NotImplementedYetError('SandboxGateway.createSandbox', 'spec 08');
    },
    getSandboxState: async () => {
      throw new NotImplementedYetError('SandboxGateway.getSandboxState', 'spec 08');
    },
    connectToSandbox: async () => {
      throw new NotImplementedYetError('SandboxGateway.connectToSandbox', 'spec 08');
    },
    extendSandboxTimeout: async () => {
      throw new NotImplementedYetError('SandboxGateway.extendSandboxTimeout', 'spec 08');
    },
    pauseSandbox: async () => {
      throw new NotImplementedYetError('SandboxGateway.pauseSandbox', 'spec 08');
    },
    killSandbox: async () => {
      throw new NotImplementedYetError('SandboxGateway.killSandbox', 'spec 08');
    },
    writeFiles: async () => {
      throw new NotImplementedYetError('SandboxGateway.writeFiles', 'spec 08');
    },
    deleteFiles: async () => {
      throw new NotImplementedYetError('SandboxGateway.deleteFiles', 'spec 08');
    },
    runCommand: async () => {
      throw new NotImplementedYetError('SandboxGateway.runCommand', 'spec 08');
    },
    startBackgroundCommand: async () => {
      throw new NotImplementedYetError('SandboxGateway.startBackgroundCommand', 'spec 08');
    },
    getPreviewHost: async () => {
      throw new NotImplementedYetError('SandboxGateway.getPreviewHost', 'spec 08');
    },
  };
}
