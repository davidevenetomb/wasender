import { messageQueueRepo } from "../db/repositories/messageQueueRepo.js";
import { logger } from "../utils/logger.js";
import { processMessage } from "./QueueWorker.js";

const timers = new Map<string, NodeJS.Timeout>();

function msUntil(scheduledAtUtc: string): number {
  // scheduled_at is stored as "YYYY-MM-DD HH:MM:SS" UTC (see utils/time.ts); re-attach the
  // "Z" so Date treats it as UTC instead of local time.
  const scheduledMs = new Date(`${scheduledAtUtc.replace(" ", "T")}Z`).getTime();
  return Math.max(0, scheduledMs - Date.now());
}

function armTimer(accountId: string): void {
  const existing = timers.get(accountId);
  if (existing) {
    clearTimeout(existing);
    timers.delete(accountId);
  }

  const next = messageQueueRepo.nextScheduledForAccount(accountId);
  if (!next) return;

  const delayMs = msUntil(next.scheduled_at);
  const timer = setTimeout(() => {
    void runDueMessage(accountId);
  }, delayMs);
  timers.set(accountId, timer);
}

async function runDueMessage(accountId: string): Promise<void> {
  const due = messageQueueRepo.nextDueForAccount(accountId);
  if (due) {
    try {
      await processMessage(due);
    } catch (err) {
      logger.error({ accountId, messageId: due.id, err }, "Unexpected error processing message");
    }
  }
  armTimer(accountId);
}

export const queueManager = {
  notifyNewMessage(accountId: string): void {
    armTimer(accountId);
  },

  bootstrap(): void {
    messageQueueRepo.resetStuckProcessing();
    const accountIds = messageQueueRepo.accountsWithPendingWork();
    for (const accountId of accountIds) {
      armTimer(accountId);
    }
    logger.info({ accountCount: accountIds.length }, "Queue manager bootstrapped");
  },
};
