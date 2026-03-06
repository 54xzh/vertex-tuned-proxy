/* 统一生成接近 Google API 风格的错误响应，减少路由层重复代码。 */

import type { FastifyReply } from "fastify";

const GOOGLE_STATUS_BY_HTTP: Record<number, string> = {
  400: "INVALID_ARGUMENT",
  401: "UNAUTHENTICATED",
  403: "PERMISSION_DENIED",
  404: "NOT_FOUND",
  408: "DEADLINE_EXCEEDED",
  409: "ABORTED",
  413: "FAILED_PRECONDITION",
  415: "INVALID_ARGUMENT",
  429: "RESOURCE_EXHAUSTED",
  499: "CANCELLED",
  500: "INTERNAL",
  501: "UNIMPLEMENTED",
  502: "BAD_GATEWAY",
  503: "UNAVAILABLE",
  504: "DEADLINE_EXCEEDED"
};

export function googleError(
  statusCode: number,
  message: string,
  status?: string,
  details?: unknown[]
): { error: { code: number; message: string; status: string; details?: unknown[] } } {
  return {
    error: {
      code: statusCode,
      message,
      status: status ?? GOOGLE_STATUS_BY_HTTP[statusCode] ?? "UNKNOWN",
      ...(details && details.length > 0 ? { details } : {})
    }
  };
}

export function sendGoogleError(
  reply: FastifyReply,
  statusCode: number,
  message: string,
  status?: string,
  details?: unknown[]
) {
  return reply
    .code(statusCode)
    .type("application/json; charset=utf-8")
    .send(googleError(statusCode, message, status, details));
}

export async function relayJsonError(reply: FastifyReply, response: Response) {
  const contentType = response.headers.get("content-type") ?? "";

  if (contentType.includes("application/json")) {
    try {
      const payload = await response.json();
      return reply.code(response.status).type("application/json; charset=utf-8").send(payload);
    } catch {
      return sendGoogleError(
        reply,
        response.status,
        response.statusText || "上游返回了无法解析的 JSON 错误响应。"
      );
    }
  }

  const text = await response.text();
  return sendGoogleError(reply, response.status, text || response.statusText || "上游返回错误。");
}
