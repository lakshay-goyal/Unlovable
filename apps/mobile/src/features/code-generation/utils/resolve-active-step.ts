import type { CodeGenerationSandboxStatus } from '@repo/backend-api-client';
import type { StageCard } from '@repo/shared-types/mobile/shared/progress/progress-card';
import type { BuildStepIndex } from '@repo/shared-types/mobile/shared/ui/build-process-stepper';

export function resolveActiveStep(
  codegenStatus: string,
  sandboxStatus: CodeGenerationSandboxStatus | null,
  cards: StageCard[]
): BuildStepIndex {
  if (sandboxStatus === 'ready' || codegenStatus === 'completed') {
    return 5;
  }

  if (
    sandboxStatus === 'building' ||
    sandboxStatus === 'starting' ||
    sandboxStatus === 'installing'
  ) {
    return 5;
  }

  if (sandboxStatus === 'creating' || sandboxStatus === 'syncing') {
    return 4;
  }

  const hasImplementation = cards.some(
    (card) => card.id === 'implementation' || card.id.startsWith('stage-') || card.id === 'xml'
  );
  if (hasImplementation) {
    return 3;
  }

  const hasArtifact = cards.some((card) => card.id === 'artifact');
  if (hasArtifact) {
    return 2;
  }

  const hasClaimed = cards.some((card) => card.id === 'build-claimed');
  if (hasClaimed) {
    return 1;
  }

  return 0;
}
