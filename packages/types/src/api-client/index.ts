export type BackendApiClientOptions = {
  baseURL?: string;
  getAuthCookie?: () => string | null | undefined | Promise<string | null | undefined>;
};
