# Geminihyena Proxy

一个部署在 Linux VPS 上的 Gemini-compatible API proxy。

它对外提供 Gemini 风格的 `/v1beta` 接口，对内把请求转发到 Google Cloud Vertex AI 上已经微调好的 Gemini 2.5 Flash tuned endpoint。

## 1. 官方文档结论

下面这些结论都来自 Google 官方文档，时间基准为 2026-03-06：

1. **公有 Gemini API 和 Vertex AI 不是一套资源路径。**
   公有 Gemini API 走 `generativelanguage.googleapis.com`，常见是 `v1beta/models/{model}:generateContent`，通常用 API Key。
   Vertex AI 走 `LOCATION-aiplatform.googleapis.com`，Gemini 内容生成接口在 `projects/*/locations/*/publishers/google/models/*` 或 `projects/*/locations/*/endpoints/*` 下。

2. **Vertex AI 上微调后的 Gemini 2.5 Flash 模型，推理时应该调用 tuned endpoint。**
   Google 在 Vertex AI 的 supervised tuning 文档里说明，调优结果会产出 tuned model，并可部署到 endpoint；推理时应向这个 endpoint 发 `generateContent` 请求，而不是继续拿基础模型名直接调用。

3. **REST 路径格式应使用 endpoint 资源。**
   本项目按官方 `projects.locations.endpoints.generateContent` / `projects.locations.endpoints.streamGenerateContent` 文档实现，内部目标路径格式为：

   - `https://{location}-aiplatform.googleapis.com/v1/projects/{project}/locations/{location}/endpoints/{endpoint}:generateContent`
   - `https://{location}-aiplatform.googleapis.com/v1/projects/{project}/locations/{location}/endpoints/{endpoint}:streamGenerateContent`

4. **Vertex AI 鉴权应该用 Google Cloud access token。**
   也就是服务账号 JSON 换出来的 OAuth 2.0 Bearer token，作用域使用 `https://www.googleapis.com/auth/cloud-platform`。

5. **`generateContent` 适用于 tuned endpoint。**
   这是 Vertex AI 官方 REST 参考直接写明的。

6. **`streamGenerateContent` 在官方文档里有一处不完全一致。**
   Vertex AI 的 REST 参考页列出了 tuned endpoint 的 `streamGenerateContent`。
   但 Vertex AI 的 endpoint 类型对比页又写到 shared public endpoint 不支持 streaming，而 tuned Gemini model deployment 正是部署在 shared public endpoint 上。
   所以这个代理做了一个保守兼容策略：
   - 路由层保留 `/streamGenerateContent`
   - 模型配置里允许用 `supportsStreaming` 显式开关
   - 开启时直接透传 Vertex AI 流式接口
   - 如果你的 tuned endpoint 在当前地区或项目下被 Vertex 拒绝流式，请把 `supportsStreaming` 设为 `false`

## 2. 官方文档链接

- Vertex AI supervised tuning:
  https://cloud.google.com/vertex-ai/generative-ai/docs/models/gemini-use-supervised-tuning
- Vertex AI endpoint `generateContent`:
  https://cloud.google.com/vertex-ai/generative-ai/docs/reference/rest/v1/projects.locations.endpoints/generateContent
- Vertex AI endpoint `streamGenerateContent`:
  https://cloud.google.com/vertex-ai/generative-ai/docs/reference/rest/v1/projects.locations.endpoints/streamGenerateContent
- Vertex AI endpoint 类型对比:
  https://cloud.google.com/vertex-ai/docs/predictions/choose-endpoint-type
- Gemini API 公有接口文档总览:
  https://ai.google.dev/gemini-api/docs
- Gemini API 变更记录（可看到调优迁移到 Vertex AI 的说明）:
  https://ai.google.dev/gemini-api/docs/changelog

## 3. 兼容策略

这个代理不是“公有 Gemini API 的全量镜像”，而是“面向 Vertex tuned endpoint 的最小兼容层”。

### 已实现

- `GET /v1beta/models`
- `POST /v1beta/models/:model:generateContent`
- `POST /v1beta/models/:model:streamGenerateContent`

### 兼容做法

1. 外部 `:model` 不是 Google 的基础模型名，而是你自己配置的**别名**。
2. 代理内部把别名映射到 `projects/.../locations/.../endpoints/...`。
3. `GET /v1beta/models` 返回的是**本地已配置别名列表**，不是 Google 官方全量模型目录。
4. 请求体尽量直接透传 Gemini / Vertex 通用字段，例如 `contents`、`systemInstruction`、`generationConfig`、`safetySettings`、`tools`。
5. 外部鉴权支持下面几种写法，方便兼容现有 Gemini SDK 或自定义上游：
   - `?key=YOUR_PROXY_KEY`
   - `x-goog-api-key: YOUR_PROXY_KEY`
   - `x-api-key: YOUR_PROXY_KEY`
   - `Authorization: Bearer YOUR_PROXY_KEY`
