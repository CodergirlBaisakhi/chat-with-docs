import express from "express";
import helmet from "helmet";
import cors from "cors";
import cookieParser from "cookie-parser";
import { env } from "./env.js";
import { pool } from "./db/pool.js";
import { authRouter } from "./routes/auth.js";
import { documentsRouter } from "./routes/documents.js";
import { chatRouter } from "./routes/chat.js";
import { failInterruptedVersions } from "./ingest/pipeline.js";

const app = express();

// Behind a hosting proxy in production; needed for correct client IPs (rate limits) and secure cookies.
if (env.NODE_ENV === "production") app.set("trust proxy", 1);

app.use(helmet());
app.use(cors({ origin: env.WEB_ORIGIN, credentials: true }));
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

app.get("/health", async (_req, res) => {
  try {
    await pool.query("SELECT 1");
    res.json({ ok: true, db: "up" });
  } catch {
    res.status(503).json({ ok: false, db: "down" });
  }
});

app.use("/auth", authRouter);
app.use("/documents", documentsRouter);
app.use("/", chatRouter); // /chat and /conversations

app.use((_req, res) => {
  res.status(404).json({ error: "Not found" });
});

// Never leak stack traces or internals to the client.
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  console.error(err);
  res.status(500).json({ error: "Internal server error" });
});

await failInterruptedVersions();
app.listen(env.PORT, () => console.log(`api listening on :${env.PORT}`));
