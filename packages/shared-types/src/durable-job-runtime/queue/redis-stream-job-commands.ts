import type { PipelineLogLevel } from '../index';
import type { RedisCommandClient, Clock } from './job-queue-types';

export type StreamCommandContext = {
  client: RedisCommandClient;
  streamKey: string;
  groupName: string;
  clock: Clock;
  log(level: PipelineLogLevel, stage: string, fields: Record<string, string | number>): void;
};