6. 流式接口默认走 Vertex `streamGenerateContent?alt=sse` 并直接流式转发，不把完整响应读进内存。

## 4. 项目结构

```text
.
├── config/
│   └── models.example.json
├── deploy/
│   └── systemd/
│       └── geminihyena-proxy.service
├── helloagents/
│   ├── CHANGELOG.md
│   ├── project.md
│   ├── wiki/
│   │   ├── overview.md
│   │   ├── arch.md
│   │   ├── api.md
│   │   ├── data.md
│   │   └── modules/
│   │       └── proxy.md
│   └── history/
│       ├── index.md
│       └── 2026-03/
│           └── 202603061044_vertex_gemini_proxy/
│               ├── why.md
│               ├── how.md
│               └── task.md
├── src/
│   ├── routes/
│   │   └── v1beta.ts
│   ├── services/
│   │   ├── api-key-auth.ts
│   │   ├── google-auth.ts
│   │   ├── model-registry.ts
│   │   └── vertex-client.ts
│   ├── utils/
│   │   └── model-action.ts
│   ├── app.ts
│   ├── config.ts
│   ├── errors.ts
│   └── server.ts
├── tests/
│   └── model-registry.test.ts
├── .dockerignore
├── .env.example
├── .gitignore
├── docker-compose.yml
├── Dockerfile
├── package-lock.json
├── package.json
├── README.md
└── tsconfig.json
```

## 5. 环境变量

参考 `.env.example`：

```env
HOST=0.0.0.0
PORT=3000
PUBLISH_PORT=3000
LOG_LEVEL=info
TRUST_PROXY=false
BODY_LIMIT_BYTES=20971520
REQUEST_TIMEOUT_MS=600000
VERTEX_API_VERSION=v1
PROXY_API_KEYS=replace-with-a-long-random-key
MODEL_CONFIG_PATH=/app/config/models.json
GOOGLE_APPLICATION_CREDENTIALS=/run/secrets/gcp-service-account.json
```

说明：

- `PROXY_API_KEYS` 支持多个，逗号分隔。
- `PUBLISH_PORT` 只给 Docker Compose 用，控制 VPS 对外暴露的端口。
- `MODEL_CONFIG_PATH` 指向模型别名映射文件。
- `GOOGLE_APPLICATION_CREDENTIALS` 指向服务账号 JSON 文件。
- 如果你是 systemd 直接跑宿主机进程，请把上面两个路径改成宿主机真实路径，例如 `/etc/geminihyena/models.json`。

## 6. 模型别名配置

创建 `config/models.json`，可以参考 `config/models.example.json`：

```json
{
  "models": [
    {
      "alias": "gemini-2.5-flash-tuned",
      "endpoint": "projects/YOUR_PROJECT_ID/locations/us-central1/endpoints/YOUR_TUNED_ENDPOINT_ID",
      "displayName": "Gemini 2.5 Flash Tuned",
      "description": "Vertex AI tuned Gemini 2.5 Flash endpoint alias exposed by this proxy.",
      "baseModel": "gemini-2.5-flash",
      "version": "vertex-tuned",
      "supportsStreaming": true
    }
  ]
}
```

字段说明：

- `alias`: 对外暴露的 Gemini 风格模型名
- `endpoint`: Vertex AI tuned endpoint 资源名
- `supportsStreaming`: 如果你所在地区或当前 endpoint 实际不支持流式，请改成 `false`

## 7. 本地运行

### 方式 A：Node.js 直接运行

1. 复制环境变量模板
   `cp .env.example .env`

2. 把 `.env` 中的路径改成宿主机真实路径，例如：
   - `MODEL_CONFIG_PATH=/etc/geminihyena/models.json`
   - `GOOGLE_APPLICATION_CREDENTIALS=/etc/geminihyena/service-account.json`

3. 安装依赖并构建

   ```bash
   npm ci
   npm run build
   npm start
   ```

### 方式 B：Docker Compose

1. 准备文件
   - `.env`
   - `config/models.json`
   - `secrets/service-account.json`

2. 启动

   ```bash
   docker compose up -d --build
   ```

3. 查看日志

   ```bash
   docker compose logs -f gemini-proxy
   ```

4. 停止

   ```bash
   docker compose down
   ```

## 8. Docker 安全挂载方案

不要把服务账号 JSON 写进镜像，也不要提交到 Git。

本项目推荐这样挂载：

```yaml
volumes:
  - ./config/models.json:/app/config/models.json:ro
  - ./secrets/service-account.json:/run/secrets/gcp-service-account.json:ro
```

这样做的好处：

- 镜像里不含密钥
- 换账号文件时不用重建镜像
- 容器里按只读方式挂载

## 9. 上游容器如何访问代理

