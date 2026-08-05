// SQLite's datetime('now') returns UTC as "YYYY-MM-DD HH:MM:SS" (space separator, no
// milliseconds, no "Z"). scheduled_at is compared against it lexically in SQL, so every
// value written to that column must use this exact format or comparisons silently break.
export function toSqliteDateTime(date: Date): string {
  return date.toISOString().slice(0, 19).replace("T", " ");
}

export function sqliteDateTimeFromNow(secondsFromNow: number): string {
  return toSqliteDateTime(new Date(Date.now() + secondsFromNow * 1000));
}
