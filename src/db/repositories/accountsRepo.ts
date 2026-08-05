import { db } from "../client.js";

export type AccountStatus =
  | "awaiting_qr"
  | "connecting"
  | "connected"
  | "disconnected"
  | "reconnecting"
  | "logged_out";

export interface Account {
  id: string;
  display_name: string | null;
  status: AccountStatus;
  phone_number: string | null;
  session_path: string;
  default_country: string | null;
  min_delay_seconds: number | null;
  max_delay_seconds: number | null;
  max_messages_per_day: number | null;
  last_error: string | null;
  last_connected_at: string | null;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

const insertStmt = db.prepare(`
  INSERT INTO accounts (id, display_name, session_path, default_country)
  VALUES (@id, @displayName, @sessionPath, @defaultCountry)
`);

const findByIdStmt = db.prepare(`SELECT * FROM accounts WHERE id = ?`);

const findActiveByIdStmt = db.prepare(
  `SELECT * FROM accounts WHERE id = ? AND deleted_at IS NULL`,
);

const listActiveStmt = db.prepare(
  `SELECT * FROM accounts WHERE deleted_at IS NULL ORDER BY created_at ASC`,
);

const updateStatusStmt = db.prepare(`
  UPDATE accounts
  SET status = @status, updated_at = datetime('now')
  WHERE id = @id
`);

const updateConnectedStmt = db.prepare(`
  UPDATE accounts
  SET status = 'connected', phone_number = @phoneNumber, last_connected_at = datetime('now'),
      last_error = NULL, updated_at = datetime('now')
  WHERE id = @id
`);

const updateErrorStmt = db.prepare(`
  UPDATE accounts
  SET last_error = @lastError, updated_at = datetime('now')
  WHERE id = @id
`);

const softDeleteStmt = db.prepare(`
  UPDATE accounts SET deleted_at = datetime('now'), updated_at = datetime('now') WHERE id = ?
`);

export const accountsRepo = {
  create(input: {
    id: string;
    displayName?: string;
    sessionPath: string;
    defaultCountry?: string;
  }): Account {
    insertStmt.run({
      id: input.id,
      displayName: input.displayName ?? null,
      sessionPath: input.sessionPath,
      defaultCountry: input.defaultCountry ?? null,
    });
    return this.findById(input.id) as Account;
  },

  findById(id: string): Account | undefined {
    return findByIdStmt.get(id) as Account | undefined;
  },

  findActiveById(id: string): Account | undefined {
    return findActiveByIdStmt.get(id) as Account | undefined;
  },

  listActive(): Account[] {
    return listActiveStmt.all() as Account[];
  },

  updateStatus(id: string, status: AccountStatus): void {
    updateStatusStmt.run({ id, status });
  },

  markConnected(id: string, phoneNumber: string | null): void {
    updateConnectedStmt.run({ id, phoneNumber });
  },

  recordError(id: string, lastError: string): void {
    updateErrorStmt.run({ id, lastError });
  },

  softDelete(id: string): void {
    softDeleteStmt.run(id);
  },
};
