# vertex-tuned-proxy

把现有的 Gemini `/v1beta` 请求，转发到 Vertex AI 上已经部署好的 tuned endpoint。

这个项目适合这样的场景：你的上游应用已经按 Gemini 的接口格式发请求，但真正想调用的是 Vertex AI 上已经微调并部署好的 Gemini 模型。

## 项目介绍

- 保留 Gemini 风格的 `/v1beta` 路径，尽量少改上游代码
- 用本地模型别名映射到 Vertex AI endpoint
- 用你自己的代理 API Key 控制访问
- 支持 Docker Compose、systemd 和 Node.js 直接运行
- 提供 `/healthz` 健康检查，方便接入监控和反向代理
- 仓库自带 GitHub Actions，可自动构建并发布 Docker 镜像

## 已支持的接口

- `GET /v1beta/models`
- `POST /v1beta/models/{alias}:generateContent`
- `POST /v1beta/models/{alias}:streamGenerateContent`
- `GET /healthz`

## 推荐用法：先用 Docker Compose 跑起来

这是最短路径，也是最适合第一次部署的方式。

### 第 1 步：准备 3 个文件

| 文件 | 作用 | 说明 |
|------|------|------|
| `.env` | 代理运行参数 | 可以直接从 `.env.example` 复制 |
| `config/models.json` | 模型别名映射 | 可以直接从 `config/models.example.json` 复制 |
| `secrets/service-account.json` | Google Cloud 服务账号 | 不要提交到 Git |

至少需要准备这些信息：

- Vertex AI 的 `project id`
- tuned endpoint 的完整资源路径
- 一个可用的服务账号 JSON
- 一串自己定义的代理 API Key

### 第 2 步：复制模板文件

```bash
cp .env.example .env
cp config/models.example.json config/models.json
mkdir -p secrets
```

然后把服务账号 JSON 放到：

```text
secrets/service-account.json
```

### 第 3 步：改 `.env`

Docker Compose 方式下，大部分默认值都能直接用。你通常只需要先改这几个地方：

```env
PROXY_API_KEYS=replace-with-a-long-random-key
MODEL_CONFIG_PATH=/app/config/models.json
GOOGLE_APPLICATION_CREDENTIALS=/run/secrets/gcp-service-account.json
```

说明：

- `PROXY_API_KEYS` 支持多个值，用英文逗号分隔
- `MODEL_CONFIG_PATH` 和 `GOOGLE_APPLICATION_CREDENTIALS` 在 Docker 里通常不用改
- 如果不是用 Docker 跑，而是直接在宿主机运行 Node.js，请把这两个路径改成宿主机真实路径

完整环境变量模板见 [`.env.example`](.env.example)。

## 模型别名怎么填

编辑 `config/models.json`，把别名映射到你的 tuned endpoint：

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

最关键的 3 个字段：

- `alias`：上游实际要传的模型名
- `endpoint`：Vertex AI tuned endpoint 资源路径
- `supportsStreaming`：如果你的 endpoint 不能流式返回，就改成 `false`

模板文件见 [`config/models.example.json`](config/models.example.json)。

## 启动服务

```bash
docker compose up -d --build
```

查看日志：

```bash
docker compose logs -f gemini-proxy
```

停止服务：

```bash
docker compose down
```

Compose 配置文件见 [`docker-compose.yml`](docker-compose.yml)。

## 启动后怎么确认它是好的

先看健康检查：

```bash
curl http://127.0.0.1:3000/healthz
```

正常时会返回类似内容：

```json
{
  "status": "ok",
  "modelCount": 1
}
```

再看模型列表：

```bash
curl "http://127.0.0.1:3000/v1beta/models?key=replace-with-a-long-random-key"
```

如果这里能拿到你配置的别名，说明代理已经能正常读取配置并对外服务。

## 上游应用怎么接这个代理

通常只需要改 3 个地方：

1. 把 base URL 改成你的代理地址，例如 `http://your-host:3000/v1beta`
2. 把模型名改成你在 `config/models.json` 里写的 `alias`
3. 把 API Key 改成 `PROXY_API_KEYS` 里配置的任意一个值

如果上游应用和代理在同一个 Docker network 里，可以直接写：

```text
http://gemini-proxy:3000/v1beta
```

代理支持这些鉴权写法，方便兼容不同客户端：

- `?key=YOUR_PROXY_KEY`
- `x-goog-api-key: YOUR_PROXY_KEY`
- `x-api-key: YOUR_PROXY_KEY`
- `Authorization: Bearer YOUR_PROXY_KEY`

## 请求示例

### 列出模型

```bash
curl "http://127.0.0.1:3000/v1beta/models?key=replace-with-a-long-random-key"
```

### 非流式生成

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

### 流式生成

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

## 其它部署方式

### 方式 A：Node.js 直接运行

```bash
npm ci
npm run build
npm start
```

这种方式下，请把 `.env` 里的这两个路径改成宿主机真实路径：

