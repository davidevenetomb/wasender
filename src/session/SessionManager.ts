import fs from "node:fs";
import type { Boom } from "@hapi/boom";
import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  type WASocket,
} from "@whiskeysockets/baileys";
import { accountsRepo } from "../db/repositories/accountsRepo.js";
import { logger } from "../utils/logger.js";
import { loadAuthState, sessionPathFor } from "./authState.js";
import { qrStore } from "./qrStore.js";
import { reconnectScheduler } from "./reconnect.js";
import type { ConnectionStatus } from "./types.js";

const sockets = new Map<string, WASocket>();

// Baileys bundles a default WhatsApp Web protocol version that goes stale between library
// releases; connecting with a stale version makes WhatsApp reject the handshake outright
// (Connection Failure, no QR ever emitted). Fetching the current one is the documented fix.
let cachedVersion: [number, number, number] | undefined;

async function getVersion(): Promise<[number, number, number] | undefined> {
  if (cachedVersion) return cachedVersion;
  try {
    const { version } = await fetchLatestBaileysVersion();
    cachedVersion = version as [number, number, number];
    logger.info({ version: cachedVersion }, "Using latest WhatsApp Web protocol version");
  } catch (err) {
    logger.warn({ err }, "Could not fetch latest WhatsApp Web version, using library default");
  }
  return cachedVersion;
}

async function connect(accountId: string): Promise<void> {
  const { state, saveCreds } = await loadAuthState(accountId);
  const version = await getVersion();

  const socket = makeWASocket({
    auth: state,
    version,
    printQRInTerminal: false,
    logger: logger.child({ module: "baileys", accountId }) as unknown as never,
  });

  sockets.set(accountId, socket);
  accountsRepo.updateStatus(accountId, "connecting");

  socket.ev.on("creds.update", saveCreds);

  socket.ev.on("connection.update", (update) => {
    void handleConnectionUpdate(accountId, update);
  });
}

async function handleConnectionUpdate(
  accountId: string,
  update: Partial<{
    qr: string;
    connection: "close" | "connecting" | "open";
    lastDisconnect: { error: Error | undefined };
  }>,
): Promise<void> {
  const { qr, connection, lastDisconnect } = update;

  if (qr) {
    qrStore.set(accountId, qr);
    accountsRepo.updateStatus(accountId, "awaiting_qr");
    return;
  }

  if (connection === "open") {
    qrStore.clear(accountId);
    reconnectScheduler.reset(accountId);
    const socket = sockets.get(accountId);
    const phoneNumber = socket?.user?.id ? socket.user.id.split(":")[0] : null;
    accountsRepo.markConnected(accountId, phoneNumber ?? null);
    logger.info({ accountId, phoneNumber }, "WhatsApp account connected");
    return;
  }

  if (connection === "close") {
    sockets.delete(accountId);
    const statusCode = (lastDisconnect?.error as Boom | undefined)?.output?.statusCode;
    const loggedOut = statusCode === DisconnectReason.loggedOut;

    if (loggedOut) {
      logger.warn({ accountId }, "Account logged out, clearing session; new QR required");
      accountsRepo.updateStatus(accountId, "logged_out");
      qrStore.clear(accountId);
      reconnectScheduler.reset(accountId);
      fs.rmSync(sessionPathFor(accountId), { recursive: true, force: true });
      return;
    }

    accountsRepo.updateStatus(accountId, "reconnecting");
    logger.warn({ accountId, statusCode }, "Connection closed, scheduling reconnect");
    reconnectScheduler.schedule(accountId, () => {
      connect(accountId).catch((err) => {
        logger.error({ accountId, err }, "Reconnect attempt failed");
        accountsRepo.recordError(accountId, String(err));
      });
    });
  }
}

export const sessionManager = {
  async createAccount(input: {
    accountId: string;
    displayName?: string;
    defaultCountry?: string;
  }): Promise<void> {
    accountsRepo.create({
      id: input.accountId,
      displayName: input.displayName,
      sessionPath: sessionPathFor(input.accountId),
      defaultCountry: input.defaultCountry,
    });
    await connect(input.accountId);
  },

  async reconnectExisting(accountId: string): Promise<void> {
    await connect(accountId);
  },

  async removeAccount(accountId: string): Promise<void> {
    reconnectScheduler.reset(accountId);
    const socket = sockets.get(accountId);
    if (socket) {
      try {
        await socket.logout();
      } catch (err) {
        logger.warn({ accountId, err }, "Error during logout while removing account");
      }
      sockets.delete(accountId);
    }
    qrStore.clear(accountId);
    accountsRepo.softDelete(accountId);
    fs.rmSync(sessionPathFor(accountId), { recursive: true, force: true });
  },

  getSocket(accountId: string): WASocket | undefined {
    return sockets.get(accountId);
  },

  getStatus(accountId: string): ConnectionStatus {
    const account = accountsRepo.findActiveById(accountId);
    return (account?.status as ConnectionStatus) ?? "disconnected";
  },

  async restoreAll(): Promise<void> {
    const accounts = accountsRepo.listActive();
    for (const account of accounts) {
      try {
        await connect(account.id);
      } catch (err) {
        logger.error({ accountId: account.id, err }, "Failed to restore session on boot");
        accountsRepo.recordError(account.id, String(err));
      }
    }
  },
};
