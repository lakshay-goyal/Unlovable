export type PromptPlan = {
  id: string;
  jobId?: string | null;
  prompt: string;
  techStack: string;
  mode: string;
  status?: string;
  workerId?: string | null;
  queryValidation?: QueryValidationResult | null;
  queryMeaning?: QueryMeaning | null;
  generatedPlan?: GeneratedPlan | null;
  errorMessage?: string | null;
  startedAt?: string | Date | null;
  completedAt?: string | Date | null;
  createdAt: string | Date;
};

export type QueryValidationResult = {
  status: "valid" | "invalid";
  isValid: boolean;
  confidence: number;
  reason: string;
  normalizedQuery: string;
  rejectedCategories: string[];
};

export type QueryMeaning = {
  intent: string;
  conciseSummary: string;
  enhancedPrompt: string;
  targetAudience: string;
  requestedOutcome: string;
  constraints: string[];
  assumptions: string[];
  missingContext: string[];
};

export type GeneratedPlanSection = {
  title: string;
  items: string[];
};

export type GeneratedPlan = {
  title: string;
  summary: string;
  sections: GeneratedPlanSection[];
};

export type PlanResponse = {
  success: boolean;
  data?: {
    plan?: PromptPlan | null;
  };
};
