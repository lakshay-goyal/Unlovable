import { INVALID_QUERY_MESSAGE } from '@repo/utils/config/plan-generation';

import type { QueryValidationResult } from '@repo/shared-types';
import type { ModelValidationVerdict } from '@repo/shared-types/plan-generation-worker/features/plans/prompt-analysis/plan-prompt-validation-verdict';
import type { RawValidation } from '@repo/validation-schemas';

// Turns the validation model's reply into a final verdict. The rule: a prompt that describes a
// website, web app, or UI is accepted, with or without a verb, unless the model flagged it as
// unsafe. The model is the judge for prompts with no web/UI subject; the keyword check only keeps
// a vague or misphrased model rejection from turning a genuine request away.

const DEFAULT_CONFIDENCE = 0.8;
const ACCEPTED_REASON = 'The query is valid for website, web app, or UI generation.';

const ACCEPT_WORDS = new Set([
  'valid',
  'true',
  'yes',
  'accept',
  'accepted',
  'approve',
  'approved',
  'allow',
  'allowed',
  'ok',
  'pass',
  'passed',
]);
const REJECT_WORDS = new Set([
  'invalid',
  'false',
  'no',
  'reject',
  'rejected',
  'deny',
  'denied',
  'refuse',
  'refused',
  'fail',
  'failed',
  'block',
  'blocked',
]);

/** Rejections for these reasons stand even when the prompt names a website or UI. */
const SAFETY_REJECTION_PATTERN =
  /unsafe|abus|illegal|credential|phish|malware|exploit|harm|hate|harass|sexual|nsfw|violen|weapon|fraud|scam|spam|pirac|terror|extremis/i;

/** A noun that makes a prompt a website, web app, or UI request ("SaaS dashboard", "recipe app"). */
const WEB_UI_SUBJECT_PATTERN =
  /\b(?:web\s*sites?|websites?|sites?|web\s*apps?|webapps?|apps?|applications?|landing\s*pages?|home\s*pages?|homepages?|pages?|front[\s-]?ends?|ui|ux|user\s*interfaces?|interfaces?|screens?|components?|dashboards?|forms?|layouts?|portfolios?|saas|admin\s*panels?|panels?|design\s*systems?|blogs?|stores?|shops?|storefronts?|e-?commerce|marketplaces?|portals?|crm|cms|trackers?|platforms?|clones?|widgets?|navbars?|sidebars?|modals?|checkouts?|log\s*in|login|sign\s*up|signup|onboarding|kanban|to-?do|calendars?|editors?|galler(?:y|ies)|charts?|kpis?|feeds?|profiles?|pricing|hero\s*sections?)\b/i;

/** Questions and chat ("what is a website?") are not build requests even when they name one. */
const CONVERSATIONAL_OPENING_PATTERN =
  /^\s*(?:what|who|why|when|where|explain|define|tell\s+me)\b/i;

function toVerdict(value: unknown): ModelValidationVerdict {
  if (value === true) return 'accept';
  if (value === false) return 'reject';
  if (typeof value !== 'string') return 'unknown';
  const word = value.trim().toLowerCase();
  if (ACCEPT_WORDS.has(word)) return 'accept';
  if (REJECT_WORDS.has(word)) return 'reject';
  return 'unknown';
}

/** Read the model's verdict from any field it used; any rejecting field wins over an accepting one. */
export function readModelVerdict(raw: RawValidation): ModelValidationVerdict {
  const verdicts = [raw.status, raw.isValid, raw.valid, raw.verdict, raw.decision].map(toVerdict);
  if (verdicts.includes('reject')) return 'reject';
  if (verdicts.includes('accept')) return 'accept';
  return 'unknown';
}

/** True when the prompt names a website, web app, or UI subject and is not a question. */
export function describesWebUiRequest(query: string): boolean {
  const trimmed = query.trim();
  if (trimmed.split(/\s+/).length < 2) return false;
  if (CONVERSATIONAL_OPENING_PATTERN.test(trimmed)) return false;
  return WEB_UI_SUBJECT_PATTERN.test(trimmed);
}

function isSafetyRejection(raw: RawValidation): boolean {
  const evidence = [...(raw.rejectedCategories ?? []), raw.reason ?? ''].join(' ');
  return SAFETY_REJECTION_PATTERN.test(evidence);
}

function acceptedValidation(query: string, raw?: RawValidation): QueryValidationResult {
  const modelAccepted = raw !== undefined && readModelVerdict(raw) === 'accept';
  return {
    status: 'valid',
    isValid: true,
    confidence: raw?.confidence ?? DEFAULT_CONFIDENCE,
    reason: modelAccepted && raw.reason ? raw.reason.slice(0, 400) : ACCEPTED_REASON,
    normalizedQuery:
      (modelAccepted ? raw.normalizedQuery : undefined)?.slice(0, 1_000) ?? query.slice(0, 1_000),
    rejectedCategories: [],
  };
}

function rejectedValidation(query: string, raw?: RawValidation): QueryValidationResult {
  const categories = (raw?.rejectedCategories ?? [])
    .map((category) => category.trim().slice(0, 80))
    .filter(Boolean)
    .slice(0, 8);
  return {
    status: 'invalid',
    isValid: false,
    confidence: raw?.confidence ?? DEFAULT_CONFIDENCE,
    reason: raw?.reason?.slice(0, 400) ?? INVALID_QUERY_MESSAGE,
    normalizedQuery: query.slice(0, 1_000) || 'Invalid query',
    rejectedCategories: categories.length > 0 ? categories : ['invalid-query'],
  };
}

/**
 * Decide the final validation from the model's parsed reply (`undefined` when the reply was not
 * readable JSON). Returns `undefined` when neither the model nor the prompt settles it, so the
 * caller fails the job instead of telling a user their genuine request is invalid.
 */
export function decideQueryValidation(
  query: string,
  raw: RawValidation | undefined
): QueryValidationResult | undefined {
  const verdict = raw ? readModelVerdict(raw) : 'unknown';
  const webUiRequest = describesWebUiRequest(query);

  if (verdict === 'accept') return acceptedValidation(query, raw);
  if (verdict === 'reject') {
    if (raw && isSafetyRejection(raw)) return rejectedValidation(query, raw);
    return webUiRequest ? acceptedValidation(query) : rejectedValidation(query, raw);
  }
  return webUiRequest ? acceptedValidation(query) : undefined;
}
