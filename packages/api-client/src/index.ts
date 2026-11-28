import axios, { type AxiosInstance, type AxiosRequestConfig } from 'axios';
export type {
  ApiResponse,
  CodeGeneration,
  CodeGenerationResponse,
  CodeGenerationSandboxControl,
  CodeGenerationSandboxStatus,
  CodeGenerationStreamEvent,
  CreatePlanInput,
  GeneratedCodeAction,
  GeneratedCodeFile,
  GeneratedPlan,
  GeneratedPlanSection,
  HealthResponse,
  PlanMode,
  PlanResponse,
  PlansResponse,
  PlanStreamEvent,
  PromptPlan,
  QueryMeaning,
  QueryValidationResult,
  StreamMetadata,
  TechStack,
  CreateTurnRequestBody,
  CreateTurnResponseData,
  EnsurePreviewResponseData,
  PreviewHeartbeatAction,
  PreviewHeartbeatResponseData,
  PreviewSessionStatus,
  PreviewSessionSummary,
  ProjectDetail,
  ProjectDetailResponseData,
  ProjectsListResponseData,
  ProjectStreamEvent,
  ProjectSummary,
  RevertRevisionResponseData,
  RevisionDiffResponseData,
  RevisionFilesResponseData,
  RevisionsListResponseData,
  RevisionSummary,
  StopPreviewResponseData,
  TurnKind,
  TurnStatus,
  TurnsListResponseData,
  TurnSummary,
} from '@repo/types';
import type {
  ApiResponse,
  CreateTurnRequestBody,
  CreateTurnResponseData,
  EnsurePreviewResponseData,
  PreviewHeartbeatResponseData,
  ProjectDetailResponseData,
  ProjectsListResponseData,
  RevertRevisionResponseData,
  RevisionDiffResponseData,
  RevisionFilesResponseData,
  RevisionsListResponseData,
  StopPreviewResponseData,
  TurnsListResponseData,
  CodeGenerationResponse,
  CreatePlanInput,
  HealthResponse,
  PlanResponse,
  PlansResponse,
} from '@repo/types';

export type BackendApiClientOptions = {
  baseURL?: string;
  getAuthCookie?: () => string | null | undefined | Promise<string | null | undefined>;
};

function getDefaultBaseURL() {
  return (
    process.env.NEXT_PUBLIC_AUTH_URL ??
    process.env.NEXT_PUBLIC_BETTER_AUTH_URL ??
    process.env.EXPO_PUBLIC_AUTH_URL ??
    'http://localhost:3002'
  );
}

function projectPath(projectId: string): string {
  return `/api/projects/${encodeURIComponent(projectId)}`;
}

function revisionPath(projectId: string, revisionId: string): string {
  return `${projectPath(projectId)}/revisions/${encodeURIComponent(revisionId)}`;
}

export class BackendApiClient {
  private readonly client: AxiosInstance;
  private readonly getAuthCookie?: BackendApiClientOptions['getAuthCookie'];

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
    const response = await this.client.get<HealthResponse>('/health');

    return response.data;
  }

  async createPlan(input: CreatePlanInput): Promise<PlanResponse> {
    const response = await this.client.post<PlanResponse>(
      '/api/plans',
      input,
      await this.getRequestConfig()
    );

    return response.data;
  }

  async getLatestPlan(): Promise<PlanResponse> {
    const response = await this.client.get<PlanResponse>(
      '/api/plans/latest',
      await this.getRequestConfig()
    );

    return response.data;
  }

  async getPlans(): Promise<PlansResponse> {
    const response = await this.client.get<PlansResponse>(
      '/api/plans',
      await this.getRequestConfig()
    );

    return response.data;
  }

  async getPlanById(id: string): Promise<PlanResponse> {
    const response = await this.client.get<PlanResponse>(
      `/api/plans/${encodeURIComponent(id)}`,
      await this.getRequestConfig()
    );

    return response.data;
  }

  async approvePlan(id: string): Promise<CodeGenerationResponse> {
    const response = await this.client.post<CodeGenerationResponse>(
      `/api/plans/${encodeURIComponent(id)}/approve`,
      undefined,
      await this.getRequestConfig()
    );

    return response.data;
  }

  async getCodeGenerationById(id: string): Promise<CodeGenerationResponse> {
    const response = await this.client.get<CodeGenerationResponse>(
      `/api/code-generations/${encodeURIComponent(id)}`,
      await this.getRequestConfig()
    );

    return response.data;
  }

  async listProjects(): Promise<ApiResponse<ProjectsListResponseData>> {
    return this.getJson('/api/projects');
  }

  async getProject(projectId: string): Promise<ApiResponse<ProjectDetailResponseData>> {
    return this.getJson(projectPath(projectId));
  }

  async listProjectTurns(
    projectId: string,
    query?: { threadId?: string; limit?: number; before?: string }
  ): Promise<ApiResponse<TurnsListResponseData>> {
    return this.getJson(`${projectPath(projectId)}/turns`, query);
  }

  async createProjectTurn(
    projectId: string,
    body: CreateTurnRequestBody
  ): Promise<ApiResponse<CreateTurnResponseData>> {
    return this.postJson(`${projectPath(projectId)}/turns`, body);
  }

  async listProjectRevisions(
    projectId: string,
    query?: { limit?: number }
  ): Promise<ApiResponse<RevisionsListResponseData>> {
    return this.getJson(`${projectPath(projectId)}/revisions`, query);
  }

  async getProjectRevision(
    projectId: string,
    revisionId: string
  ): Promise<ApiResponse<RevisionFilesResponseData>> {
    return this.getJson(revisionPath(projectId, revisionId));
  }

  async getProjectRevisionDiff(
    projectId: string,
    revisionId: string
  ): Promise<ApiResponse<RevisionDiffResponseData>> {
    return this.getJson(`${revisionPath(projectId, revisionId)}/diff`);
  }

  async revertProjectToRevision(
    projectId: string,
    revisionId: string
  ): Promise<ApiResponse<RevertRevisionResponseData>> {
    return this.postJson(`${revisionPath(projectId, revisionId)}/revert`);
  }

  async getProjectPreview(projectId: string): Promise<ApiResponse<EnsurePreviewResponseData>> {
    return this.getJson(`${projectPath(projectId)}/preview`);
  }

  async ensureProjectPreview(projectId: string): Promise<ApiResponse<EnsurePreviewResponseData>> {
    return this.postJson(`${projectPath(projectId)}/preview`);
  }

  async sendProjectPreviewHeartbeat(
    projectId: string
  ): Promise<ApiResponse<PreviewHeartbeatResponseData>> {
    return this.postJson(`${projectPath(projectId)}/preview/heartbeat`);
  }

  async stopProjectPreview(projectId: string): Promise<ApiResponse<StopPreviewResponseData>> {
    return this.postJson(`${projectPath(projectId)}/preview/stop`);
  }

  private async getJson<TData>(
    path: string,
    params?: Record<string, string | number | undefined>
  ): Promise<TData> {
    const response = await this.client.get<TData>(path, {
      ...(await this.getRequestConfig()),
      params,
    });

    return response.data;
  }

  private async postJson<TData>(path: string, body?: unknown): Promise<TData> {
    const response = await this.client.post<TData>(path, body, await this.getRequestConfig());

    return response.data;
  }
}

export const backendApiClient = new BackendApiClient();