- `MODEL_CONFIG_PATH`
- `GOOGLE_APPLICATION_CREDENTIALS`

### 方式 B：systemd

如果你想把它长期跑在 Linux VPS 上，可以使用仓库里的 systemd 文件：

[`deploy/systemd/geminihyena-proxy.service`](deploy/systemd/geminihyena-proxy.service)

常见做法是：

1. 把代码放到 `/opt/geminihyena`
2. 把配置文件放到 `/etc/geminihyena`
3. 用 systemd 托管 Node 进程
4. 在前面再接 Nginx 或 Caddy 做 HTTPS

## 常用配置说明

### 环境变量

| 变量 | 默认值 | 说明 |
|------|--------|------|
| `HOST` | `0.0.0.0` | 监听地址 |
| `PORT` | `3000` | 容器内监听端口 |
| `PUBLISH_PORT` | `3000` | Docker Compose 对外暴露端口 |
| `PROXY_API_KEYS` | 无 | 代理自己的访问密钥，必填 |
| `MODEL_CONFIG_PATH` | `/app/config/models.json` | 模型配置文件路径 |
| `GOOGLE_APPLICATION_CREDENTIALS` | `/run/secrets/gcp-service-account.json` | 服务账号 JSON 路径 |
| `REQUEST_TIMEOUT_MS` | `600000` | 请求 Vertex AI 的超时时间 |
| `BODY_LIMIT_BYTES` | `20971520` | 请求体大小上限 |
| `TRUST_PROXY` | `false` | 代理是否信任上游反向代理 |

### `models.json` 字段

| 字段 | 说明 |
|------|------|
| `alias` | 对外暴露的模型名 |
| `endpoint` | Vertex AI tuned endpoint 资源路径 |
| `displayName` | 模型展示名 |
| `description` | 模型说明 |
| `baseModel` | 对应的基础模型名，仅做标识 |
| `version` | 版本说明 |
| `supportsStreaming` | 是否允许流式转发 |

## Docker 使用上的注意事项

- 不要把服务账号 JSON 打进镜像
- 不要把 `secrets/` 提交到 Git
- 推荐用只读挂载方式注入配置和密钥

`docker-compose.yml` 里已经按这个方式处理：

```yaml
volumes:
  - ./config/models.json:/app/config/models.json:ro
  - ./secrets/service-account.json:/run/secrets/gcp-service-account.json:ro
```

## GitHub Actions

仓库里包含一个 Docker 构建工作流：

[`docker-build.yml`](.github/workflows/docker-build.yml)

它会在 `push`、`pull_request` 和手动触发时执行，并使用当前仓库里的 `Dockerfile`：

- `pull_request`：只构建，不推送镜像
- `push`：构建后发布到 `ghcr.io`
- `workflow_dispatch`：手动触发时也会发布到 `ghcr.io`

默认镜像地址是：

```text
ghcr.io/<你的 GitHub 用户名或组织名>/<仓库名>
```

例如仓库地址如果是 `octo-org/geminihyena`，镜像就会发布到：

```text
ghcr.io/octo-org/geminihyena
```

默认标签规则：

- 默认分支会带 `latest`
- 普通分支会带分支名标签
- Git tag 会按语义化版本生成标签
- 每次构建都会带一个提交哈希标签

工作流使用 `GITHUB_TOKEN` 登录 GHCR，所以一般不需要额外配置 Docker 用户名和密码；只要仓库允许 Actions 写入 packages 即可。

## 当前限制

1. 这不是 Google 官方 Gemini API 的全量镜像，只实现了当前代理需要的几个接口。
2. `/v1beta/models` 返回的是你本地配置的别名，不是 Google 官方全量模型目录。
3. 流式能力最终仍取决于你的 Vertex AI tuned endpoint 是否真的支持流式返回。

## 为什么这里要用 Vertex endpoint

这个代理不是把请求转给公有 Gemini API，而是转给 Vertex AI 上已经部署好的 tuned endpoint。

原因很简单：

- 公有 Gemini API 和 Vertex AI 不是同一套资源路径
- Vertex AI 上的微调模型应该按 endpoint 来调用
- 鉴权方式也不是 API Key，而是 Google Cloud access token

如果你想看官方依据，可以从这里开始：

- Vertex AI supervised tuning:
  https://cloud.google.com/vertex-ai/generative-ai/docs/models/gemini-use-supervised-tuning
- Vertex AI endpoint `generateContent`:
  https://cloud.google.com/vertex-ai/generative-ai/docs/reference/rest/v1/projects.locations.endpoints/generateContent
- Vertex AI endpoint `streamGenerateContent`:
  https://cloud.google.com/vertex-ai/generative-ai/docs/reference/rest/v1/projects.locations.endpoints/streamGenerateContent
- Gemini API 文档总览:
  https://ai.google.dev/gemini-api/docs

## 本地验证过的命令

- `npm run build`
- `npm test`
