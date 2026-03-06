/* 轻量测试确保模型映射和路径解析在启动前就能发现问题。 */

import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, it } from "node:test";
import { ModelRegistry, loadRegisteredModels } from "../src/services/model-registry";
import { parseModelAction } from "../src/utils/model-action";

const tempPaths: string[] = [];

afterEach(() => {
  while (tempPaths.length > 0) {
    const current = tempPaths.pop();
    if (current) {
      rmSync(current, { recursive: true, force: true });
    }
  }
});

describe("loadRegisteredModels", () => {
  it("should parse Vertex endpoint resources from config file", () => {
    const tempDir = mkdtempSync(join(tmpdir(), "geminihyena-"));
    tempPaths.push(tempDir);

    const filePath = join(tempDir, "models.json");
    writeFileSync(
      filePath,
      JSON.stringify({
        models: [
          {
            alias: "gemini-2.5-flash-tuned",
            endpoint: "projects/demo-project/locations/us-central1/endpoints/1234567890",
            supportsStreaming: false
          }
        ]
      }),
      "utf8"
    );

    const models = loadRegisteredModels(filePath);
    const registry = new ModelRegistry(models);

    assert.equal(models[0]?.projectId, "demo-project");
    assert.equal(models[0]?.location, "us-central1");
    assert.equal(models[0]?.endpointId, "1234567890");
    assert.equal(registry.listPublicModels()[0]?.supportedGenerationMethods.length, 1);
  });
});

describe("parseModelAction", () => {
  it("should parse generateContent action from Gemini style path segments", () => {
    assert.deepEqual(parseModelAction("demo-model:generateContent"), {
      alias: "demo-model",
      action: "generateContent"
    });
  });

  it("should parse streamGenerateContent action from Gemini style path segments", () => {
    assert.deepEqual(parseModelAction("demo-model:streamGenerateContent"), {
      alias: "demo-model",
      action: "streamGenerateContent"
    });
  });

  it("should reject unsupported action suffixes", () => {
    assert.equal(parseModelAction("demo-model:embedContent"), null);
  });
});
