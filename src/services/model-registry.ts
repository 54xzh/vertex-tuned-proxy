/* 负责加载模型别名文件，并把本地别名转成 Vertex tuned endpoint 信息。 */

import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const ENDPOINT_RESOURCE_PATTERN = /^projects\/([^/]+)\/locations\/([^/]+)\/endpoints\/([^/]+)$/;
const ALIAS_PATTERN = /^[A-Za-z0-9._-]+$/;

interface RawModelRecord {
  alias?: string;
  endpoint?: string;
  displayName?: string;
  description?: string;
  baseModel?: string;
  version?: string;
  supportsStreaming?: boolean;
}

interface RawModelConfigFile {
  models?: RawModelRecord[];
}

export interface RegisteredModel {
  alias: string;
  endpoint: string;
  projectId: string;
  location: string;
  endpointId: string;
  displayName: string;
  description: string;
  baseModel: string;
  version: string;
  supportsStreaming: boolean;
}

export interface PublicModelDescriptor {
  name: string;
  displayName: string;
  description: string;
  version: string;
  baseModelId: string;
  supportedGenerationMethods: string[];
}

export function loadRegisteredModels(filePath: string): RegisteredModel[] {
  const absolutePath = resolve(filePath);
  const fileText = readFileSync(absolutePath, "utf8");
  const parsed = JSON.parse(fileText) as RawModelConfigFile;

  if (!Array.isArray(parsed.models) || parsed.models.length === 0) {
    throw new Error(`模型配置文件无效: ${absolutePath} 必须包含非空的 models 数组。`);
  }

  const seenAliases = new Set<string>();

  return parsed.models.map((record, index) => {
    const ordinal = index + 1;
    const alias = record.alias?.trim();
    const endpoint = record.endpoint?.trim();

    if (!alias || !ALIAS_PATTERN.test(alias)) {
      throw new Error(`模型配置第 ${ordinal} 项缺少合法 alias。仅支持字母、数字、点、下划线和短横线。`);
    }

    if (seenAliases.has(alias)) {
      throw new Error(`模型别名重复: ${alias}`);
    }
    seenAliases.add(alias);

    if (!endpoint) {
      throw new Error(`模型配置第 ${ordinal} 项缺少 endpoint。`);
    }

    const endpointMatch = endpoint.match(ENDPOINT_RESOURCE_PATTERN);
    if (!endpointMatch) {
      throw new Error(
        `模型 ${alias} 的 endpoint 格式无效。期望格式: projects/{project}/locations/{location}/endpoints/{endpoint}`
      );
    }

    const [, projectId, location, endpointId] = endpointMatch;

    return {
      alias,
      endpoint,
      projectId,
      location,
      endpointId,
      displayName: record.displayName?.trim() || alias,
      description:
        record.description?.trim() || "Vertex AI tuned Gemini endpoint exposed by this proxy.",
      baseModel: record.baseModel?.trim() || "gemini-2.5-flash",
      version: record.version?.trim() || "vertex-tuned",
      supportsStreaming: record.supportsStreaming ?? true
    };
  });
}

export class ModelRegistry {
  private readonly modelsByAlias: Map<string, RegisteredModel>;

  public constructor(private readonly models: RegisteredModel[]) {
    this.modelsByAlias = new Map(models.map((model) => [model.alias, model]));
  }

  public count(): number {
    return this.models.length;
  }

  public getByAlias(alias: string): RegisteredModel | undefined {
    return this.modelsByAlias.get(alias);
  }

  public listPublicModels(): PublicModelDescriptor[] {
    return this.models.map((model) => ({
      name: `models/${model.alias}`,
      displayName: model.displayName,
      description: model.description,
      version: model.version,
      baseModelId: model.baseModel,
      supportedGenerationMethods: model.supportsStreaming
        ? ["generateContent", "streamGenerateContent"]
        : ["generateContent"]
    }));
  }
}
