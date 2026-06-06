export const techStacks = ["nextjs", "reactjs", "react-native"] as const;
export const buildModes = ["plan", "build"] as const;

export type TechStack = (typeof techStacks)[number];
export type BuildMode = (typeof buildModes)[number];

export type CreatePlanBody = {
  prompt: string;
  techStack: TechStack;
  mode: BuildMode;
};

export type CreatePlanPayload = {
  prompt: string;
  techStack: TechStack;
  mode: BuildMode;
};

export type PlanStatus =
  | "saved"
  | "queued"
  | "assigned"
  | "running"
  | "completed"
  | "failed";

export type CodeGenerationStatus =
  | "queued"
  | "assigned"
  | "running"
  | "completed"
  | "failed";

export type ValidationResult<TValue> = TValue | { error: string };
