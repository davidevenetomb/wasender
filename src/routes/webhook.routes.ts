import { Router } from "express";
import { handleInboundWebhook } from "../webhook/inboundWebhook.js";

export const webhookRouter = Router();

webhookRouter.post("/tally/:accountId", handleInboundWebhook);
