import type {
  CodeGenerationStreamEvent,
  CodeGenerationWorkerJob,
  GeneratedCodeAction,
  GeneratedCodeFile,
} from '@repo/config';

export function getLanguageFromPath(filePath: string) {
  const ext = filePath.split('.').pop()?.toLowerCase() || '';
  const langMap: Record<string, string> = {
    css: 'css',
    html: 'html',
    js: 'javascript',
    jsx: 'javascript',
    json: 'json',
    md: 'markdown',
    py: 'python',
    sh: 'shell',
    ts: 'typescript',
    tsx: 'typescript',
  };

  return langMap[ext] || 'plaintext';
}

function decodeEntities(value: string) {
  return value
    .replaceAll('&quot;', '"')
    .replaceAll('&apos;', "'")
    .replaceAll('&gt;', '>')
    .replaceAll('&lt;', '<')
    .replaceAll('&amp;', '&');
}

function parseAttributes(value: string) {
  const attrs: Record<string, string> = {};
  const regex = /([A-Za-z_:][-A-Za-z0-9_:.]*)="([^"]*)"/g;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(value))) {
    attrs[match[1] ?? ''] = decodeEntities(match[2] ?? '');
  }

  return attrs;
}

function normalizeActionType(value?: string): GeneratedCodeAction['type'] {
  if (
    value === 'chatbot-header' ||
    value === 'chatbot-footer' ||
    value === 'shell' ||
    value === 'file'
  ) {
    return value;
  }

  return 'shell';
}

export class CompletedActionParser {
  parse(xml: string) {
    const actions: GeneratedCodeAction[] = [];
    const actionRegex =
      /<boltAction\b([^>]*)>\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*<\/boltAction>/g;
    let actionIndex = 0;
    let match: RegExpExecArray | null;

    while ((match = actionRegex.exec(xml))) {
      const attrs = parseAttributes(match[1] ?? '');
      const type = normalizeActionType(attrs.type);
      const action: GeneratedCodeAction = {
        id: `action-${actionIndex}`,
        type,
        filePath: attrs.filePath,
        content: match[2] ?? '',
      };
      actions.push(action);
      actionIndex += 1;
    }

    const files = actions
      .filter((action) => action.type === 'file' && action.filePath)
      .map(
        (action): GeneratedCodeFile => ({
          path: action.filePath ?? '',
          content: action.content.trim(),
          language: getLanguageFromPath(action.filePath ?? ''),
        })
      );

    return { actions, files };
  }
}

export class ArtifactMetadataParser {
  private buffer = '';
  private hasPublishedMetadata = false;

  constructor(
    private readonly job: CodeGenerationWorkerJob,
    private readonly onEvent: (
      event: CodeGenerationStreamEvent
    ) => Promise<void>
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

export const completedActionParser = new CompletedActionParser();

export function parseCompletedActions(xml: string) {
  return completedActionParser.parse(xml);
}
