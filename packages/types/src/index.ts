export const techStacks = ['nextjs', 'reactjs', 'react-native'] as const;
export const buildModes = ['plan', 'build'] as const;

export const techStackLabels = {
  nextjs: 'Next.js',
  reactjs: 'React.js',
  'react-native': 'React Native',
} as const;

export const buildModeLabels = {
  plan: 'Plan',
  build: 'Build',
} as const;

export type TechStack = (typeof techStacks)[number];
export type PlanMode = (typeof buildModes)[number];
export type BuildMode = PlanMode;

export type ValidationResult<TValue> = TValue | { error: string };

export type CreatePlanInput = {
  prompt: string;
  techStack: TechStack;
  mode: PlanMode;
};

export type CreatePlanBody = CreatePlanInput;
export type CreatePlanPayload = CreatePlanInput;

export type PromptDraft = CreatePlanInput;
export type LandingDraft = PromptDraft;

export const defaultPromptDraft: PromptDraft = {
  prompt: '',
  techStack: 'reactjs',
  mode: 'plan',
};

export const landingDraftStorageKey = 'unlovable:landing-draft';

export function isTechStack(value: unknown): value is TechStack {
  return typeof value === 'string' && techStacks.includes(value as TechStack);
}

export function isBuildMode(value: unknown): value is BuildMode {
  return typeof value === 'string' && buildModes.includes(value as BuildMode);
}

export const defaultLandingDraft: LandingDraft = {
  prompt: '',
  techStack: 'reactjs',
  mode: 'plan',
};

export function normalizeLandingDraft(value: unknown): LandingDraft {
  if (!value || typeof value !== 'object') {
    return defaultLandingDraft;
  }

  const draft = value as Partial<Record<keyof LandingDraft, unknown>>;

  return {
    prompt: typeof draft.prompt === 'string' ? draft.prompt : '',
    techStack: isTechStack(draft.techStack) ? draft.techStack : defaultLandingDraft.techStack,
    mode: isBuildMode(draft.mode) ? draft.mode : defaultLandingDraft.mode,
  };
}

export type ApiResponse<TData> = {
  success: boolean;
  data: TData;
  message: string;
};

export type HealthResponse = ApiResponse<{
  ok: boolean;
}>;

export type QueryValidationStatus = 'valid' | 'invalid';

export type QueryValidationResult = {
  status: QueryValidationStatus;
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

/**
 * A component retrieved from the vector DB via cosine similarity and ranked by
 * the anchor pass. One entry per distinct component type (subcategory).
 */
export type RetrievedComponent = {
  /** Component family, e.g. `HeroSection` (Qdrant subcategory / anchor key). */
  componentType: string;
  /** Top-level corpus category, e.g. `Components`. */
  category: string;
  /** Human title of the best-matching source document. */
  title: string;
  /** Stable corpus source path of the anchor chunk. */
  source: string;
  /** Best raw cosine similarity across this component's chunks (0–1). */
  similarity: number;
  /** Static impact weight applied during anchor ranking. */
  impactWeight: number;
  /** Composite anchor score (`similarity × impactWeight`) used to order. */
  score: number;
  /** 1-based priority position after ranking (1 = highest impact). */
  priority: number;
  /** Best-matching content snippet, used to brief the design-doc model. */
  excerpt: string;
  /**
   * Full source markdown for this component — every chunk of the anchor's source
   * document reassembled in order. Carries the real, ready-to-paste component
   * code into the design pass so the model emits code, not install commands.
   */
  content: string;
};

/** Long-format design brief streamed to the plan page and handed to codegen. */
export type DesignDocument = {
  /** Full `design.md` markdown describing theming, fonts, and components. */
  markdown: string;
  /** Ranked components the design draws on, highest priority first. */
  components: RetrievedComponent[];
};

export type GeneratedPlan = {
  title: string;
  summary: string;
  sections: GeneratedPlanSection[];
  /** Anchor-ranked components pulled from the vector DB for this plan. */
  components?: RetrievedComponent[];
  /** Streamed long-format `design.md` brief, when generated. */
  designMarkdown?: string;
};

export type GeneratedCodeFile = {
  path: string;
  content: string;
  language?: string;
};

export type GeneratedCodeAction = {
  id: string;
  type: 'chatbot-header' | 'chatbot-footer' | 'shell' | 'file';
  filePath?: string;
  content: string;
};

export type CodeGenerationSandboxStatus =
  | 'unsupported'
  | 'creating'
  | 'syncing'
  | 'installing'
  | 'building'
  | 'starting'
  | 'ready'
  | 'stopped'
  | 'failed';

export type PlanStatus = 'saved' | 'queued' | 'assigned' | 'running' | 'completed' | 'failed';

export type CodeGenerationStatus = 'queued' | 'assigned' | 'running' | 'completed' | 'failed';

export type PromptPlan = {
  id: string;
  jobId?: string | null;
  userId?: string;
  prompt: string;
  techStack: TechStack;
  mode: PlanMode;
  status?: string;
  workerId?: string | null;
  queryValidation?: QueryValidationResult | null;
  queryMeaning?: QueryMeaning | null;
  generatedPlan?: GeneratedPlan | null;
  errorMessage?: string | null;
  startedAt?: string | null;
  completedAt?: string | null;
  createdAt: string;
  updatedAt?: string;
};

export type StreamMetadata = {
  url: string;
  token: string;
  expiresAt: string;
};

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
  userId?: string;
  techStack?: TechStack | null;
  templateKind?: 'vite' | 'next' | null;
  status: string;
  workerId?: string | null;
  artifactXml?: string | null;
  artifactS3Key?: string | null;
  projectId?: string | null;
  turnId?: string | null;
  files?: GeneratedCodeFile[] | null;
  actions?: GeneratedCodeAction[] | null;
  sandboxStatus?: CodeGenerationSandboxStatus | null;
  sandboxId?: string | null;
  sandboxTemplate?: string | null;
  sandboxPreviewUrl?: string | null;
  sandboxPort?: number | null;
  sandboxErrorMessage?: string | null;
  errorMessage?: string | null;
  approvedAt?: string | null;
  startedAt?: string | null;
  sandboxStartedAt?: string | null;
  sandboxReadyAt?: string | null;
  completedAt?: string | null;
  createdAt: string;
  updatedAt?: string;
};