如果上游应用和本代理在同一个 `docker-compose.yml` 或同一个 Docker network 里：

- 访问地址写成 `http://gemini-proxy:3000`
- `gemini-proxy` 就是 Compose 服务名

例如上游应用把原来的 Gemini base URL 改成：

```text
http://gemini-proxy:3000/v1beta
```

并把原来的 API key 换成你配置的 `PROXY_API_KEYS` 之一。

## 10. VPS 部署建议

最短路径建议：

1. VPS 上安装 Docker Engine 和 Docker Compose Plugin
2. 把仓库放到例如 `/opt/geminihyena`
3. 在 `config/` 和 `secrets/` 下准备配置文件
4. 用 `docker compose up -d --build` 启动
5. 反向代理层再接 Nginx 或 Caddy，做 HTTPS 和访问控制

如果你不想跑 Docker，也可以用 systemd 直接托管 Node 进程，见 `deploy/systemd/geminihyena-proxy.service`。

## 11. systemd 启动方式

以下示例假设代码在 `/opt/geminihyena`，配置在 `/etc/geminihyena`：

1. 构建项目

   ```bash
   cd /opt/geminihyena
   npm ci
   npm run build
   ```

2. 准备环境变量文件 `/opt/geminihyena/.env`

   ```env
   HOST=0.0.0.0
   PORT=3000
   LOG_LEVEL=info
   TRUST_PROXY=true
   BODY_LIMIT_BYTES=20971520
   REQUEST_TIMEOUT_MS=600000
   VERTEX_API_VERSION=v1
   PROXY_API_KEYS=replace-with-a-long-random-key
   MODEL_CONFIG_PATH=/etc/geminihyena/models.json
   GOOGLE_APPLICATION_CREDENTIALS=/etc/geminihyena/service-account.json
   ```

3. 安装 service 文件

   ```bash
   sudo cp deploy/systemd/geminihyena-proxy.service /etc/systemd/system/
   sudo systemctl daemon-reload
   sudo systemctl enable --now geminihyena-proxy
   ```

4. 查看状态

   ```bash
   sudo systemctl status geminihyena-proxy
   sudo journalctl -u geminihyena-proxy -f
   ```

## 12. 测试命令

### curl

列出模型：

```bash
curl "http://127.0.0.1:3000/v1beta/models?key=replace-with-a-long-random-key"
```

生成内容：

```bash
curl "http://127.0.0.1:3000/v1beta/models/gemini-2.5-flash-tuned:generateContent?key=replace-with-a-long-random-key" \
  -H "Content-Type: application/json" \
  -d '{
    "contents": [
      {
        "role": "user",
        "parts": [
          { "text": "请用三句话介绍这个代理服务。" }
        ]
      }
    ]
  }'
```

流式生成：

```bash
curl -N "http://127.0.0.1:3000/v1beta/models/gemini-2.5-flash-tuned:streamGenerateContent?alt=sse&key=replace-with-a-long-random-key" \
  -H "Content-Type: application/json" \
  -d '{
    "contents": [
      {
        "role": "user",
        "parts": [
          { "text": "请用要点列出这个代理的作用。" }
        ]
      }
    ]
  }'
```

### PowerShell `Invoke-RestMethod`

列出模型：

```powershell
Invoke-RestMethod `
  -Method Get `
  -Uri "http://127.0.0.1:3000/v1beta/models?key=replace-with-a-long-random-key"
```

生成内容：

```powershell
$body = @{
  contents = @(
    @{
      role = "user"
      parts = @(
        @{ text = "请用三句话介绍这个代理服务。" }
      )
    }
  )
} | ConvertTo-Json -Depth 20

Invoke-RestMethod `
  -Method Post `
  -Uri "http://127.0.0.1:3000/v1beta/models/gemini-2.5-flash-tuned:generateContent?key=replace-with-a-long-random-key" `
  -ContentType "application/json" `
  -Body $body
```

流式接口也可以用 `Invoke-RestMethod` 调，但 PowerShell 通常会等完整响应结束后再显示内容，不适合观察实时 SSE。
如果你要看实时流输出，建议在 PowerShell 里直接用：

```powershell
curl.exe -N "http://127.0.0.1:3000/v1beta/models/gemini-2.5-flash-tuned:streamGenerateContent?alt=sse&key=replace-with-a-long-random-key" `
  -H "Content-Type: application/json" `
  -d "{\"contents\":[{\"role\":\"user\",\"parts\":[{\"text\":\"请流式回答：你好。\"}]}]}"
```

## 13. 已验证内容

- `npm run build`
- `npm test`

## 14. 当前限制

1. 只实现了你要求的 3 个 `/v1beta` 路由。
2. `/v1beta/models` 返回的是本地别名，不是 Google 官方模型总表。
3. 流式能力是否可用，最终仍取决于你当前 Vertex tuned endpoint 的实际能力和 Google 侧限制。
