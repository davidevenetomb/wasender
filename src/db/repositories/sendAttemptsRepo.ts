import { db } from "../client.js";

export type SendOutcome = "success" | "fail" | "retry_scheduled";

const insertStmt = db.prepare(`
  INSERT INTO send_attempts
    (message_id, account_id, to_number, attempt_number, outcome, error_detail)
  VALUES
    (@messageId, @accountId, @toNumber, @attemptNumber, @outcome, @errorDetail)
`);

export const sendAttemptsRepo = {
  record(input: {
    messageId: number;
    accountId: string;
    toNumber: string;
    attemptNumber: number;
    outcome: SendOutcome;
    errorDetail?: string;
  }): void {
    insertStmt.run({
      messageId: input.messageId,
      accountId: input.accountId,
      toNumber: input.toNumber,
      attemptNumber: input.attemptNumber,
      outcome: input.outcome,
      errorDetail: input.errorDetail ?? null,
    });
  },
};
