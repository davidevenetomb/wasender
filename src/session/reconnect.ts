const BASE_DELAY_MS = 2_000;
const MAX_DELAY_MS = 5 * 60_000;

const timers = new Map<string, NodeJS.Timeout>();
const attempts = new Map<string, number>();

export const reconnectScheduler = {
  schedule(accountId: string, fn: () => void): void {
    this.cancel(accountId);
    const attempt = (attempts.get(accountId) ?? 0) + 1;
    attempts.set(accountId, attempt);
    const delay = Math.min(BASE_DELAY_MS * 2 ** (attempt - 1), MAX_DELAY_MS);
    const timer = setTimeout(fn, delay);
    timers.set(accountId, timer);
  },

  cancel(accountId: string): void {
    const existing = timers.get(accountId);
    if (existing) {
      clearTimeout(existing);
      timers.delete(accountId);
    }
  },

  reset(accountId: string): void {
    this.cancel(accountId);
    attempts.delete(accountId);
  },

  attemptCount(accountId: string): number {
    return attempts.get(accountId) ?? 0;
  },
};
