export type GenerationStartResult<TStatusCode extends 200 | 202> = {
  statusCode: TStatusCode;
  message: string;
  data: unknown;
};

/** The plan fields a generation is started from. */
export type PlanForGeneration = {
  id: string;
  userId: string;
  prompt: string;
  techStack: string;
  mode: string;
};
