import type {
  GeneratedPlan,
  GeneratedPlanSection,
  PlanStreamEvent,
  PromptPlan,
  QueryMeaning,
  QueryValidationResult,
  RetrievedComponent,
} from '../../index';

/** Live view of one plan, built from the saved plan and then from its stream events. */
export type PlanStreamState = {
  plan: PromptPlan | null;
  status: string;
  workerId: string | null;
  queryValidation: QueryValidationResult | null;
  queryMeaning: QueryMeaning | null;
  enhancedPrompt: string;
  /** Sections indexed by the chunk index the worker sent; holes stay empty until their chunk lands. */
  sectionSlots: (GeneratedPlanSection | null)[];
  /** `sectionSlots` without holes, in chunk order. */
  sections: GeneratedPlanSection[];
  generatedPlan: GeneratedPlan | null;
  retrievedComponents: RetrievedComponent[];
  designMarkdown: string;
  errorMessage: string | null;
};

export type PlanStreamAction =
  | { type: 'plan_loaded'; plan: PromptPlan }
  | { type: 'stream_event'; event: PlanStreamEvent }
  | { type: 'error_message_set'; message: string | null };
