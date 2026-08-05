import type { Request, Response } from "express";
import { config } from "../config/env.js";
import { accountsRepo } from "../db/repositories/accountsRepo.js";
import { messageQueueRepo } from "../db/repositories/messageQueueRepo.js";
import { queueManager } from "../queue/QueueManager.js";
import { logger } from "../utils/logger.js";
import { sqliteDateTimeFromNow } from "../utils/time.js";
import { normalizePhone } from "./normalizePhone.js";
import { inboundPayloadSchema } from "./payloadSchema.js";

function randomDelaySeconds(account: ReturnType<typeof accountsRepo.findActiveById>): number {
  const min = account?.min_delay_seconds ?? config.DEFAULT_MIN_DELAY_SECONDS;
  const max = account?.max_delay_seconds ?? config.DEFAULT_MAX_DELAY_SECONDS;
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

export function handleInboundWebhook(req: Request, res: Response): void {
  const { accountId } = req.params as { accountId: string };

  if (config.WEBHOOK_SHARED_SECRET) {
    const provided = req.header("X-Webhook-Secret");
    if (provided !== config.WEBHOOK_SHARED_SECRET) {
      logger.warn({ accountId }, "Rejected webhook call: invalid or missing shared secret");
      res.status(401).json({ error: "unauthorized" });
      return;
    }
  }

  const account = accountsRepo.findActiveById(accountId);
  if (!account) {
    logger.warn({ accountId }, "Webhook call for unknown account");
    res.status(404).json({ error: "unknown accountId" });
    return;
  }

  const parsed = inboundPayloadSchema.safeParse(req.body);
  if (!parsed.success) {
    logger.warn({ accountId, issues: parsed.error.flatten() }, "Malformed webhook payload");
    res.status(400).json({ error: "invalid payload", details: parsed.error.flatten() });
    return;
  }

  const { phone, message, mediaUrl, mediaCaption, externalId } = parsed.data;

  const toNumber = normalizePhone(phone, account.default_country);
  if (!toNumber) {
    logger.warn({ accountId, phone }, "Rejected webhook call: invalid phone number");
    res.status(400).json({ error: "invalid phone number" });
    return;
  }

  if (externalId) {
    const existing = messageQueueRepo.findByExternalId(accountId, externalId);
    if (existing) {
      logger.info({ accountId, externalId }, "Duplicate webhook call ignored (externalId already queued)");
      res.status(200).json({ status: "duplicate_ignored", messageId: existing.id });
      return;
    }
  }

  const delaySeconds = randomDelaySeconds(account);
  const scheduledAt = sqliteDateTimeFromNow(delaySeconds);

  const queued = messageQueueRepo.enqueue({
    accountId,
    toNumber,
    messageBody: message,
    mediaUrl,
    mediaCaption,
    externalId,
    scheduledAt,
  });

  queueManager.notifyNewMessage(accountId);

  logger.info({ accountId, messageId: queued.id, delaySeconds }, "Message enqueued");
  res.status(200).json({ status: "queued", messageId: queued.id, scheduledAt });
}
