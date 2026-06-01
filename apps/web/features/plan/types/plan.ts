export type PromptPlan = {
  id: string;
  prompt: string;
  techStack: string;
  mode: string;
  createdAt: string | Date;
};

export type PlanResponse = {
  success: boolean;
  data?: {
    plan?: PromptPlan | null;
  };
};
