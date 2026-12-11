import { existsSync } from "node:fs";
import { resolve } from "node:path";

// Use the project's .env for the database, if there is one.
const envFile = resolve(process.cwd(), "../../.env");
if (existsSync(envFile)) process.loadEnvFile(envFile);

// Prefer a dedicated test database. Tests only ever create and delete their own users
// (cascades remove everything those users own), but a separate database is safer.
if (process.env.TEST_DATABASE_URL) process.env.DATABASE_URL = process.env.TEST_DATABASE_URL;
if (!process.env.DATABASE_URL) throw new Error("Set DATABASE_URL or TEST_DATABASE_URL to run the tests.");

process.env.SESSION_SECRET = "test-session-secret-test-session-secret";
// The AI is faked in tests (test/fake-ai.ts). A dummy key guarantees nothing can call Gemini by accident.
process.env.GEMINI_API_KEY = "test-key-never-used";
process.env.NODE_ENV = "test";
