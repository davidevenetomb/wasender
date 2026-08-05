import { accountsRepo } from "../db/repositories/accountsRepo.js";
import { messageQueueRepo, type QueuedMessage } from "../db/repositories/messageQueueRepo.js";
import { sendAttemptsRepo } from "../db/repositories/sendAttemptsRepo.js";
import { senderRegistry } from "../senders/SenderRegistry.js";
import { logger } from "../utils/logger.js";
import { sqliteDateTimeFromNow } from "../utils/time.js";
import { isOverDailyLimit, secondsUntilNextCalendarDay } from "./rateLimiter.js";

const RETRY_BACKOFF_SECONDS = [30, 120, 300];
const MAX_BACKOFF_SECONDS = 300;

function backoffFor(attemptNumber: number): number {
  return RETRY_BACKOFF_SECONDS[attemptNumber - 1] ?? MAX_BACKOFF_SECONDS;
}

export async function processMessage(message: QueuedMessage): Promise<void> {
  const account = accountsRepo.findActiveById(message.account_id);
  if (!account) {
    logger.warn({ messageId: message.id, accountId: message.account_id }, "Account no longer exists, cancelling message");
    messageQueueRepo.markFailed(message.id, "account no longer exists");
    return;
  }

  if (isOverDailyLimit(account)) {
    const deferSeconds = secondsUntilNextCalendarDay();
    messageQueueRepo.defer(message.id, sqliteDateTimeFromNow(deferSeconds));
    sendAttemptsRepo.record({
      messageId: message.id,
      accountId: message.account_id,
      toNumber: message.to_number,
      attemptNumber: message.attempts,
      outcome: "retry_scheduled",
      errorDetail: "daily message limit reached, deferred to next day",
    });
    logger.info({ messageId: message.id, accountId: account.id }, "Daily limit reached, deferring message");
    return;
  }

  messageQueueRepo.markProcessing(message.id);
  const attemptNumber = message.attempts + 1;
  const sender = senderRegistry.get(message.account_id);

  const result = message.media_url
    ? await sender.sendMedia(message.to_number, message.media_url, message.media_caption ?? undefined)
    : await sender.sendText(message.to_number, message.message_body);

  if (result.success) {
    messageQueueRepo.markSent(message.id);
    sendAttemptsRepo.record({
      messageId: message.id,
      accountId: message.account_id,
      toNumber: message.to_number,
      attemptNumber,
      outcome: "success",
    });
    logger.info({ messageId: message.id, accountId: account.id, toNumber: message.to_number }, "Message sent");
    return;
  }

  const error = result.error ?? "unknown error";

  if (attemptNumber >= message.max_attempts) {
    messageQueueRepo.markFailed(message.id, error);
    sendAttemptsRepo.record({
      messageId: message.id,
      accountId: message.account_id,
      toNumber: message.to_number,
      attemptNumber,
      outcome: "fail",
      errorDetail: error,
    });
    logger.error({ messageId: message.id, accountId: account.id, error }, "Message failed after max attempts");
    return;
  }

  const backoffSeconds = backoffFor(attemptNumber);
  messageQueueRepo.reschedule(message.id, sqliteDateTimeFromNow(backoffSeconds), error);
  sendAttemptsRepo.record({
    messageId: message.id,
    accountId: message.account_id,
    toNumber: message.to_number,
    attemptNumber,
    outcome: "retry_scheduled",
    errorDetail: error,
  });
  logger.warn({ messageId: message.id, accountId: account.id, error, backoffSeconds }, "Send failed, retry scheduled");
}
