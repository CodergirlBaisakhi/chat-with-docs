import { z } from "zod";

// Fail fast at boot if config is missing, instead of failing mid-request.
const schema = z.object({
  DATABASE_URL: z.string().url(),
  PORT: z.coerce.number().default(4000),
  WEB_ORIGIN: z.string().url().default("http://localhost:3000"),
  SESSION_SECRET: z.string().min(32, "SESSION_SECRET must be at least 32 chars"),
  GEMINI_API_KEY: z.string().min(1, "GEMINI_API_KEY is required (free at aistudio.google.com)"),
  GEMINI_CHAT_MODEL: z.string().default("gemini-flash-latest"),
  GEMINI_EMBED_MODEL: z.string().default("gemini-embedding-001"),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment:", parsed.error.flatten().fieldErrors);
  process.exit(1);
}
export const env = parsed.data;
