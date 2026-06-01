import { getSessionFromHeaders } from "@repo/auth/server";
import type { Request } from "express";

import { getRequestHeaders } from "./request-headers";

export function getAuthSession(request: Request) {
  return getSessionFromHeaders(getRequestHeaders(request));
}
