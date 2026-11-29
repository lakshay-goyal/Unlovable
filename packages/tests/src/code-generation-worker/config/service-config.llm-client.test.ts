import { readFileSync } from 'node:fs';
import path from 'node:path';

import { describe, expect, test } from 'bun:test';

import { readServiceConfiguration } from '@repo/utils/config/code-generation-service';

import { repositoryRoot } from '../../support/paths';

// Review 05 F1/F2: configuration added by spec 05 (attribution headers, ledger write timeout).

const llmClientVariableNames = [
  'OPENROUTER_SITE_URL',
  'OPENROUTER_SITE_NAME',
  'LLM_LEDGER_TIMEOUT_MS',
];

function errorMessageOf(run: () => unknown): string {
  try {
    run();
  } catch (error) {
    return error instanceof Error ? error.message : String(error);
  }
  return '';
}

describe('codeGeneration LLM client configuration', () => {
  test('an empty environment gives the attribution and ledger-timeout defaults', () => {
    const configuration = readServiceConfiguration({});

    expect(configuration.openRouterSiteUrl).toBe('https://unlovable.local');
    expect(configuration.openRouterSiteName).toBe('Unlovable');
    expect(configuration.llmLedgerTimeoutMs).toBe(2_000);
  });

  test('blank values fall back to the defaults', () => {
    const configuration = readServiceConfiguration({
      OPENROUTER_SITE_URL: '  ',
      OPENROUTER_SITE_NAME: '',
      LLM_LEDGER_TIMEOUT_MS: '',
    });

    expect(configuration.openRouterSiteUrl).toBe('https://unlovable.local');
    expect(configuration.openRouterSiteName).toBe('Unlovable');
    expect(configuration.llmLedgerTimeoutMs).toBe(2_000);
  });

  test('overrides are kept as given, each in its own field', () => {
    const configuration = readServiceConfiguration({
      OPENROUTER_SITE_URL: 'https://example.test',
      OPENROUTER_SITE_NAME: 'Example Site',
      LLM_LEDGER_TIMEOUT_MS: '750',
    });

    expect(configuration.openRouterSiteUrl).toBe('https://example.test');
    expect(configuration.openRouterSiteName).toBe('Example Site');
    expect(configuration.llmLedgerTimeoutMs).toBe(750);
  });

  test('a zero or non-numeric ledger timeout is rejected naming the variable', () => {
    expect(
      errorMessageOf(() => readServiceConfiguration({ LLM_LEDGER_TIMEOUT_MS: '0' }))
    ).toContain('LLM_LEDGER_TIMEOUT_MS');
    expect(
      errorMessageOf(() => readServiceConfiguration({ LLM_LEDGER_TIMEOUT_MS: 'soon' }))
    ).toContain('LLM_LEDGER_TIMEOUT_MS');
  });

  test('every LLM client variable is listed in .env.CodeGeneration.example and turbo.json', () => {
    const exampleFile = readFileSync(
      path.join(repositoryRoot, 'packages/utils/src/env/examples/.env.CodeGeneration.example'),
      'utf8'
    );
    const turbo = JSON.parse(readFileSync(path.join(repositoryRoot, 'turbo.json'), 'utf8')) as {
      globalEnv: string[];
    };
    const exampleNames = new Set(
      exampleFile
        .split('\n')
        .map((line) => line.replace(/^#\s*/, '').split('=')[0]?.trim())
        .filter(Boolean)
    );

    expect(llmClientVariableNames.filter((name) => !exampleNames.has(name))).toEqual([]);
    expect(llmClientVariableNames.filter((name) => !turbo.globalEnv.includes(name))).toEqual([]);
  });
});
