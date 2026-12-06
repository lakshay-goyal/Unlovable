import type { GeneratedPlanSection, PlanStreamEvent, PromptPlan } from '@repo/shared-types';
import type {
  PlanStreamAction,
  PlanStreamState,
} from '@repo/shared-types/client-state/plan-stream/plan-stream-reducer';

const terminalPlanStatuses = new Set(['completed', 'failed']);

/** Shown instead of a stored error that reads like internal detail rather than a sentence. */
export const GENERIC_PLAN_ERROR_MESSAGE =
  "We couldn't finish planning this idea. Please try again in a moment.";

const INTERNAL_ERROR_PATTERN =
  /^\s*[[{]|"(?:code|path|origin)"\s*:|\b(?:ZodError|TypeError|ReferenceError|SyntaxError|ECONNREFUSED|ETIMEDOUT|OPENROUTER_API_KEY|finish reason|stack)\b|\n\s+at\s/i;

/**
 * Plans failed before the worker sanitised its messages still hold raw error text (schema issue
 * arrays, provider replies). Show the user a plain sentence for those; keep real messages as is.
 */
export function toUserFacingPlanError(message: string | null | undefined): string | null {
  if (!message) {
    return null;
  }
  return INTERNAL_ERROR_PATTERN.test(message) ? GENERIC_PLAN_ERROR_MESSAGE : message;
}

export function isTerminalPlanStatus(status: string): boolean {
  return terminalPlanStatuses.has(status);
}

function compactSections(slots: (GeneratedPlanSection | null)[]): GeneratedPlanSection[] {
  return slots.filter((section): section is GeneratedPlanSection => section !== null);
}

function slotsFromSections(sections: GeneratedPlanSection[] | undefined) {
  return sections ? [...sections] : [];
}

/** Builds the state for a plan the client already has (SSR, a fetch, or nothing yet). */
export function createPlanStreamState(plan: PromptPlan | null = null): PlanStreamState {
  const sectionSlots = slotsFromSections(plan?.generatedPlan?.sections);

  return {
    plan,
    status: plan?.status ?? 'saved',
    workerId: plan?.workerId ?? null,
    queryValidation: plan?.queryValidation ?? null,
    queryMeaning: plan?.queryMeaning ?? null,
    enhancedPrompt: plan?.queryMeaning?.enhancedPrompt ?? '',
    sectionSlots,
    sections: compactSections(sectionSlots),
    generatedPlan: plan?.generatedPlan ?? null,
    retrievedComponents: plan?.generatedPlan?.components ?? [],
    designMarkdown: plan?.generatedPlan?.designMarkdown ?? '',
    errorMessage: toUserFacingPlanError(plan?.errorMessage),
  };
}

/**
 * A freshly loaded plan replaces the state. When it is the same plan and the saved row
 * lacks a field the stream already delivered (the row is written after the event), the
 * streamed value is kept instead of being wiped.
 */
function applyLoadedPlan(state: PlanStreamState, plan: PromptPlan): PlanStreamState {
  const loaded = createPlanStreamState(plan);

  if (state.plan?.id !== plan.id) {
    return loaded;
  }

  // A row read before the stream finished the plan is older than what the client shows.
  if (isTerminalPlanStatus(state.status) && !isTerminalPlanStatus(loaded.status)) {
    return state;
  }

  const hasSavedPlan = Boolean(plan.generatedPlan);

  return {
    ...loaded,
    workerId: loaded.workerId ?? state.workerId,
    queryValidation: loaded.queryValidation ?? state.queryValidation,
    queryMeaning: loaded.queryMeaning ?? state.queryMeaning,
    enhancedPrompt: loaded.enhancedPrompt || state.enhancedPrompt,
    sectionSlots: hasSavedPlan ? loaded.sectionSlots : state.sectionSlots,
    sections: hasSavedPlan ? loaded.sections : state.sections,
    generatedPlan: loaded.generatedPlan ?? state.generatedPlan,
    retrievedComponents: loaded.retrievedComponents.length
      ? loaded.retrievedComponents
      : state.retrievedComponents,
    designMarkdown: loaded.designMarkdown || state.designMarkdown,
  };
}

function running(state: PlanStreamState, workerId: string): PlanStreamState {
  return { ...state, status: 'running', workerId };
}

function applyStreamEvent(state: PlanStreamState, event: PlanStreamEvent): PlanStreamState {
  // A late event must not reopen a plan that already finished.
  if (isTerminalPlanStatus(state.status) && event.type !== 'completed' && event.type !== 'error') {
    return state;
  }

  switch (event.type) {
    case 'heartbeat':
      return state;
    case 'queued':
      return { ...state, status: 'queued' };
    case 'claimed':
      return running(state, event.workerId);
    case 'query_validation':
      return {
        ...running(state, event.workerId),
        queryValidation: event.validation,
        enhancedPrompt: '',
      };
    case 'query_meaning_delta':
      return {
        ...running(state, event.workerId),
        enhancedPrompt: state.enhancedPrompt + event.delta,
      };
    case 'query_meaning':
      return {
        ...running(state, event.workerId),
        queryMeaning: event.meaning,
        enhancedPrompt: state.enhancedPrompt || event.meaning.enhancedPrompt,
      };
    case 'components_retrieved':
      return {
        ...running(state, event.workerId),
        retrievedComponents: event.components,
        designMarkdown: '',
      };
    case 'design_doc_delta':
      return {
        ...running(state, event.workerId),
        designMarkdown: state.designMarkdown + event.delta,
      };
    case 'design_doc':
      return {
        ...running(state, event.workerId),
        retrievedComponents: event.design.components,
        // The final document is authoritative (it may be the fallback after a failed stream).
        designMarkdown: event.design.markdown || state.designMarkdown,
      };
    case 'chunk': {
      const sectionSlots = [...state.sectionSlots];

      while (sectionSlots.length < event.chunkIndex) {
        sectionSlots.push(null);
      }

      sectionSlots[event.chunkIndex] = event.content;

      return {
        ...running(state, event.workerId),
        sectionSlots,
        sections: compactSections(sectionSlots),
        errorMessage: null,
      };
    }
    case 'completed': {
      const sectionSlots = slotsFromSections(event.plan.sections);

      return {
        ...state,
        status: 'completed',
        workerId: event.workerId,
        generatedPlan: event.plan,
        sectionSlots,
        sections: compactSections(sectionSlots),
        retrievedComponents: event.plan.components?.length
          ? event.plan.components
          : state.retrievedComponents,
        designMarkdown: event.plan.designMarkdown || state.designMarkdown,
        errorMessage: null,
      };
    }
    case 'error':
      return { ...state, status: 'failed', errorMessage: toUserFacingPlanError(event.message) };
  }
}

/** Pure reducer shared by the web plan page and the mobile execution screen (`useReducer`). */
export function planStreamReducer(
  state: PlanStreamState,
  action: PlanStreamAction
): PlanStreamState {
  switch (action.type) {
    case 'plan_loaded':
      return applyLoadedPlan(state, action.plan);
    case 'stream_event':
      return applyStreamEvent(state, action.event);
    case 'error_message_set':
      return state.errorMessage === action.message
        ? state
        : { ...state, errorMessage: action.message };
  }
}
