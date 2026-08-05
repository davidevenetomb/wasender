import path from "node:path";
import { useMultiFileAuthState } from "@whiskeysockets/baileys";
import { config } from "../config/env.js";

export function sessionPathFor(accountId: string): string {
  return path.join(config.SESSIONS_BASE_PATH, accountId);
}

export async function loadAuthState(accountId: string) {
  return useMultiFileAuthState(sessionPathFor(accountId));
}
