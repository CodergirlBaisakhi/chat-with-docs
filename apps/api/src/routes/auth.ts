import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { pool } from "../db/pool.js";
import { ah } from "../http/async.js";
import { dummyHash, hashPassword, verifyPassword } from "../auth/password.js";
import {
  SESSION_COOKIE,
  clearSessionCookie,
  createSession,
  deleteExpiredSessions,
  deleteSession,
  setSessionCookie,
} from "../auth/sessions.js";
import { requireAuth, userIdOf } from "../auth/middleware.js";

export const authRouter = Router();

// A coarse brake on abuse from one address. Deliberately generous: behind several proxies the
// real client IP can't always be verified, and if it can't, many users share this one bucket.
// The per-account limit below is what actually protects passwords.
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 60,
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "Too many attempts. Please wait a few minutes and try again." },
});

// Also limit per target account, so guessing one person's password is slow
// no matter how many IP addresses the attempts come from.
const accountLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  skipSuccessfulRequests: true, // only failed attempts count
  keyGenerator: (req) => `login:${String((req.body as { email?: unknown } | undefined)?.email ?? "").trim().toLowerCase().slice(0, 254)}`,
  standardHeaders: false,
  legacyHeaders: false,
  message: { error: "Too many attempts for this account. Please wait a few minutes and try again." },
});

const credentials = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  // Upper bound stops very long inputs from tying up the CPU during hashing.
  password: z.string().min(8).max(200),
});

authRouter.post(
  "/signup",
  authLimiter,
  ah(async (req, res) => {
    const parsed = credentials.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Enter a valid email and a password of at least 8 characters." });
      return;
    }
    const { email, password } = parsed.data;
    const passwordHash = await hashPassword(password);

    let userId: string;
    try {
      const { rows } = await pool.query<{ id: string }>(
        "INSERT INTO users (email, password_hash) VALUES ($1, $2) RETURNING id",
        [email, passwordHash]
      );
      userId = rows[0]!.id;
    } catch (err) {
      if ((err as { code?: string }).code === "23505") {
        res.status(409).json({ error: "An account with this email already exists." });
        return;
      }
      throw err;
    }

    const { token, expiresAt } = await createSession(userId);
    setSessionCookie(res, token, expiresAt);
    res.status(201).json({ user: { id: userId, email } });
  })
);

authRouter.post(
  "/login",
  authLimiter,
  accountLimiter,
  ah(async (req, res) => {
    const parsed = credentials.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Enter a valid email and password." });
      return;
    }
    const { email, password } = parsed.data;
    const { rows } = await pool.query<{ id: string; password_hash: string }>(
      "SELECT id, password_hash FROM users WHERE email = $1",
      [email]
    );
    const user = rows[0];

    // Always run a hash check, so response time doesn't reveal whether the email exists.
    const ok = user
      ? await verifyPassword(password, user.password_hash)
      : (await verifyPassword(password, await dummyHash()), false);

    if (!user || !ok) {
      res.status(401).json({ error: "Invalid email or password." });
      return;
    }

    await deleteExpiredSessions();
    const { token, expiresAt } = await createSession(user.id);
    setSessionCookie(res, token, expiresAt);
    res.json({ user: { id: user.id, email } });
  })
);

authRouter.post(
  "/logout",
  ah(async (req, res) => {
    const token: unknown = req.cookies?.[SESSION_COOKIE];
    if (typeof token === "string" && token) await deleteSession(token);
    clearSessionCookie(res);
    res.status(204).end();
  })
);

authRouter.get("/me", requireAuth, (req, res) => {
  res.json({ user: { id: userIdOf(req), email: req.auth!.email } });
});

// Deleting the account cascades through foreign keys to sessions, documents,
// versions, chunks, conversations, messages and citations.
authRouter.delete(
  "/me",
  authLimiter,
  requireAuth,
  ah(async (req, res) => {
    const parsed = z.object({ password: z.string().min(1).max(200) }).safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Enter your password to confirm." });
      return;
    }
    const userId = userIdOf(req);
    const { rows } = await pool.query<{ password_hash: string }>(
      "SELECT password_hash FROM users WHERE id = $1",
      [userId]
    );
    const row = rows[0];
    if (!row || !(await verifyPassword(parsed.data.password, row.password_hash))) {
      res.status(401).json({ error: "Incorrect password." });
      return;
    }
    await pool.query("DELETE FROM users WHERE id = $1", [userId]);
    clearSessionCookie(res);
    res.status(204).end();
  })
);