export type PlanResponse = ApiResponse<{
  plan: PromptPlan | null;
  jobId?: string;
  planId?: string;
  stream?: StreamMetadata;
}>;

export type PlansResponse = ApiResponse<{
  plans: PromptPlanWithCodeGeneration[];
}>;

export type CodeGenerationResponse = ApiResponse<{
  codeGeneration: CodeGeneration | null;
  sandboxControl?: CodeGenerationSandboxControl | null;
  jobId?: string;
  stream?: StreamMetadata;
}>;

export type PlanRequestJob = {
  jobId: string;
  planId: string;
  userId: string;
  prompt: string;
  techStack: TechStack;
  mode: PlanMode;
  createdAt: string;
};

export type PlanWorkerJob = PlanRequestJob & {
  workerId: string;
  assignedAt: string;
};

export type PlanStreamEvent =
  | {
      type: 'queued';
      jobId: string;
      planId: string;
      message: string;
      createdAt: string;
    }
  | {
      type: 'claimed';
      jobId: string;
      planId: string;
      workerId: string;
      message: string;
      createdAt: string;
    }
  | {
      type: 'query_validation';
      jobId: string;
      planId: string;
      workerId: string;
      validation: QueryValidationResult;
      createdAt: string;
    }
  | {
      type: 'query_meaning';
      jobId: string;
      planId: string;
      workerId: string;
      meaning: QueryMeaning;
      createdAt: string;
    }
  | {
      type: 'query_meaning_delta';
      jobId: string;
      planId: string;
      workerId: string;
      delta: string;
      createdAt: string;
    }
  | {
      type: 'components_retrieved';
      jobId: string;
      planId: string;
      workerId: string;
      components: RetrievedComponent[];
      createdAt: string;
    }
  | {
      type: 'design_doc_delta';
      jobId: string;
      planId: string;
      workerId: string;
      delta: string;
      createdAt: string;
    }
  | {
      type: 'design_doc';
      jobId: string;
      planId: string;
      workerId: string;
      design: DesignDocument;
      createdAt: string;
    }
  | {
      type: 'chunk';
      jobId: string;
      planId: string;
      workerId: string;
      chunkIndex: number;
      content: GeneratedPlanSection;
      createdAt: string;
    }
  | {
      type: 'completed';
      jobId: string;
      planId: string;
      workerId: string;
      plan: GeneratedPlan;
      createdAt: string;
    }
  | {
      type: 'error';
      jobId: string;
      planId: string;
      workerId?: string;
      message: string;
      createdAt: string;
    }
  | {
      type: 'heartbeat';
      jobId: string;
      planId: string;
      createdAt: string;
    };

