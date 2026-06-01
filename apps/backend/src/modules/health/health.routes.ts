import { Router } from "express";

import ResponseWriter from "../../http/response-writer";

export const healthRouter = Router();

healthRouter.get("/health", (_request, response) => {
  ResponseWriter.success(response, { ok: true }, "Backend is healthy.");
});
