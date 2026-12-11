import { createHmac, randomBytes } from "node:crypto";
import type { Response } from "express";
import { env } from "../env.js";
import { pool } from "../db/pool.js";

export const SESSION_COOKIE = "sid";
const TTL_MS = 30 * 24 * 60 * 60 * 1000;

// The database stores only a keyed hash of the token. A leaked sessions table
// can't be turned back into working cookies.
const idFor = (token: string) => createHmac("sha256", env.SESSION_SECRET).update(token).digest("hex");

export async function createSession(userId: string): Promise<{ token: string; expiresAt: Date }> {
  const token = randomBytes(32).toString("base64url");
  const expiresAt = new Date(Date.now() + TTL_MS);
  await pool.query("INSERT INTO sessions (id, user_id, expires_at) VALUES ($1, $2, $3)", [
    idFor(token),
    userId,
    expiresAt,
  ]);
  return { token, expiresAt };
}

export async function getSessionUser(token: string): Promise<{ userId: string; email: string } | null> {
  const { rows } = await pool.query<{ user_id: string; email: string }>(
    `SELECT s.user_id, u.email
       FROM sessions s JOIN users u ON u.id = s.user_id
      WHERE s.id = $1 AND s.expires_at > now()`,
    [idFor(token)]
  );
  const row = rows[0];
  return row ? { userId: row.user_id, email: row.email } : null;
}

export async function deleteSession(token: string): Promise<void> {
  await pool.query("DELETE FROM sessions WHERE id = $1", [idFor(token)]);
}

export async function deleteExpiredSessions(): Promise<void> {
  await pool.query("DELETE FROM sessions WHERE expires_at <= now()");
}

export function setSessionCookie(res: Response, token: string, expiresAt: Date): void {
  res.cookie(SESSION_COOKIE, token, {
    httpOnly: true, // JavaScript in the page can't read it
    secure: env.COOKIE_SECURE ? env.COOKIE_SECURE === "true" : env.NODE_ENV === "production", // HTTPS only when deployed
    sameSite: "lax", // not sent on cross-site POSTs, which blocks CSRF on state-changing routes
    expires: expiresAt,
    path: "/",
  });
}

export function clearSessionCookie(res: Response): void {
  res.clearCookie(SESSION_COOKIE, { path: "/" });
}
