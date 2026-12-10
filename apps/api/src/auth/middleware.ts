import type { Request } from "express";
import { ah } from "../http/async.js";
import { SESSION_COOKIE, clearSessionCookie, getSessionUser } from "./sessions.js";

export const requireAuth = ah(async (req, res, next) => {
  const token: unknown = req.cookies?.[SESSION_COOKIE];
  if (typeof token !== "string" || token.length === 0) {
    res.status(401).json({ error: "Not signed in" });
    return;
  }
  const user = await getSessionUser(token);
  if (!user) {
    clearSessionCookie(res);
    res.status(401).json({ error: "Session expired. Please sign in again." });
    return;
  }
  req.auth = user;
  next();
});

/**
 * The ONLY way route code should get the current user's id.
 * Never take a user id from the request body, params or query.
 */
export function userIdOf(req: Request): string {
  if (!req.auth) throw new Error("userIdOf called on a route without requireAuth");
  return req.auth.userId;
}
