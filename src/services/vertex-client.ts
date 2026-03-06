/* 负责把 Gemini 风格请求转发到 Vertex AI tuned endpoint。 */

import type { RegisteredModel } from "./model-registry";
import { GoogleAccessTokenProvider } from "./google-auth";

type VertexAction = "generateContent" | "streamGenerateContent";

interface VertexClientOptions {
  apiVersion: string;
  requestTimeoutMs: number;
}

export class VertexClient {
  public constructor(
    private readonly tokenProvider: GoogleAccessTokenProvider,
    private readonly options: VertexClientOptions
  ) {}

  public generateContent(model: RegisteredModel, body: unknown): Promise<Response> {
    return this.request(model, "generateContent", body, false);
  }

  public streamGenerateContent(model: RegisteredModel, body: unknown): Promise<Response> {
    return this.request(model, "streamGenerateContent", body, true);
  }

  private async request(
    model: RegisteredModel,
    action: VertexAction,
    body: unknown,
    preferSse: boolean
  ): Promise<Response> {
    const url = new URL(
      `https://${model.location}-aiplatform.googleapis.com/${this.options.apiVersion}/${model.endpoint}:${action}`
    );

    if (preferSse) {
      url.searchParams.set("alt", "sse");
    }

    const accessToken = await this.tokenProvider.getAccessToken();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), this.options.requestTimeoutMs);

    try {
      return await fetch(url, {
        method: "POST",
        headers: {
          authorization: `Bearer ${accessToken}`,
          "content-type": "application/json; charset=utf-8",
          accept: preferSse ? "text/event-stream" : "application/json"
        },
        body: JSON.stringify(body ?? {}),
        signal: controller.signal
      });
    } finally {
      clearTimeout(timeout);
    }
  }
}
