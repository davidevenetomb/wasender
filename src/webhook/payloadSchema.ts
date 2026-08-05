import { z } from "zod";

export const inboundPayloadSchema = z.object({
  phone: z.string().min(1, "phone is required"),
  message: z.string().min(1, "message is required"),
  mediaUrl: z.string().url().optional(),
  mediaCaption: z.string().optional(),
  externalId: z.string().optional(),
});

export type InboundPayload = z.infer<typeof inboundPayloadSchema>;
