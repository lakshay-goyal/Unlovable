import { describe, expect, test } from 'bun:test';

import { buildCreateJobPayload } from './__test-helpers__/create-job-payload';
import {
  CREATE_CONTINUATION_BOUNDARY_TAG,
  CREATE_PROMPT_VERSION,
  buildCreateGenerationMessages,
  buildCreateGenerationSystemPrompt,
} from 'codegeneration/src/features/codegen/create-prompts.ts';

const cdataRule =
  "If a file's content contains the text ]]> write it as ]]]]><![CDATA[> so the CDATA section does not end early.";

describe('create generation prompts', () => {
  // TP05 (R8)
  test('TP05 create messages hold the stack prompt with the CDATA rule and the user JSON with query, plan and meaning', () => {
    const payload = buildCreateJobPayload({ techStack: 'nextjs' });

    const messages = buildCreateGenerationMessages(payload);

    expect(messages).toHaveLength(2);
    const [systemMessage, userMessage] = messages;
    expect(systemMessage?.role).toBe('system');
    expect(systemMessage?.content).toBe(buildCreateGenerationSystemPrompt('nextjs'));
    expect(systemMessage?.content).toContain(cdataRule);
    expect(systemMessage?.content).toContain('Next.js-specific rules:');
    expect(userMessage?.role).toBe('user');
    const userJson = JSON.parse(userMessage?.content ?? '{}') as Record<string, unknown>;
    expect(userJson.userQuery).toBe(payload.prompt);
    expect(userJson.techStack).toBe('nextjs');
    expect(userJson.mode).toBe(payload.mode);
    expect(userJson.approvedPlan).toEqual(payload.generatedPlan);
    expect(userJson.queryMeaning).toEqual(payload.queryMeaning);
    expect(typeof userJson.requiredOutput).toBe('string');
  });

  test('TP05 each stack gets its own rules and every stack keeps the CDATA rule', () => {
    const reactPrompt = buildCreateGenerationSystemPrompt('reactjs');
    const nativePrompt = buildCreateGenerationSystemPrompt('react-native');

    expect(reactPrompt).toContain('React-specific rules:');
    expect(reactPrompt).toContain(cdataRule);
    expect(nativePrompt).toContain(cdataRule);
    expect(nativePrompt).not.toContain('React-specific rules:');
    expect(nativePrompt).not.toContain('Next.js-specific rules:');
  });

  test('TP05 the prompt version and continuation boundary tag are fixed', () => {
    expect(CREATE_PROMPT_VERSION).toBe('create@1');
    expect(CREATE_CONTINUATION_BOUNDARY_TAG).toBe('</boltAction>');
  });
});
