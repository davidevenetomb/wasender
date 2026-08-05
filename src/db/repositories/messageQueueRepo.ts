import { db } from "../client.js";

export type MessageStatus = "pending" | "processing" | "sent" | "failed" | "cancelled";

export interface QueuedMessage {
  id: number;
  account_id: string;
  to_number: string;
  message_body: string;
  media_url: string | null;
  media_caption: string | null;
  external_id: string | null;
  status: MessageStatus;
  attempts: number;
  max_attempts: number;
  scheduled_at: string;
  sent_at: string | null;
  last_error: string | null;
  created_at: string;
  updated_at: string;
}

const insertStmt = db.prepare(`
  INSERT INTO message_queue
    (account_id, to_number, message_body, media_url, media_caption, external_id, scheduled_at)
  VALUES
    (@accountId, @toNumber, @messageBody, @mediaUrl, @mediaCaption, @externalId, @scheduledAt)
`);

const findByExternalIdStmt = db.prepare(`
  SELECT * FROM message_queue WHERE account_id = ? AND external_id = ?
`);

const nextScheduledForAccountStmt = db.prepare(`
  SELECT * FROM message_queue
  WHERE account_id = ? AND status = 'pending'
  ORDER BY scheduled_at ASC
  LIMIT 1
`);

const dueMessagesStmt = db.prepare(`
  SELECT * FROM message_queue
  WHERE account_id = ? AND status = 'pending' AND scheduled_at <= datetime('now')
  ORDER BY scheduled_at ASC
  LIMIT 1
`);

const distinctAccountIdsStmt = db.prepare(`
  SELECT DISTINCT account_id FROM message_queue WHERE status IN ('pending', 'processing')
`);

const markProcessingStmt = db.prepare(`
  UPDATE message_queue SET status = 'processing', updated_at = datetime('now') WHERE id = ?
`);

const markSentStmt = db.prepare(`
  UPDATE message_queue
  SET status = 'sent', sent_at = datetime('now'), updated_at = datetime('now')
  WHERE id = ?
`);

const deferStmt = db.prepare(`
  UPDATE message_queue
  SET status = 'pending', scheduled_at = @scheduledAt, updated_at = datetime('now')
  WHERE id = @id
`);

const rescheduleStmt = db.prepare(`
  UPDATE message_queue
  SET status = 'pending', attempts = attempts + 1, scheduled_at = @scheduledAt,
      last_error = @lastError, updated_at = datetime('now')
  WHERE id = @id
`);

const markFailedStmt = db.prepare(`
  UPDATE message_queue
  SET status = 'failed', attempts = attempts + 1, last_error = @lastError, updated_at = datetime('now')
  WHERE id = @id
`);

const resetStuckProcessingStmt = db.prepare(`
  UPDATE message_queue SET status = 'pending', updated_at = datetime('now') WHERE status = 'processing'
`);

const countSentTodayStmt = db.prepare(`
  SELECT COUNT(*) as count FROM message_queue
  WHERE account_id = ? AND status = 'sent' AND date(sent_at) = date('now')
`);

export const messageQueueRepo = {
  enqueue(input: {
    accountId: string;
    toNumber: string;
    messageBody: string;
    mediaUrl?: string;
    mediaCaption?: string;
    externalId?: string;
    scheduledAt: string;
  }): QueuedMessage {
    insertStmt.run({
      accountId: input.accountId,
      toNumber: input.toNumber,
      messageBody: input.messageBody,
      mediaUrl: input.mediaUrl ?? null,
      mediaCaption: input.mediaCaption ?? null,
      externalId: input.externalId ?? null,
      scheduledAt: input.scheduledAt,
    });
    const row = db
      .prepare(`SELECT * FROM message_queue WHERE id = last_insert_rowid()`)
      .get() as QueuedMessage;
    return row;
  },

  findByExternalId(accountId: string, externalId: string): QueuedMessage | undefined {
    return findByExternalIdStmt.get(accountId, externalId) as QueuedMessage | undefined;
  },

  nextScheduledForAccount(accountId: string): QueuedMessage | undefined {
    return nextScheduledForAccountStmt.get(accountId) as QueuedMessage | undefined;
  },

  nextDueForAccount(accountId: string): QueuedMessage | undefined {
    return dueMessagesStmt.get(accountId) as QueuedMessage | undefined;
  },

  accountsWithPendingWork(): string[] {
    return (distinctAccountIdsStmt.all() as { account_id: string }[]).map((r) => r.account_id);
  },

  markProcessing(id: number): void {
    markProcessingStmt.run(id);
  },

  markSent(id: number): void {
    markSentStmt.run(id);
  },

  reschedule(id: number, scheduledAt: string, lastError: string): void {
    rescheduleStmt.run({ id, scheduledAt, lastError });
  },

  defer(id: number, scheduledAt: string): void {
    deferStmt.run({ id, scheduledAt });
  },

  markFailed(id: number, lastError: string): void {
    markFailedStmt.run({ id, lastError });
  },

  resetStuckProcessing(): void {
    resetStuckProcessingStmt.run();
  },

  countSentToday(accountId: string): number {
    const row = countSentTodayStmt.get(accountId) as { count: number };
    return row.count;
  },
};
