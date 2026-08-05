import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  PORT: z.coerce.number().int().positive().default(3000),
  DB_PATH: z.string().default("./data/waSender.db"),
  SESSIONS_BASE_PATH: z.string().default("./sessions"),
  DEFAULT_MIN_DELAY_SECONDS: z.coerce.number().int().nonnegative().default(15),
  DEFAULT_MAX_DELAY_SECONDS: z.coerce.number().int().positive().default(90),
  DEFAULT_MAX_MESSAGES_PER_DAY: z.coerce.number().int().positive().default(200),
  ADMIN_API_KEY: z.string().min(1, "ADMIN_API_KEY must be set"),
  WEBHOOK_SHARED_SECRET: z.string().optional().default(""),
  LOG_LEVEL: z.string().default("info"),
  NODE_ENV: z.enum(["development", "production", "test"]).default("production"),
});

const parsed = envSchema.safeParse(process.env);

if (!parsed.success) {
  // eslint-disable-next-line no-console
  console.error("Invalid environment configuration:", parsed.error.flatten().fieldErrors);
  process.exit(1);
}

if (parsed.data.DEFAULT_MIN_DELAY_SECONDS > parsed.data.DEFAULT_MAX_DELAY_SECONDS) {
  // eslint-disable-next-line no-console
  console.error("DEFAULT_MIN_DELAY_SECONDS must be <= DEFAULT_MAX_DELAY_SECONDS");
  process.exit(1);
}

export type Config = typeof parsed.data;

export const config: Config = parsed.data;
