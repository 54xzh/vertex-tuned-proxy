/* 组装 Fastify 应用，把配置、鉴权和 Vertex 转发能力串起来。 */

import Fastify, { type FastifyInstance } from "fastify";
import type { AppConfig } from "./config";
import { googleError } from "./errors";
import { registerV1BetaRoutes } from "./routes/v1beta";
import { GoogleAccessTokenProvider } from "./services/google-auth";
import { ModelRegistry } from "./services/model-registry";
import { VertexClient } from "./services/vertex-client";

export function buildApp(config: AppConfig): FastifyInstance {
  const app = Fastify({
    logger: {
      level: config.logLevel,
      redact: {
        paths: [
          "req.headers.authorization",
          "req.headers.x-api-key",
          "req.headers.x-goog-api-key",
          "req.query.key"
        ],
        remove: true
      }
    },
    bodyLimit: config.bodyLimitBytes,
    trustProxy: config.trustProxy
  });

  const modelRegistry = new ModelRegistry(config.models);
  const tokenProvider = new GoogleAccessTokenProvider(config.googleApplicationCredentials);
  const vertexClient = new VertexClient(tokenProvider, {
    apiVersion: config.vertexApiVersion,
    requestTimeoutMs: config.requestTimeoutMs
  });

  app.get("/healthz", async () => ({
    status: "ok",
    modelCount: modelRegistry.count()
  }));

  registerV1BetaRoutes(app, {
    apiKeys: config.apiKeys,
    modelRegistry,
    vertexClient
  });

  app.setErrorHandler((error, request, reply) => {
    request.log.error({ err: error }, "请求处理失败");

    if (reply.sent) {
      return;
    }

    if (error instanceof Error && error.name === "AbortError") {
      reply.code(504).send(googleError(504, "请求 Vertex AI 超时。", "DEADLINE_EXCEEDED"));
      return;
    }

    if ((error as { statusCode?: number }).statusCode === 413) {
      reply
        .code(413)
        .send(googleError(413, "请求体超过代理允许的大小限制。", "FAILED_PRECONDITION"));
      return;
    }

    reply.code(500).send(googleError(500, "代理内部错误。", "INTERNAL"));
  });

  return app;
}
