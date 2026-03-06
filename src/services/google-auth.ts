/* 通过服务账号 JSON 换取 Vertex AI 需要的访问令牌。 */

import { GoogleAuth } from "google-auth-library";

const CLOUD_PLATFORM_SCOPE = "https://www.googleapis.com/auth/cloud-platform";

export class GoogleAccessTokenProvider {
  private readonly clientPromise: ReturnType<GoogleAuth["getClient"]>;

  public constructor(private readonly keyFile: string) {
    const auth = new GoogleAuth({
      keyFile,
      scopes: [CLOUD_PLATFORM_SCOPE]
    });

    this.clientPromise = auth.getClient();
  }

  public async getAccessToken(): Promise<string> {
    const client = await this.clientPromise;
    const token = await client.getAccessToken();
    const value = typeof token === "string" ? token : token?.token;

    if (!value) {
      throw new Error(`无法通过服务账号文件获取 Google Cloud access token: ${this.keyFile}`);
    }

    return value;
  }
}
