import type { Request } from "express";

export default class RequestReader {
  static body<TBody>(request: Request): Partial<TBody> {
    return (request.body ?? {}) as Partial<TBody>;
  }

  static bodyValue<TBody, TKey extends keyof TBody>(
    request: Request,
    key: TKey,
  ): TBody[TKey] | undefined {
    return RequestReader.body<TBody>(request)[key];
  }
}
