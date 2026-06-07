import axios, { type AxiosInstance, type AxiosRequestConfig } from "axios";

export type ApiResponse<TData> = {
  success: boolean;
  data: TData;
  message: string;
};

export type HealthResponse = ApiResponse<{
  ok: boolean;
}>;

export type PlanMode = "plan" | "build";
export type TechStack = "nextjs" | "reactjs" | "react-native";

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

export type StreamMetadata = {
  url: string;
  token: string;
  expiresAt: string;
};

export type PlanStreamEvent =
  | {
      type: "queued" | "heartbeat";
      jobId: string;
      planId: string;
      message?: string;
      createdAt: string;
    }
  | {
      type: "claimed";
      jobId: string;
      planId: string;
      workerId: string;
      message: string;
      createdAt: string;
    }
  | {
      type: "query_validation";
      jobId: string;
      planId: string;
      workerId: string;
      validation: QueryValidationResult;
      createdAt: string;
    }
  | {
      type: "query_meaning";
      jobId: string;
      planId: string;
      workerId: string;
      meaning: QueryMeaning;
      createdAt: string;
    }
  | {
      type: "query_meaning_delta";
      jobId: string;
      planId: string;
      workerId: string;
      delta: string;
      createdAt: string;
    }
  | {
      type: "chunk";
      jobId: string;
      planId: string;
      workerId: string;
      chunkIndex: number;
      content: GeneratedPlanSection;
      createdAt: string;
    }
  | {
      type: "completed";
      jobId: string;
      planId: string;
      workerId: string;
      plan: GeneratedPlan;
      createdAt: string;
    }
  | {
      type: "error";
      jobId: string;
      planId: string;
      workerId?: string;
      message: string;
      createdAt: string;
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

export type CodeGenerationStreamEvent =
  | {
      type: "queued" | "heartbeat";
      jobId: string;
      codeGenerationId: string;
      planId: string;
      message?: string;
      createdAt: string;
    }
  | {
      type: "claimed";
      jobId: string;
      codeGenerationId: string;
      planId: string;
      workerId: string;
      message: string;
      createdAt: string;
    }
  | {
      type: "artifact_metadata";
      jobId: string;
      codeGenerationId: string;
      planId: string;
      workerId: string;
      artifactId: string;
      title: string;
      createdAt: string;
    }
  | {
      type: "xml_chunk";
      jobId: string;
      codeGenerationId: string;
      planId: string;
      workerId: string;
      chunkIndex: number;
      delta: string;
      createdAt: string;
    }
  | {
      type: "stage_log";
      jobId: string;
      codeGenerationId: string;
      planId: string;
      workerId?: string;
      stage: string;
      level: "debug" | "info" | "warn" | "error";
      message: string;
      metadata?: Record<string, string | number | boolean | null>;
      createdAt: string;
    }
  | {
      type: "sandbox_status";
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
      type: "sandbox_ready";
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
      type: "sandbox_error";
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
      type: "completed";
      jobId: string;
      codeGenerationId: string;
      planId: string;
      workerId: string;
      filesCount: number;
      actionsCount: number;
      createdAt: string;
    }
  | {
      type: "error";
      jobId: string;
      codeGenerationId: string;
      planId: string;
      workerId?: string;
      message: string;
      createdAt: string;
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
  approvedAt?: string | null;
  startedAt?: string | null;
  sandboxStartedAt?: string | null;
  sandboxReadyAt?: string | null;
  completedAt?: string | null;
  createdAt: string;
  updatedAt?: string;
};

export type CreatePlanInput = {
  prompt: string;
  techStack: TechStack;
  mode: PlanMode;
};

export type PlanResponse = ApiResponse<{
  plan: PromptPlan | null;
  jobId?: string;
  planId?: string;
  stream?: {
    url: string;
    token: string;
    expiresAt: string;
  };
}>;

export type PlansResponse = ApiResponse<{
  plans: PromptPlan[];
}>;

export type CodeGenerationResponse = ApiResponse<{
  codeGeneration: CodeGeneration | null;
  sandboxControl?: CodeGenerationSandboxControl | null;
  jobId?: string;
  stream?: {
    url: string;
    token: string;
    expiresAt: string;
  };
}>;

export type BackendApiClientOptions = {
  baseURL?: string;
  getAuthCookie?: () =>
    | string
    | null
    | undefined
    | Promise<string | null | undefined>;
};

function getDefaultBaseURL() {
  return (
    process.env.NEXT_PUBLIC_AUTH_URL ??
    process.env.NEXT_PUBLIC_BETTER_AUTH_URL ??
    process.env.EXPO_PUBLIC_AUTH_URL ??
    "http://localhost:3002"
  );
}

export class BackendApiClient {
  private readonly client: AxiosInstance;
  private readonly getAuthCookie?: BackendApiClientOptions["getAuthCookie"];

  constructor(options: BackendApiClientOptions = {}) {
    this.getAuthCookie = options.getAuthCookie;
    this.client = axios.create({
      baseURL: options.baseURL ?? getDefaultBaseURL(),
      withCredentials: true,
    });
  }

  private async getRequestConfig(): Promise<AxiosRequestConfig> {
    const cookie = await this.getAuthCookie?.();

    if (!cookie) {
      return {};
    }

    return {
      headers: {
        Cookie: cookie,
      },
      withCredentials: false,
    };
  }

  async getHealth(): Promise<HealthResponse> {
    const response = await this.client.get<HealthResponse>("/health");

    return response.data;
  }

  async createPlan(input: CreatePlanInput): Promise<PlanResponse> {
    const response = await this.client.post<PlanResponse>(
      "/api/plans",
      input,
      await this.getRequestConfig(),
    );

    return response.data;
  }

  async getLatestPlan(): Promise<PlanResponse> {
    const response = await this.client.get<PlanResponse>(
      "/api/plans/latest",
      await this.getRequestConfig(),
    );

    return response.data;
  }

  async getPlans(): Promise<PlansResponse> {
    const response = await this.client.get<PlansResponse>(
      "/api/plans",
      await this.getRequestConfig(),
    );

    return response.data;
  }

  async getPlanById(id: string): Promise<PlanResponse> {
    const response = await this.client.get<PlanResponse>(
      `/api/plans/${encodeURIComponent(id)}`,
      await this.getRequestConfig(),
    );

    return response.data;
  }

  async approvePlan(id: string): Promise<CodeGenerationResponse> {
    const response = await this.client.post<CodeGenerationResponse>(
      `/api/plans/${encodeURIComponent(id)}/approve`,
      undefined,
      await this.getRequestConfig(),
    );

    return response.data;
  }

  async getCodeGenerationById(id: string): Promise<CodeGenerationResponse> {
    const response = await this.client.get<CodeGenerationResponse>(
      `/api/code-generations/${encodeURIComponent(id)}`,
      await this.getRequestConfig(),
    );

    return response.data;
  }
}

export const backendApiClient = new BackendApiClient();
