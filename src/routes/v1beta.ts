/* 提供对外 Gemini 风格的 /v1beta 路由，并把请求转给 Vertex AI。 */

import { Readable } from "node:stream";
import type { ReadableStream as NodeReadableStream } from "node:stream/web";
import type { FastifyInstance } from "fastify";
import { relayJsonError, sendGoogleError } from "../errors";
import { createProxyAuthHook } from "../services/api-key-auth";
import { ModelRegistry } from "../services/model-registry";
import { VertexClient } from "../services/vertex-client";
import { parseModelAction } from "../utils/model-action";

interface V1BetaRouteDeps {
  apiKeys: string[];
  modelRegistry: ModelRegistry;
  vertexClient: VertexClient;
}

export function registerV1BetaRoutes(fastify: FastifyInstance, deps: V1BetaRouteDeps): void {
  fastify.addHook("preHandler", createProxyAuthHook(deps.apiKeys));

  fastify.get("/v1beta/models", async (_request, reply) => {
    return reply.send({
      models: deps.modelRegistry.listPublicModels()
    });
  });

  fastify.post("/v1beta/models/:modelAction", async (request, reply) => {
    const { modelAction } = request.params as { modelAction: string };
    const parsed = parseModelAction(modelAction);

    if (!parsed) {
      return sendGoogleError(
        reply,
        404,
        "只支持 /v1beta/models/{model}:generateContent 和 /v1beta/models/{model}:streamGenerateContent。"
      );
    }

    const registeredModel = deps.modelRegistry.getByAlias(parsed.alias);
    if (!registeredModel) {
      return sendGoogleError(reply, 404, `未配置模型别名: ${parsed.alias}`, "NOT_FOUND");
    }

    if (parsed.action === "streamGenerateContent" && !registeredModel.supportsStreaming) {
      return sendGoogleError(
        reply,
        400,
        `模型 ${parsed.alias} 当前禁用了流式转发。请在 models.json 中开启 supportsStreaming，或改用 generateContent。`,
        "FAILED_PRECONDITION"
      );
    }

    const upstreamResponse =
      parsed.action === "generateContent"
        ? await deps.vertexClient.generateContent(registeredModel, request.body)
        : await deps.vertexClient.streamGenerateContent(registeredModel, request.body);

    if (!upstreamResponse.ok) {
      return relayJsonError(reply, upstreamResponse);
    }

    reply.code(upstreamResponse.status);

    const contentType = upstreamResponse.headers.get("content-type");
    if (contentType) {
      reply.header("content-type", contentType);
    }

    const cacheControl = upstreamResponse.headers.get("cache-control");
    if (cacheControl) {
      reply.header("cache-control", cacheControl);
    }

    if (!upstreamResponse.body) {
      return sendGoogleError(reply, 502, "Vertex AI 未返回响应体。", "BAD_GATEWAY");
    }

    if (parsed.action === "generateContent") {
      const payload = await upstreamResponse.json();
      return reply.send(payload);
    }

    reply.header("x-accel-buffering", "no");
    return reply.send(
      Readable.fromWeb(upstreamResponse.body as NodeReadableStream<Uint8Array>)
    );
  });
}
