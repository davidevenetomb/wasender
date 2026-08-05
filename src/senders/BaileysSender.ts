import path from "node:path";
import { sessionManager } from "../session/SessionManager.js";
import type { ConnectionStatus } from "../session/types.js";
import type { MessageSender, SendResult } from "./MessageSender.js";

const IMAGE_EXTENSIONS = new Set([".jpg", ".jpeg", ".png", ".gif", ".webp"]);
const VIDEO_EXTENSIONS = new Set([".mp4", ".mov", ".avi", ".mkv"]);

const MIME_TYPES: Record<string, string> = {
  ".pdf": "application/pdf",
  ".doc": "application/msword",
  ".docx": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
  ".xls": "application/vnd.ms-excel",
  ".xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
};

function toJid(e164Number: string): string {
  return `${e164Number.replace(/^\+/, "")}@s.whatsapp.net`;
}

function extensionOf(mediaUrl: string): string {
  try {
    return path.extname(new URL(mediaUrl).pathname).toLowerCase();
  } catch {
    return path.extname(mediaUrl).toLowerCase();
  }
}

export class BaileysSender implements MessageSender {
  constructor(private readonly accountId: string) {}

  async sendText(to: string, text: string): Promise<SendResult> {
    const socket = sessionManager.getSocket(this.accountId);
    if (!socket) {
      return { success: false, error: "No active WhatsApp connection for this account" };
    }
    try {
      await socket.sendMessage(toJid(to), { text });
      return { success: true };
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  async sendMedia(to: string, mediaUrl: string, caption?: string): Promise<SendResult> {
    const socket = sessionManager.getSocket(this.accountId);
    if (!socket) {
      return { success: false, error: "No active WhatsApp connection for this account" };
    }
    try {
      const ext = extensionOf(mediaUrl);
      const jid = toJid(to);

      if (IMAGE_EXTENSIONS.has(ext)) {
        await socket.sendMessage(jid, { image: { url: mediaUrl }, caption });
      } else if (VIDEO_EXTENSIONS.has(ext)) {
        await socket.sendMessage(jid, { video: { url: mediaUrl }, caption });
      } else {
        await socket.sendMessage(jid, {
          document: { url: mediaUrl },
          caption,
          fileName: path.basename(ext ? mediaUrl : `${mediaUrl}${ext}`),
          mimetype: MIME_TYPES[ext] ?? "application/octet-stream",
        });
      }
      return { success: true };
    } catch (err) {
      return { success: false, error: err instanceof Error ? err.message : String(err) };
    }
  }

  getConnectionStatus(): ConnectionStatus {
    return sessionManager.getStatus(this.accountId);
  }
}
