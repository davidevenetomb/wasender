PRAGMA foreign_keys = ON;

CREATE TABLE accounts (
  id                     TEXT PRIMARY KEY,
  display_name           TEXT,
  status                 TEXT NOT NULL DEFAULT 'awaiting_qr'
                         CHECK (status IN ('awaiting_qr','connecting','connected','disconnected','reconnecting','logged_out')),
  phone_number           TEXT,
  session_path           TEXT NOT NULL,
  default_country        TEXT,
  min_delay_seconds      INTEGER,
  max_delay_seconds      INTEGER,
  max_messages_per_day   INTEGER,
  last_error             TEXT,
  last_connected_at      TEXT,
  deleted_at             TEXT,
  created_at             TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at             TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE message_queue (
  id                    INTEGER PRIMARY KEY AUTOINCREMENT,
  account_id            TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  to_number             TEXT NOT NULL,
  message_body          TEXT NOT NULL,
  media_url             TEXT,
  media_caption         TEXT,
  external_id           TEXT,
  status                TEXT NOT NULL DEFAULT 'pending'
                        CHECK (status IN ('pending','processing','sent','failed','cancelled')),
  attempts              INTEGER NOT NULL DEFAULT 0,
  max_attempts          INTEGER NOT NULL DEFAULT 3,
  scheduled_at          TEXT NOT NULL,
  sent_at               TEXT,
  last_error            TEXT,
  created_at            TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at            TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_queue_account_status_scheduled ON message_queue(account_id, status, scheduled_at);
CREATE UNIQUE INDEX idx_queue_dedup_external ON message_queue(account_id, external_id) WHERE external_id IS NOT NULL;

CREATE TABLE send_attempts (
  id               INTEGER PRIMARY KEY AUTOINCREMENT,
  message_id       INTEGER NOT NULL REFERENCES message_queue(id) ON DELETE CASCADE,
  account_id       TEXT NOT NULL,
  to_number        TEXT NOT NULL,
  attempt_number   INTEGER NOT NULL,
  attempted_at     TEXT NOT NULL DEFAULT (datetime('now')),
  outcome          TEXT NOT NULL CHECK (outcome IN ('success','fail','retry_scheduled')),
  error_detail     TEXT,
  created_at       TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX idx_send_attempts_account_time ON send_attempts(account_id, attempted_at);
CREATE INDEX idx_send_attempts_message ON send_attempts(message_id);