export type PlanStreamTokenPayload = {
  jobId: string;
  planId: string;
  userId: string;
  expiresAt: string;
  nonce: string;
};

export type CodeGenerationRequestJob = {
  jobId: string;
  codeGenerationId: string;
  planId: string;
  userId: string;
  prompt: string;
  techStack: TechStack;
  mode: PlanMode;
  generatedPlan: GeneratedPlan;
  queryMeaning?: QueryMeaning | null;
  createdAt: string;
};

export type CodeGenerationWorkerJob = CodeGenerationRequestJob & {
  workerId: string;
  assignedAt: string;
};

export type CodeGenerationRestoreWorkerJob = {
  type: 'restore';
  codeGenerationId: string;
  planId: string;
  jobId: string;
  userId: string;
  workerId: string;
  assignedAt: string;
};

export type CodeGenerationWorkerQueueJob = CodeGenerationWorkerJob | CodeGenerationRestoreWorkerJob;

export type PlanCodeGenerationSummary = {
  id: string;
  status: CodeGenerationStatus;
  artifactS3Key?: string | null;
  artifactReady: boolean;
  projectId?: string | null;
};

export type PromptPlanWithCodeGeneration = PromptPlan & {
  latestCodeGeneration?: PlanCodeGenerationSummary | null;
};

export type CodeGenerationStreamEvent =
  | {
      type: 'queued';
      jobId: string;
      codeGenerationId: string;
      planId: string;
      message: string;
      createdAt: string;
    }
  | {
      type: 'claimed';
      jobId: string;
      codeGenerationId: string;
      planId: string;
      workerId: string;
      message: string;
      createdAt: string;
    }
  | {
      type: 'artifact_metadata';
      jobId: string;
      codeGenerationId: string;
      planId: string;
      workerId: string;
      artifactId: string;
      title: string;
      createdAt: string;
    }
  | {
      type: 'xml_chunk';
      jobId: string;
      codeGenerationId: string;
      planId: string;
      workerId: string;
      chunkIndex: number;
      delta: string;
      createdAt: string;
    }
  | {
      type: 'stage_log';
      jobId: string;
      codeGenerationId: string;
      planId: string;
      workerId?: string;
      stage: string;
      level: 'debug' | 'info' | 'warn' | 'error';
      message: string;
      metadata?: Record<string, string | number | boolean | null>;
      createdAt: string;
    }
  | {
      type: 'sandbox_status';
      jobId: string;
      codeGenerationId: string;
      planId: string;
      workerId: string;
      status: CodeGenerationSandboxStatus;
      sandboxId?: string;
      template?: string;
      previewUrl?: string;
      port?: number;
      message: string;
      createdAt: string;
    }
  | {
      type: 'sandbox_ready';
      jobId: string;
      codeGenerationId: string;
      planId: string;
      workerId: string;
      sandboxId: string;
      template: string;
      previewUrl: string;
      port: number;
      createdAt: string;
    }
  | {
      type: 'sandbox_error';
      jobId: string;
      codeGenerationId: string;
      planId: string;
      workerId: string;
      sandboxId?: string;
      template?: string;
      message: string;
      createdAt: string;
    }
  | {
      type: 'completed';
      jobId: string;
      codeGenerationId: string;
      planId: string;
      workerId: string;
      filesCount: number;
      actionsCount: number;
      createdAt: string;
    }
  | {
      type: 'error';
      jobId: string;
      codeGenerationId: string;
      planId: string;
      workerId?: string;
      message: string;
      createdAt: string;
    }
  | {
      type: 'heartbeat';
      jobId: string;
      codeGenerationId: string;
      planId: string;
      createdAt: string;
    };

export type CodeGenerationStreamTokenPayload = {
  jobId: string;
  codeGenerationId: string;
  planId: string;
  userId: string;
  expiresAt: string;
  nonce: string;
};

export type CodeGenerationSandboxControlTokenPayload = {
  jobId: string;
  codeGenerationId: string;
  planId: string;
  userId: string;
  expiresAt: string;
  nonce: string;
};

export * from './projects.js';
export { NotImplementedYetError } from './not-implemented-yet-error.js';
