const qrByAccount = new Map<string, string>();

export const qrStore = {
  set(accountId: string, dataUrl: string): void {
    qrByAccount.set(accountId, dataUrl);
  },
  get(accountId: string): string | undefined {
    return qrByAccount.get(accountId);
  },
  clear(accountId: string): void {
    qrByAccount.delete(accountId);
  },
};
