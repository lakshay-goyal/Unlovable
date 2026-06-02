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
  userId?: string;
  prompt: string;
  techStack: TechStack;
  mode: PlanMode;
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
}>;

export type PlansResponse = ApiResponse<{
  plans: PromptPlan[];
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
}

export const backendApiClient = new BackendApiClient();
