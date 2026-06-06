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

export type GeneratedCodeFile = {
  path: string;
  content: string;
  language?: string;
};

export type GeneratedCodeAction = {
  id: string;
  type: "chatbot-header" | "chatbot-footer" | "shell" | "file";
  filePath?: string;
  content: string;
};

export type CodeGenerationSandboxStatus =
  | "unsupported"
  | "creating"
  | "syncing"
  | "installing"
  | "building"
  | "starting"
  | "ready"
  | "stopped"
  | "failed";

export type CodeGenerationSandboxControl = {
  url: string;
  token: string;
  expiresAt: string;
  heartbeatIntervalMs: number;
};

export type CodeGeneration = {
  id: string;
  jobId?: string | null;
  planId: string;
  techStack?: string | null;
  templateKind?: "vite" | "next" | null;
  status: string;
  workerId?: string | null;
  artifactXml?: string | null;
  files?: GeneratedCodeFile[] | null;
  actions?: GeneratedCodeAction[] | null;
  sandboxStatus?: CodeGenerationSandboxStatus | null;
  sandboxId?: string | null;
  sandboxTemplate?: string | null;
  sandboxPreviewUrl?: string | null;
  sandboxPort?: number | null;
  sandboxErrorMessage?: string | null;
  errorMessage?: string | null;
  approvedAt?: string | Date | null;
  startedAt?: string | Date | null;
  sandboxStartedAt?: string | Date | null;
  sandboxReadyAt?: string | Date | null;
  completedAt?: string | Date | null;
  createdAt: string | Date;
};

export type PlanResponse = {
  success: boolean;
  data?: {
    plan?: PromptPlan | null;
  };
};

export type CodeGenerationResponse = {
  success: boolean;
  data?: {
    codeGeneration?: CodeGeneration | null;
    sandboxControl?: CodeGenerationSandboxControl | null;
    jobId?: string;
    stream?: {
      url?: string;
      token?: string;
      expiresAt?: string;
    };
  };
  message?: string;
};
