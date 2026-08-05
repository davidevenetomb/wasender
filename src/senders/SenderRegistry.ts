import { BaileysSender } from "./BaileysSender.js";
import type { MessageSender } from "./MessageSender.js";

const senders = new Map<string, MessageSender>();

export const senderRegistry = {
  get(accountId: string): MessageSender {
    let sender = senders.get(accountId);
    if (!sender) {
      sender = new BaileysSender(accountId);
      senders.set(accountId, sender);
    }
    return sender;
  },

  remove(accountId: string): void {
    senders.delete(accountId);
  },
};
