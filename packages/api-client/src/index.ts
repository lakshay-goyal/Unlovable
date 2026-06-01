import axios, { type AxiosInstance } from "axios";

export type ApiResponse<TData> = {
  success: boolean;
  data: TData;
  message: string;
};

export type HealthResponse = ApiResponse<{
  ok: boolean;
}>;

export type BackendApiClientOptions = {
  baseURL?: string;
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

  constructor(options: BackendApiClientOptions = {}) {
    this.client = axios.create({
      baseURL: options.baseURL ?? getDefaultBaseURL(),
      withCredentials: true,
    });
  }

  async getHealth(): Promise<HealthResponse> {
    const response = await this.client.get<HealthResponse>("/health");

    return response.data;
  }
}

export const backendApiClient = new BackendApiClient();
