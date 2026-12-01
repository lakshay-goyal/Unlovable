import { DEFAULT_IMPACT_WEIGHT } from '@repo/utils/constants/services/plan-generation-worker';

/**
 * Static impact weights for the anchor-ranking pass. Impact captures how much
 * structural weight a component type carries in a page/app — foundational
 * chrome (nav, hero, footer, dashboard shell) outranks decorative blocks — so
 * two components with similar cosine scores are ordered by the difference they
 * make to the build.
 */

/** Weight applied to component types not present in {@link IMPACT_WEIGHTS}. */

/** Keyed by {@link normalizeComponentType} output (lowercased, alphanumerics). */
const IMPACT_WEIGHTS: Record<string, number> = {
  // Global chrome — present on every screen, highest structural impact.
  navbar: 1.6,
  navigation: 1.6,
  header: 1.55,
  footer: 1.4,
  sidebar: 1.4,
  // Above-the-fold conversion drivers.
  herosection: 1.6,
  hero: 1.6,
  cta: 1.2,
  calltoaction: 1.2,
  // Primary content blocks.
  features: 1.3,
  featuresection: 1.3,
  pricing: 1.25,
  pricingsection: 1.25,
  authform: 1.3,
  portfolio: 1.3,
  blog: 1.15,
  howitworks: 1.1,
  // App surfaces.
  dashboard: 1.5,
  chatinterface: 1.45,
  kanban: 1.35,
  productgrid: 1.35,
  settings: 1.2,
  datatable: 1.2,
  table: 1.2,
  stats: 1.05,
  banner: 1,
  // Supporting / social proof.
  testimonials: 1.1,
  testimonialsection: 1.1,
  faq: 1,
  form: 1.15,
  contactform: 1.15,
  newsletter: 0.9,
  team: 0.95,
  // Decorative / secondary.
  card: 0.9,
  gallery: 0.9,
  logocloud: 0.85,
};

/** Normalize a component type to a stable key: lowercase, alphanumerics only. */
export function normalizeComponentType(value: string): string {
  return value.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/** Resolve the impact weight for a component type, defaulting when unknown. */
export function getComponentStructuralImpactWeight(componentType: string): number {
  return IMPACT_WEIGHTS[normalizeComponentType(componentType)] ?? DEFAULT_IMPACT_WEIGHT;
}
