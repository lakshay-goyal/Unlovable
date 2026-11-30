/** Ledger that keeps every entry in memory so tests can read the rows a call wrote. */
/** Ledger that keeps every entry in memory so tests can read the rows a call wrote. */
import type {
  LlmCallLedger,
  LlmCallLedgerEntry,
} from '@repo/shared-types/code-generation-worker/features/llm/ledger/llm-call-ledger-repository';

export class RecordingLlmCallLedger implements LlmCallLedger {
  readonly entries: LlmCallLedgerEntry[] = [];

  async recordLlmCall(entry: LlmCallLedgerEntry): Promise<void> {
    this.entries.push(entry);
  }
}

/** Ledger whose insert always fails, as if Postgres were down. */
export class FailingLlmCallLedger implements LlmCallLedger {
  insertAttempts = 0;

  async recordLlmCall(): Promise<void> {
    this.insertAttempts += 1;
    throw new Error('connect ECONNREFUSED 127.0.0.1:5432');
  }
}

export type CollectedLogLine = {
  level: string;
  stage: string;
  fields: Record<string, unknown>;
};

/** Logger with the logGenerationPipelineEvent signature that keeps every line for inspection. */
export class CollectingLogger {
  readonly lines: CollectedLogLine[] = [];

  readonly log = (level: string, stage: string, fields: Record<string, unknown> = {}): void => {
    this.lines.push({ level, stage, fields });
  };

  stages(): string[] {
    return this.lines.map((line) => line.stage);
  }
}
