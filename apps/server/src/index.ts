import { buildServer } from "./app.js";
import { loadConfig, safeConfigSummary } from "./config.js";

const config = loadConfig();
const app = await buildServer({ config });

try {
  await app.listen({ port: config.port, host: config.host });
  app.log.info({ config: safeConfigSummary(config) }, "1930-Tez server listening");
} catch (error) {
  app.log.error({ err: error instanceof Error ? error.message : "startup failed" }, "server startup failed");
  process.exitCode = 1;
}

const shutdown = async (signal: string): Promise<void> => {
  app.log.info({ signal }, "graceful shutdown started");
  try {
    await app.close();
  } catch (error) {
    app.log.error({ err: error instanceof Error ? error.message : "shutdown failed" }, "graceful shutdown failed");
    process.exitCode = 1;
  }
};

process.once("SIGTERM", () => { void shutdown("SIGTERM"); });
process.once("SIGINT", () => { void shutdown("SIGINT"); });
