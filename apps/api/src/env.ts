import { z } from "zod";

// Fail fast at boot if config is missing, instead of failing mid-request.
const schema = z.object({
  DATABASE_URL: z.string().url(),
  PORT: z.coerce.number().default(4000),
  WEB_ORIGIN: z.string().url().default("http://localhost:3000"),
  SESSION_SECRET: z.string().min(32, "SESSION_SECRET must be at least 32 chars"),
  GEMINI_API_KEY: z.string().min(1, "GEMINI_API_KEY is required (free at aistudio.google.com)"),
  GEMINI_CHAT_MODEL: z.string().default("gemini-3.5-flash-lite"),
  // Used automatically when the main chat model is overloaded or rate-limited. Empty string disables it.
  GEMINI_FALLBACK_MODEL: z.string().default("gemini-flash-latest"),
  GEMINI_EMBED_MODEL: z.string().default("gemini-embedding-001"),
  // Reverse proxies in front of the API (0 = none). Used to find the real client IP for rate limits.
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).max(5).default(0),
  // Files processed at once. Use 1 on small (512 MB) hosts.
  INGEST_CONCURRENCY: z.coerce.number().int().min(1).max(8).default(2),
  // Largest upload in MB. Lower it on small hosts: big PDFs need several times their size in memory.
  MAX_UPLOAD_MB: z.coerce.number().int().min(1).max(25).default(25),
  // Send the session cookie over HTTPS only. Defaults to on in production; turn off for plain http://localhost.
  COOKIE_SECURE: z.enum(["true", "false"]).optional(),
  NODE_ENV: z.enum(["development", "production", "test"]).default("development"),
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  console.error("Invalid environment:", parsed.error.flatten().fieldErrors);
  process.exit(1);
}
export const env = parsed.data;
