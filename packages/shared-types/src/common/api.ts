export type ApiResponse<TData> = {
  success: boolean;
  data: TData;
  message: string;
};

export type HealthResponse = ApiResponse<{
  ok: boolean;
}>;

export type StreamMetadata = {
  url: string;
  token: string;
  expiresAt: string;
};
