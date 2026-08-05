import { config } from "../config/env.js";
import type { Account } from "../db/repositories/accountsRepo.js";
import { messageQueueRepo } from "../db/repositories/messageQueueRepo.js";

export function isOverDailyLimit(account: Account): boolean {
  const limit = account.max_messages_per_day ?? config.DEFAULT_MAX_MESSAGES_PER_DAY;
  return messageQueueRepo.countSentToday(account.id) >= limit;
}

export function secondsUntilNextCalendarDay(): number {
  const now = new Date();
  const nextMidnightUtc = Date.UTC(
    now.getUTCFullYear(),
    now.getUTCMonth(),
    now.getUTCDate() + 1,
    0,
    0,
    0,
  );
  return Math.ceil((nextMidnightUtc - now.getTime()) / 1000);
}
