/* 进程入口：加载配置、启动 HTTP 服务，并处理优雅退出。 */

import { buildApp } from "./app";
import { appConfig } from "./config";

async function main(): Promise<void> {
  const app = buildApp(appConfig);

  const shutdown = async (signal: NodeJS.Signals) => {
    app.log.info({ signal }, "收到退出信号，正在关闭服务");
    await app.close();
    process.exit(0);
  };

  process.once("SIGINT", () => {
    void shutdown("SIGINT");
  });

  process.once("SIGTERM", () => {
    void shutdown("SIGTERM");
  });

  await app.listen({
    host: appConfig.host,
    port: appConfig.port
  });

  app.log.info(
    {
      host: appConfig.host,
      port: appConfig.port,
      modelCount: appConfig.models.length
    },
    "Gemini Vertex 代理已启动"
  );
}

main().catch((error) => {
  console.error("启动失败:", error);
  process.exit(1);
});
