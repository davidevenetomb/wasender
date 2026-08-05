export type ConnectionStatus =
  | "awaiting_qr"
  | "connecting"
  | "connected"
  | "disconnected"
  | "reconnecting"
  | "logged_out";

export interface AccountRuntimeState {
  accountId: string;
  status: ConnectionStatus;
  qrDataUrl: string | null;
  reconnectAttempts: number;
}
