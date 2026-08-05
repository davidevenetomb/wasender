import type { ConnectionStatus } from "../session/types.js";

export interface SendResult {
  success: boolean;
  error?: string;
}

export interface MessageSender {
  sendText(to: string, text: string): Promise<SendResult>;
  sendMedia(to: string, mediaUrl: string, caption?: string): Promise<SendResult>;
  getConnectionStatus(): ConnectionStatus;
}
