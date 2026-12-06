import axios, { type AxiosInstance, type AxiosRequestConfig } from 'axios';

import { BACKEND_API_REQUEST_TIMEOUT_MS } from '@repo/utils/constants/network/timeouts';
import { resolveBackendApiBaseUrl } from '@repo/utils/env/clients/public-client';

import type {
  ApiResponse,
  CreateTurnRequestBody,
  CreateTurnResponseData,
  EnsurePreviewResponseData,
  ProjectPreviewResponseData,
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
  PlanCreationResponse,
  PlanResponse,
  PlansResponse,
} from '@repo/shared-types';
import type { BackendApiClientOptions } from '@repo/shared-types/backend-api-client/index';
export type {
  ApiResponse,
  CodeGeneration,
  CodeGenerationResponse,
  CodeGenerationSandboxControl,
  CodeGenerationSandboxStatus,
  CodeGenerationStreamEvent,
  CreatePlanInput,
  GeneratedPlan,
  GeneratedPlanSection,
  HealthResponse,
  PlanCreationResponse,
  PlanResponse,
  PlansResponse,
  PlanStreamEvent,
  PromptPlan,
  StreamMetadata,
  CreateTurnRequestBody,
  CreateTurnResponseData,
  EnsurePreviewResponseData,
  ProjectPreviewResponseData,
  PreviewHeartbeatResponseData,
  ProjectDetailResponseData,
  ProjectsListResponseData,
  RevertRevisionResponseData,
  RevisionDiffResponseData,
  RevisionFilesResponseData,
  RevisionsListResponseData,
  StopPreviewResponseData,
  TurnsListResponseData,
} from '@repo/shared-types';

function readBackendApiBaseUrl() {
  return resolveBackendApiBaseUrl({
    NEXT_PUBLIC_AUTH_URL: process.env.NEXT_PUBLIC_AUTH_URL,
    NEXT_PUBLIC_BETTER_AUTH_URL: process.env.NEXT_PUBLIC_BETTER_AUTH_URL,
    EXPO_PUBLIC_AUTH_URL: process.env.EXPO_PUBLIC_AUTH_URL,
  });
}

function buildProjectApiPath(projectId: string): string {
  return `/api/projects/${encodeURIComponent(projectId)}`;
}

function buildProjectRevisionApiPath(projectId: string, revisionId: string): string {
  return `${buildProjectApiPath(projectId)}/revisions/${encodeURIComponent(revisionId)}`;
}

/**
 * Sends typed requests to the backend for planning, project history, edits, and preview control.
 * Browser callers use credentialed requests; native callers can supply an authentication cookie.
 */
export class BackendApiClient {
  private readonly client: AxiosInstance;
  private readonly getAuthCookie?: BackendApiClientOptions['getAuthCookie'];

  constructor(options: BackendApiClientOptions = {}) {
    this.getAuthCookie = options.getAuthCookie;
    this.client = axios.create({
      baseURL: options.baseURL ?? readBackendApiBaseUrl(),
      withCredentials: true,
      timeout: BACKEND_API_REQUEST_TIMEOUT_MS,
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

  async createPlan(input: CreatePlanInput): Promise<PlanCreationResponse> {
    const response = await this.client.post<PlanCreationResponse>(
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
    return this.getJson(buildProjectApiPath(projectId));
  }

  async listProjectTurns(
    projectId: string,
    query?: { threadId?: string; limit?: number; before?: string; beforeTurnId?: string }
  ): Promise<ApiResponse<TurnsListResponseData>> {
    return this.getJson(`${buildProjectApiPath(projectId)}/turns`, query);
  }

  async createProjectTurn(
    projectId: string,
    body: CreateTurnRequestBody
  ): Promise<ApiResponse<CreateTurnResponseData>> {
    return this.postJson(`${buildProjectApiPath(projectId)}/turns`, body);
  }

  async listProjectRevisions(
    projectId: string,
    query?: { limit?: number }
  ): Promise<ApiResponse<RevisionsListResponseData>> {
    return this.getJson(`${buildProjectApiPath(projectId)}/revisions`, query);
  }

  async getProjectRevision(
    projectId: string,
    revisionId: string
  ): Promise<ApiResponse<RevisionFilesResponseData>> {
    return this.getJson(buildProjectRevisionApiPath(projectId, revisionId));
  }

  async getProjectRevisionDiff(
    projectId: string,
    revisionId: string
  ): Promise<ApiResponse<RevisionDiffResponseData>> {
    return this.getJson(`${buildProjectRevisionApiPath(projectId, revisionId)}/diff`);
  }

  async revertProjectToRevision(
    projectId: string,
    revisionId: string
  ): Promise<ApiResponse<RevertRevisionResponseData>> {
    return this.postJson(`${buildProjectRevisionApiPath(projectId, revisionId)}/revert`);
  }

  async getProjectPreview(projectId: string): Promise<ApiResponse<ProjectPreviewResponseData>> {
    return this.getJson(`${buildProjectApiPath(projectId)}/preview`);
  }

  async ensureProjectPreview(projectId: string): Promise<ApiResponse<EnsurePreviewResponseData>> {
    return this.postJson(`${buildProjectApiPath(projectId)}/preview`);
  }

  async sendProjectPreviewHeartbeat(
    projectId: string
  ): Promise<ApiResponse<PreviewHeartbeatResponseData>> {
    return this.postJson(`${buildProjectApiPath(projectId)}/preview/heartbeat`);
  }

  async stopProjectPreview(projectId: string): Promise<ApiResponse<StopPreviewResponseData>> {
    return this.postJson(`${buildProjectApiPath(projectId)}/preview/stop`);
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
