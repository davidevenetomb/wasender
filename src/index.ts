import { config } from "./config/env.js";
import { runMigrations } from "./db/migrate.js";
import { logger } from "./utils/logger.js";

process.on("unhandledRejection", (reason) => {
  logger.error({ reason }, "Unhandled promise rejection");
});

process.on("uncaughtException", (err) => {
  logger.fatal({ err }, "Uncaught exception, exiting so pm2 can restart cleanly");
  process.exit(1);
});

// Migrations must run before any module that prepares SQL statements against these tables
// is imported — repository modules call db.prepare() at module top-level, which (in ESM)
// executes during static import evaluation, ahead of any code in this file's own body.
// Loading the DB-dependent modules dynamically, after runMigrations(), avoids that ordering trap.
runMigrations();

async function main(): Promise<void> {
  const { queueManager } = await import("./queue/QueueManager.js");
  const { sessionManager } = await import("./session/SessionManager.js");
  const { createApp } = await import("./app.js");

  await sessionManager.restoreAll();
  queueManager.bootstrap();

  const app = createApp();
  app.listen(config.PORT, () => {
    logger.info({ port: config.PORT }, "waSender listening");
  });
}

main().catch((err) => {
  logger.fatal({ err }, "Fatal startup error");
  process.exit(1);
});
