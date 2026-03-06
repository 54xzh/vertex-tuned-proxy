/* 对外暴露 Gemini 风格接口时，先做一层自定义 API Key 校验。 */

import { timingSafeEqual } from "node:crypto";
import type { FastifyReply, FastifyRequest, preHandlerHookHandler } from "fastify";
import { sendGoogleError } from "../errors";

function headerToString(value: string | string[] | undefined): string | undefined {
  if (Array.isArray(value)) {
    return value[0];
  }

  return value;
}

function extractBearerToken(authorization: string | undefined): string | undefined {
  if (!authorization) {
    return undefined;
  }

  const [scheme, ...rest] = authorization.trim().split(/\s+/);
  if (scheme.toLowerCase() !== "bearer" || rest.length === 0) {
    return undefined;
  }

  return rest.join(" ").trim();
}

function extractProxyApiKey(request: FastifyRequest): string | undefined {
  const query = request.query as Record<string, unknown>;
  const queryKey = typeof query.key === "string" ? query.key.trim() : undefined;
  if (queryKey) {
    return queryKey;
  }

  const xGoogApiKey = headerToString(request.headers["x-goog-api-key"]);
  if (xGoogApiKey?.trim()) {
    return xGoogApiKey.trim();
  }

  const xApiKey = headerToString(request.headers["x-api-key"]);
  if (xApiKey?.trim()) {
    return xApiKey.trim();
  }

  return extractBearerToken(headerToString(request.headers.authorization));
}

function buildApiKeyMatcher(apiKeys: string[]) {
  const secretBuffers = apiKeys.map((item) => Buffer.from(item));

  return (candidate: string | undefined): boolean => {
    if (!candidate) {
      return false;
    }

    const candidateBuffer = Buffer.from(candidate);
    return secretBuffers.some((secretBuffer) => {
      if (secretBuffer.length !== candidateBuffer.length) {
        return false;
      }

      return timingSafeEqual(secretBuffer, candidateBuffer);
    });
  };
}

export function createProxyAuthHook(apiKeys: string[]): preHandlerHookHandler {
  const matches = buildApiKeyMatcher(apiKeys);

  return async function proxyAuthHook(request: FastifyRequest, reply: FastifyReply) {
    const apiKey = extractProxyApiKey(request);
    if (matches(apiKey)) {
      return;
    }

    return sendGoogleError(
      reply,
      401,
      "缺少有效的代理 API Key。请使用 query.key、x-goog-api-key、x-api-key 或 Authorization: Bearer。",
      "UNAUTHENTICATED"
    );
  };
}
