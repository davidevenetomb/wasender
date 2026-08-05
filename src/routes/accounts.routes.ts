import { Router } from "express";
import QRCode from "qrcode";
import { z } from "zod";
import { accountsRepo } from "../db/repositories/accountsRepo.js";
import { qrStore } from "../session/qrStore.js";
import { sessionManager } from "../session/SessionManager.js";
import { senderRegistry } from "../senders/SenderRegistry.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { normalizePhone } from "../webhook/normalizePhone.js";

export const accountsRouter = Router();

const createAccountSchema = z.object({
  accountId: z
    .string()
    .min(1)
    .max(64)
    .regex(/^[a-z0-9][a-z0-9-]*$/, "accountId must be lowercase letters, numbers, and hyphens"),
  displayName: z.string().optional(),
  defaultCountry: z
    .string()
    .length(2)
    .regex(/^[A-Z]{2}$/, "defaultCountry must be an ISO 3166 alpha-2 code, e.g. IT")
    .optional(),
});

const testMessageSchema = z.object({
  to: z.string().min(1, "to is required"),
  message: z.string().min(1, "message is required"),
});

accountsRouter.get(
  "/",
  asyncHandler(async (_req, res) => {
    const accounts = accountsRepo.listActive().map((account) => ({
      id: account.id,
      displayName: account.display_name,
      status: account.status,
      phoneNumber: account.phone_number,
      lastConnectedAt: account.last_connected_at,
      lastError: account.last_error,
      createdAt: account.created_at,
    }));
    res.json({ accounts });
  }),
);

accountsRouter.post(
  "/",
  asyncHandler(async (req, res) => {
    const parsed = createAccountSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "invalid payload", details: parsed.error.flatten() });
      return;
    }

    const existing = accountsRepo.findById(parsed.data.accountId);
    if (existing && !existing.deleted_at) {
      res.status(409).json({ error: "accountId already exists" });
      return;
    }

    await sessionManager.createAccount(parsed.data);
    res.status(201).json({ status: "created", accountId: parsed.data.accountId });
  }),
);

accountsRouter.delete(
  "/:accountId",
  asyncHandler(async (req, res) => {
    const { accountId } = req.params as { accountId: string };
    const account = accountsRepo.findActiveById(accountId);
    if (!account) {
      res.status(404).json({ error: "unknown accountId" });
      return;
    }
    await sessionManager.removeAccount(accountId);
    senderRegistry.remove(accountId);
    res.json({ status: "removed", accountId });
  }),
);

accountsRouter.get(
  "/:accountId/qr",
  asyncHandler(async (req, res) => {
    const { accountId } = req.params as { accountId: string };
    const account = accountsRepo.findActiveById(accountId);
    if (!account) {
      res.status(404).json({ error: "unknown accountId" });
      return;
    }

    const rawQr = qrStore.get(accountId);
    if (!rawQr) {
      res.status(409).json({ error: "no QR pending for this account (already connected or not yet generated)" });
      return;
    }

    if (req.query.format === "ascii") {
      const ascii = await QRCode.toString(rawQr, { type: "terminal", small: true });
      res.type("text/plain").send(ascii);
      return;
    }

    const png = await QRCode.toBuffer(rawQr, { type: "png" });
    res.type("image/png").send(png);
  }),
);

accountsRouter.get(
  "/:accountId/status",
  asyncHandler(async (req, res) => {
    const { accountId } = req.params as { accountId: string };
    const account = accountsRepo.findActiveById(accountId);
    if (!account) {
      res.status(404).json({ error: "unknown accountId" });
      return;
    }
    res.json({
      id: account.id,
      status: account.status,
      phoneNumber: account.phone_number,
      lastConnectedAt: account.last_connected_at,
      lastError: account.last_error,
    });
  }),
);

accountsRouter.post(
  "/:accountId/test-message",
  asyncHandler(async (req, res) => {
    const { accountId } = req.params as { accountId: string };
    const account = accountsRepo.findActiveById(accountId);
    if (!account) {
      res.status(404).json({ error: "unknown accountId" });
      return;
    }

    const parsed = testMessageSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "invalid payload", details: parsed.error.flatten() });
      return;
    }

    const toNumber = normalizePhone(parsed.data.to, account.default_country);
    if (!toNumber) {
      res.status(400).json({ error: "invalid phone number" });
      return;
    }

    const result = await senderRegistry.get(accountId).sendText(toNumber, parsed.data.message);
    if (!result.success) {
      res.status(502).json({ error: result.error ?? "send failed" });
      return;
    }

    res.json({ status: "sent", to: toNumber });
  }),
);
