import path from "node:path";
import express, { type Express } from "express";
import { apiKeyAuth } from "./middleware/apiKeyAuth.js";
import { errorHandler } from "./middleware/errorHandler.js";
import { accountsRouter } from "./routes/accounts.routes.js";
import { healthRouter } from "./routes/health.routes.js";
import { webhookRouter } from "./routes/webhook.routes.js";

// Static admin panel shell only — every actual account/QR call it makes still goes through
// the authenticated /accounts* API below, so serving the shell itself needs no auth.
const ADMIN_PANEL_DIR = path.join(process.cwd(), "public", "admin");

export function createApp(): Express {
  const app = express();

  app.use(express.json());

  app.use("/health", healthRouter);
  app.use("/webhook", webhookRouter);
  app.use("/accounts", apiKeyAuth, accountsRouter);
  app.use("/admin", express.static(ADMIN_PANEL_DIR));

  app.use(errorHandler);

  return app;
}
