import type { Request } from "express";

import RequestReader from "../../../http/request-reader";
import {
  buildModes,
  techStacks,
  type BuildMode,
  type CreatePlanBody,
  type CreatePlanPayload,
  type TechStack,
  type ValidationResult,
} from "../types/plans.types";

function isTechStack(value: unknown): value is TechStack {
  return typeof value === "string" && techStacks.includes(value as TechStack);
}

function isBuildMode(value: unknown): value is BuildMode {
  return typeof value === "string" && buildModes.includes(value as BuildMode);
}

export function readCreatePlanBody(
  request: Request,
): ValidationResult<CreatePlanPayload> {
  const body = RequestReader.body<CreatePlanBody>(request);
  const prompt = typeof body.prompt === "string" ? body.prompt.trim() : "";

  if (!prompt) {
    return { error: "Prompt is required." };
  }

  if (!isTechStack(body.techStack)) {
    return { error: "Invalid tech stack." };
  }

  if (!isBuildMode(body.mode)) {
    return { error: "Invalid plan mode." };
  }

  return {
    prompt,
    techStack: body.techStack,
    mode: body.mode,
  };
}
