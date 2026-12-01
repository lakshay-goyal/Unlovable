import { describe, expect, test } from 'bun:test';
import { getComponentStructuralImpactWeight } from 'plan-generation-worker/src/features/plans/design-plan-generation/component-structural-impact.ts';

import { DEFAULT_IMPACT_WEIGHT } from '@repo/utils/constants/services/plan-generation-worker';

describe('getComponentStructuralImpactWeight', () => {
  test.each([
    'ChatInterface',
    'Kanban',
    'ProductGrid',
    'Settings',
    'Portfolio',
    'Blog',
    'HowItWorks',
  ])('the library component type %s outranks an unknown type', (componentType) => {
    expect(getComponentStructuralImpactWeight(componentType)).toBeGreaterThan(
      DEFAULT_IMPACT_WEIGHT
    );
  });

  test('page chrome outranks decorative blocks', () => {
    expect(getComponentStructuralImpactWeight('Navbar')).toBeGreaterThan(
      getComponentStructuralImpactWeight('LogoCloud')
    );
  });

  test('matches types regardless of case and separators', () => {
    expect(getComponentStructuralImpactWeight('product-grid')).toBe(
      getComponentStructuralImpactWeight('ProductGrid')
    );
  });

  test('an unknown type gets the default weight', () => {
    expect(getComponentStructuralImpactWeight('Confetti')).toBe(DEFAULT_IMPACT_WEIGHT);
  });
});
