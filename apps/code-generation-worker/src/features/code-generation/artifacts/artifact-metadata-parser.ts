import { parseAttributes } from './xml-attributes';

import type { CodeGenerationStreamEvent, CodeGenerationWorkerJob } from '@repo/shared-types';

export class ArtifactMetadataParser {
  private buffer = '';
  private hasPublishedMetadata = false;

  constructor(
    private readonly job: CodeGenerationWorkerJob,
    private readonly onEvent: (event: CodeGenerationStreamEvent) => Promise<void>
  ) {}

  async push(delta: string) {
    this.buffer += delta;
    await this.publishMetadataIfReady();
    if (this.buffer.length > 4096) {
      this.buffer = this.buffer.slice(-4096);
    }
  }

  private async publishMetadataIfReady() {
    if (this.hasPublishedMetadata) {
      return;
    }

    const artifactMatch = this.buffer.match(/<boltArtifact\b([^>]*)>/);

    if (!artifactMatch) {
      return;
    }

    const attrs = parseAttributes(artifactMatch[1] ?? '');
    this.hasPublishedMetadata = true;
    await this.onEvent({
      type: 'artifact_metadata',
      jobId: this.job.jobId,
      codeGenerationId: this.job.codeGenerationId,
      planId: this.job.planId,
      workerId: this.job.workerId,
      artifactId: attrs.id ?? this.job.codeGenerationId,
      title: attrs.title ?? 'Generated code',
      createdAt: new Date().toISOString(),
    });
  }
}
