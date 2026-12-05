import { createHmac } from 'node:crypto';

import { describe, expect, test } from 'bun:test';

import {
  createCodeGenerationSandboxControlToken,
  createCodeGenerationStreamToken,
  createPlanStreamToken,
  verifyCodeGenerationSandboxControlToken,
  verifyCodeGenerationStreamToken,
  verifyPlanStreamToken,
  withoutComponentSources,
} from '@repo/service-integrations/src/plans/index.ts';

import type { GeneratedPlan, RetrievedComponent } from '@repo/shared-types';

const COMPONENT: RetrievedComponent = {
  componentType: 'HeroSection',
  category: 'Components',
  title: 'Floating icons hero',
  source: 'Components/HeroSection/1.md',
  similarity: 0.8,
  impactWeight: 1,
  score: 0.8,
  priority: 1,
  excerpt: 'A hero with floating icons',
  content: 'export function Hero() { return <section />; }',
};

describe('withoutComponentSources', () => {
  test('clears each component source but keeps its metadata, excerpt and the rest of the plan', () => {
    const plan: GeneratedPlan = {
      title: 'Landing page',
      summary: 'A landing page.',
      sections: [{ title: 'Hero', items: ['Headline'] }],
      components: [COMPONENT],
      designMarkdown: '# Design',
    };

    const publicPlan = withoutComponentSources(plan);

    expect(publicPlan).toEqual({ ...plan, components: [{ ...COMPONENT, content: '' }] });
    expect(plan.components?.[0]?.content).toBe(COMPONENT.content);
  });

  test('returns a plan without components unchanged', () => {
    const plan: GeneratedPlan = { title: 'Stub', summary: 'Build mode.', sections: [] };

    expect(withoutComponentSources(plan)).toEqual(plan);
  });
});

const TOKEN_SECRET = 'stream-token-test-secret-0123456789abcdef';
const NOW = new Date('2026-11-28T12:00:00.000Z');
const LATER = '2026-11-28T13:00:00.000Z';

/** Signs any payload with the real token scheme: a validly signed token whose content we choose. */
function signedToken(payload: unknown): string {
  const encoded = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = createHmac('sha256', TOKEN_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${signature}`;
}

const options = { secret: TOKEN_SECRET, now: NOW };
const ids = { jobId: 'job-1', codeGenerationId: 'cg-1', planId: 'plan-1', userId: 'user-1' };

describe('stream token payload validation', () => {
  test('genuine plan, codegen stream and sandbox control tokens still verify', () => {
    const plan = createPlanStreamToken(ids, options).token;
    const codegen = createCodeGenerationStreamToken(ids, options).token;
    const control = createCodeGenerationSandboxControlToken(ids, options).token;

    expect(verifyPlanStreamToken(plan, { jobId: 'job-1' }, options)).toMatchObject({
      planId: 'plan-1',
      userId: 'user-1',
    });
    expect(verifyCodeGenerationStreamToken(codegen, { jobId: 'job-1' }, options)).toMatchObject({
      codeGenerationId: 'cg-1',
    });
    expect(
      verifyCodeGenerationSandboxControlToken(control, { codeGenerationId: 'cg-1' }, options)
    ).toMatchObject({ planId: 'plan-1' });
  });

  test('a signed plan token without a userId is rejected', () => {
    const token = signedToken({ jobId: 'job-1', planId: 'plan-1', expiresAt: LATER, nonce: 'n' });

    expect(verifyPlanStreamToken(token, { jobId: 'job-1' }, options)).toBeNull();
  });

  test('a signed plan token whose planId is not a string is rejected', () => {
    const token = signedToken({
      jobId: 'job-1',
      planId: { $ne: null },
      userId: 'user-1',
      expiresAt: LATER,
      nonce: 'n',
    });

    expect(verifyPlanStreamToken(token, { jobId: 'job-1' }, options)).toBeNull();
  });

  test('a signed codegen stream token without a codeGenerationId is rejected', () => {
    const token = signedToken({
      jobId: 'job-1',
      planId: 'plan-1',
      userId: 'user-1',
      expiresAt: LATER,
      nonce: 'n',
    });

    expect(verifyCodeGenerationStreamToken(token, { jobId: 'job-1' }, options)).toBeNull();
  });

  test('a signed sandbox control token with an empty userId is rejected', () => {
    const token = signedToken({ ...ids, userId: '', expiresAt: LATER, nonce: 'n' });

    expect(
      verifyCodeGenerationSandboxControlToken(token, { codeGenerationId: 'cg-1' }, options)
    ).toBeNull();
  });

  test('a signed token whose payload is JSON null or an array is rejected', () => {
    expect(verifyPlanStreamToken(signedToken(null), { jobId: 'job-1' }, options)).toBeNull();
    expect(
      verifyCodeGenerationStreamToken(signedToken([]), { jobId: 'job-1' }, options)
    ).toBeNull();
  });

  test('a signed token with every field still expires', () => {
    const token = signedToken({ ...ids, expiresAt: '2026-11-28T11:00:00.000Z', nonce: 'n' });

    expect(verifyPlanStreamToken(token, { jobId: 'job-1' }, options)).toBeNull();
  });

  test('a token of one kind never verifies as another kind, even with matching ids', () => {
    const plan = createPlanStreamToken(ids, options).token;
    const codegen = createCodeGenerationStreamToken(ids, options).token;
    const control = createCodeGenerationSandboxControlToken(ids, options).token;

    // A 24 h sandbox control token must not open the codegen or plan stream, and back.
    expect(verifyCodeGenerationStreamToken(control, { jobId: 'job-1' }, options)).toBeNull();
    expect(verifyPlanStreamToken(control, { jobId: 'job-1' }, options)).toBeNull();
    expect(
      verifyCodeGenerationSandboxControlToken(codegen, { codeGenerationId: 'cg-1' }, options)
    ).toBeNull();
    expect(verifyPlanStreamToken(codegen, { jobId: 'job-1' }, options)).toBeNull();
    expect(verifyCodeGenerationStreamToken(plan, { jobId: 'job-1' }, options)).toBeNull();
  });

  test('a token minted before the kind claim existed still verifies until it expires', () => {
    const token = signedToken({ ...ids, expiresAt: LATER, nonce: 'n' });

    expect(verifyCodeGenerationStreamToken(token, { jobId: 'job-1' }, options)).toMatchObject({
      codeGenerationId: 'cg-1',
    });
  });
});
