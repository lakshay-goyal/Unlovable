export interface CreatePlanResponse {
  success?: boolean;
  data?: {
    plan?: {
      id?: string;
    };
    codeGeneration?: {
      id?: string;
      jobId?: string | null;
    };
    jobId?: string;
    planId?: string;
    stream?: {
      url?: string;
      token?: string;
      expiresAt?: string;
    };
  };
  error?: string;
  message?: string;
}
