import type { Response } from "express";

export default class ResponseWriter {
  static success<T>(
    response: Response,
    data: T,
    message = "Success",
  ): Response {
    return response.status(200).json({
      success: true,
      data,
      message,
    });
  }

  static accepted<T>(
    response: Response,
    data: T,
    message = "Accepted",
  ): Response {
    return response.status(202).json({
      success: true,
      data,
      message,
    });
  }

  static error(
    response: Response,
    statusCode: number,
    message = "Error",
  ): Response {
    return response.status(statusCode).json({
      success: false,
      statusCode,
      message,
    });
  }

  static unauthorized(response: Response, message = "Unauthorized"): Response {
    return ResponseWriter.error(response, 401, message);
  }

  static forbidden(response: Response, message = "Forbidden"): Response {
    return ResponseWriter.error(response, 403, message);
  }

  static notFound(response: Response, message = "Not Found"): Response {
    return ResponseWriter.error(response, 404, message);
  }

  static badRequest(response: Response, message = "Bad Request"): Response {
    return ResponseWriter.error(response, 400, message);
  }

  static internalServerError(
    response: Response,
    message = "Internal Server Error",
  ): Response {
    return ResponseWriter.error(response, 500, message);
  }

  static serviceUnavailable(
    response: Response,
    message = "Service Unavailable",
  ): Response {
    return ResponseWriter.error(response, 503, message);
  }
}
