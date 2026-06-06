import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export * from "./logger.js";

export const PLAN_REQUEST_QUEUE = "plans:requests";
export const PLAN_WORKER_QUEUE = "plans:workers";
export const PLAN_EVENTS_CHANNEL = "plans:events";
export const PLAN_STREAM_TOKEN_TTL_MS = 15 * 60 * 1000;

export type PlanMode = "plan" | "build";
export type TechStack = "nextjs" | "reactjs" | "react-native";

export type GeneratedPlanSection = {
  title: string;
  items: string[];
};

export type GeneratedPlan = {
  title: string;
  summary: string;
  sections: GeneratedPlanSection[];
};

export type QueryValidationStatus = "valid" | "invalid";

export type QueryValidationResult = {
  status: QueryValidationStatus;
  isValid: boolean;
  confidence: number;
  reason: string;
  normalizedQuery: string;
  rejectedCategories: string[];
};

export type QueryMeaning = {
  intent: string;
  conciseSummary: string;
  enhancedPrompt: string;
  targetAudience: string;
  requestedOutcome: string;
  constraints: string[];
  assumptions: string[];
  missingContext: string[];
};

export type PlanRequestJob = {
  jobId: string;
  planId: string;
  userId: string;
  prompt: string;
  techStack: TechStack;
  mode: PlanMode;
  createdAt: string;
};

export type PlanWorkerJob = PlanRequestJob & {
  workerId: string;
  assignedAt: string;
};

export type PlanStreamEvent =
  | {
      type: "queued";
      jobId: string;
      planId: string;
      message: string;
      createdAt: string;
    }
  | {
      type: "claimed";
      jobId: string;
      planId: string;
      workerId: string;
      message: string;
      createdAt: string;
    }
  | {
      type: "query_validation";
      jobId: string;
      planId: string;
      workerId: string;
      validation: QueryValidationResult;
      createdAt: string;
    }
  | {
      type: "query_meaning";
      jobId: string;
      planId: string;
      workerId: string;
      meaning: QueryMeaning;
      createdAt: string;
    }
  | {
      type: "query_meaning_delta";
      jobId: string;
      planId: string;
      workerId: string;
      delta: string;
      createdAt: string;
    }
  | {
      type: "chunk";
      jobId: string;
      planId: string;
      workerId: string;
      chunkIndex: number;
      content: GeneratedPlanSection;
      createdAt: string;
    }
  | {
      type: "completed";
      jobId: string;
      planId: string;
      workerId: string;
      plan: GeneratedPlan;
      createdAt: string;
    }
  | {
      type: "error";
      jobId: string;
      planId: string;
      workerId?: string;
      message: string;
      createdAt: string;
    }
  | {
      type: "heartbeat";
      jobId: string;
      planId: string;
      createdAt: string;
    };

export type PlanStreamTokenPayload = {
  jobId: string;
  planId: string;
  userId: string;
  expiresAt: string;
  nonce: string;
};

function getTokenSecret(secret?: string) {
  return (
    secret ??
    process.env.PLAN_STREAM_TOKEN_SECRET ??
    process.env.BETTER_AUTH_SECRET ??
    "unlovable-dev-stream-secret"
  );
}

function base64UrlEncode(value: string | Buffer) {
  return Buffer.from(value)
    .toString("base64")
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replaceAll("=", "");
}

function base64UrlDecode(value: string) {
  const padded = value.padEnd(value.length + ((4 - (value.length % 4)) % 4), "=");
  return Buffer.from(
    padded.replaceAll("-", "+").replaceAll("_", "/"),
    "base64",
  ).toString("utf8");
}

function signPayload(encodedPayload: string, secret?: string) {
  return base64UrlEncode(
    createHmac("sha256", getTokenSecret(secret)).update(encodedPayload).digest(),
  );
}

export function createPlanStreamToken(
  input: Pick<PlanStreamTokenPayload, "jobId" | "planId" | "userId">,
  options: { now?: Date; ttlMs?: number; secret?: string } = {},
) {
  const now = options.now ?? new Date();
  const expiresAt = new Date(
    now.getTime() + (options.ttlMs ?? PLAN_STREAM_TOKEN_TTL_MS),
  ).toISOString();
  const payload: PlanStreamTokenPayload = {
    ...input,
    expiresAt,
    nonce: randomBytes(12).toString("hex"),
  };
  const encodedPayload = base64UrlEncode(JSON.stringify(payload));
  const signature = signPayload(encodedPayload, options.secret);

  return {
    token: `${encodedPayload}.${signature}`,
    expiresAt,
  };
}

export function verifyPlanStreamToken(
  token: string,
  expected: Pick<PlanStreamTokenPayload, "jobId">,
  options: { now?: Date; secret?: string } = {},
): PlanStreamTokenPayload | null {
  const [encodedPayload, signature] = token.split(".");

  if (!encodedPayload || !signature) {
    return null;
  }

  const expectedSignature = signPayload(encodedPayload, options.secret);
  const signatureBuffer = Buffer.from(signature);
  const expectedBuffer = Buffer.from(expectedSignature);

  if (
    signatureBuffer.length !== expectedBuffer.length ||
    !timingSafeEqual(signatureBuffer, expectedBuffer)
  ) {
    return null;
  }

  try {
    const payload = JSON.parse(base64UrlDecode(encodedPayload)) as
      | PlanStreamTokenPayload
      | undefined;

    if (!payload || payload.jobId !== expected.jobId) {
      return null;
    }

    const now = options.now ?? new Date();

    if (Number.isNaN(Date.parse(payload.expiresAt))) {
      return null;
    }

    if (new Date(payload.expiresAt).getTime() <= now.getTime()) {
      return null;
    }

    return payload;
  } catch {
    return null;
  }
}

export function createEmptyGeneratedPlan(summary: string): GeneratedPlan {
  return {
    title: "Query processed",
    summary,
    sections: [],
  };
}

export function createInvalidQueryPlan(): GeneratedPlan {
  return {
    title: "Query not valid",
    summary:
      "The query is not valid. We can't help generate code or a build plan from the provided query.",
    sections: [
      {
        title: "Unable to generate a plan",
        items: [
          "Please provide a clear website, web app, landing page, screen, component, dashboard, form, layout, or UI generation request.",
        ],
      },
    ],
  };
}
