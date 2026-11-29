import { describe, expect, test } from 'bun:test';
import { getTableConfig, type PgTable } from 'drizzle-orm/pg-core';

import { codeGeneration, promptPlan } from '@repo/database/src/schema/auth.ts';
import {
  llmCall,
  previewSession,
  project,
  revision,
  thread,
  turn,
} from '@repo/database/src/schema/projects.ts';

function columnNames(table: PgTable): string[] {
  return getTableConfig(table)
    .columns.map((column) => column.name)
    .sort();
}

function indexByName(table: PgTable, indexName: string) {
  return getTableConfig(table).indexes.find((index) => index.config.name === indexName);
}

function indexedColumnNames(table: PgTable, indexName: string): string[] {
  const index = indexByName(table, indexName);
  return (index?.config.columns ?? []).map((column) =>
    'name' in column ? String(column.name) : ''
  );
}

describe('project schema module', () => {
  // TP01 (R1)
  test('TP01 declares the six project tables with the documented column names', () => {
    expect(getTableConfig(project).name).toBe('project');
    expect(columnNames(project)).toEqual(
      [
        'id',
        'user_id',
        'name',
        'tech_stack',
        'head_revision_id',
        'origin_plan_id',
        'design_system_key',
        'created_at',
        'updated_at',
        'archived_at',
      ].sort()
    );

    expect(getTableConfig(thread).name).toBe('thread');
    expect(columnNames(thread)).toEqual(
      ['id', 'project_id', 'title', 'created_at', 'updated_at'].sort()
    );

    expect(getTableConfig(turn).name).toBe('turn');
    expect(columnNames(turn)).toEqual(
      [
        'id',
        'project_id',
        'thread_id',
        'user_id',
        'kind',
        'status',
        'job_id',
        'user_message',
        'assistant_summary',
        'plan_id',
        'code_generation_id',
        'base_revision_id',
        'result_revision_id',
        'parent_turn_id',
        'repair_attempt',
        'turn_xml_key',
        'failure_reason',
        'error_message',
        'started_at',
        'completed_at',
        'created_at',
        'updated_at',
      ].sort()
    );

    expect(getTableConfig(revision).name).toBe('revision');
    expect(columnNames(revision)).toEqual(
      [
        'id',
        'project_id',
        'number',
        'parent_revision_id',
        'turn_id',
        'source',
        'snapshot_key',
        'manifest_key',
        'patch_key',
        'sha256',
        'bytes',
        'file_count',
        'build_status',
        'created_at',
      ].sort()
    );

    expect(getTableConfig(previewSession).name).toBe('preview_session');
    expect(columnNames(previewSession)).toEqual(
      [
        'id',
        'project_id',
        'user_id',
        'revision_id',
        'sandbox_id',
        'template_alias',
        'status',
        'preview_url',
        'port',
        'package_json_sha256',
        'last_heartbeat_at',
        'error_message',
        'started_at',
        'ready_at',
        'paused_at',
        'ended_at',
        'created_at',
        'updated_at',
      ].sort()
    );

    expect(getTableConfig(llmCall).name).toBe('llm_call');
    expect(columnNames(llmCall)).toEqual(
      [
        'id',
        'turn_id',
        'code_generation_id',
        'purpose',
        'model',
        'prompt_version',
        'status',
        'finish_reason',
        'input_tokens',
        'output_tokens',
        'cost_usd',
        'latency_ms',
        'time_to_first_token_ms',
        'continuation_count',
        'error_message',
        'created_at',
      ].sort()
    );
  });

  // TP02 (R1, E13)
  test('TP02 allows only one queued or running turn per project through a partial unique index', () => {
    const index = indexByName(turn, 'turn_one_active_per_project_idx');

    expect(index).toBeDefined();
    expect(index?.config.unique).toBe(true);
    expect(indexedColumnNames(turn, 'turn_one_active_per_project_idx')).toEqual(['project_id']);
    expect(index?.config.where).toBeDefined();
  });

  // TP03 (R1, E14)
  test('TP03 allows only one creating, ready or paused preview session per project', () => {
    const index = indexByName(previewSession, 'preview_session_one_active_per_project_idx');

    expect(index).toBeDefined();
    expect(index?.config.unique).toBe(true);
    expect(
      indexedColumnNames(previewSession, 'preview_session_one_active_per_project_idx')
    ).toEqual(['project_id']);
    expect(index?.config.where).toBeDefined();
  });

  // TP04 (R2)
  test('TP04 code_generation gains nullable project_id and turn_id plus the new lookup indexes', () => {
    const columns = getTableConfig(codeGeneration).columns;
    const projectIdColumn = columns.find((column) => column.name === 'project_id');
    const turnIdColumn = columns.find((column) => column.name === 'turn_id');

    expect(projectIdColumn?.notNull).toBe(false);
    expect(turnIdColumn?.notNull).toBe(false);
    expect(
      getTableConfig(codeGeneration).foreignKeys.map((key) => key.reference().columns[0]?.name)
    ).not.toContain('project_id');

    expect(indexedColumnNames(codeGeneration, 'code_generation_user_created_idx')).toEqual([
      'user_id',
      'created_at',
    ]);
    expect(indexedColumnNames(codeGeneration, 'code_generation_plan_idx')).toEqual(['plan_id']);
    expect(indexedColumnNames(codeGeneration, 'code_generation_project_idx')).toEqual([
      'project_id',
    ]);
    expect(indexedColumnNames(promptPlan, 'prompt_plan_user_created_idx')).toEqual([
      'user_id',
      'created_at',
    ]);
  });
});
