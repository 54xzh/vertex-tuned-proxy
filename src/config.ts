/* 启动配置集中在这里校验，尽量把错误提前到进程启动阶段暴露。 */

import { config as loadDotenv } from "dotenv";
import { resolve } from "node:path";
import { loadRegisteredModels, type RegisteredModel } from "./services/model-registry";

loadDotenv();

export interface AppConfig {
  host: string;
  port: number;
  logLevel: string;
  trustProxy: boolean;
  bodyLimitBytes: number;
  requestTimeoutMs: number;
  vertexApiVersion: string;
  googleApplicationCredentials: string;
  modelConfigPath: string;
  apiKeys: string[];
  models: RegisteredModel[];
}

function getRequiredEnv(name: string, env: NodeJS.ProcessEnv): string {
  const value = env[name]?.trim();
  if (!value) {
    throw new Error(`缺少必填环境变量: ${name}`);
  }

  return value;
}

function parseNumberEnv(name: string, rawValue: string | undefined, fallback: number): number {
  if (!rawValue?.trim()) {
    return fallback;
  }

  const parsed = Number.parseInt(rawValue, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    throw new Error(`环境变量 ${name} 必须是正整数。`);
  }

  return parsed;
}

function parseBooleanEnv(rawValue: string | undefined, fallback: boolean): boolean {
  if (!rawValue?.trim()) {
    return fallback;
  }

  const normalized = rawValue.trim().toLowerCase();
  if (["1", "true", "yes", "on"].includes(normalized)) {
    return true;
  }

  if (["0", "false", "no", "off"].includes(normalized)) {
    return false;
  }

  throw new Error(`无法解析布尔环境变量值: ${rawValue}`);
}

function parseApiKeys(rawValue: string): string[] {
  const keys = rawValue
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

  if (keys.length === 0) {
    throw new Error("PROXY_API_KEYS 不能为空。");
  }

  return keys;
}

export function loadAppConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const modelConfigPath = resolve(getRequiredEnv("MODEL_CONFIG_PATH", env));
  const googleApplicationCredentials = resolve(
    getRequiredEnv("GOOGLE_APPLICATION_CREDENTIALS", env)
  );

  return {
    host: env.HOST?.trim() || "0.0.0.0",
    port: parseNumberEnv("PORT", env.PORT, 3000),
    logLevel: env.LOG_LEVEL?.trim() || "info",
    trustProxy: parseBooleanEnv(env.TRUST_PROXY, false),
    bodyLimitBytes: parseNumberEnv("BODY_LIMIT_BYTES", env.BODY_LIMIT_BYTES, 20 * 1024 * 1024),
    requestTimeoutMs: parseNumberEnv("REQUEST_TIMEOUT_MS", env.REQUEST_TIMEOUT_MS, 10 * 60 * 1000),
    vertexApiVersion: env.VERTEX_API_VERSION?.trim() || "v1",
    googleApplicationCredentials,
    modelConfigPath,
    apiKeys: parseApiKeys(getRequiredEnv("PROXY_API_KEYS", env)),
    models: loadRegisteredModels(modelConfigPath)
  };
}

export const appConfig = loadAppConfig();
