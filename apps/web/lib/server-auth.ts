import "server-only";
import { cookies } from "next/headers";
import type { User } from "./api";

const API_URL = process.env.API_URL ?? "http://localhost:4000";

/** Server-side: who is signed in? Checks the session with the API on every request. */
export async function getCurrentUser(): Promise<User | null> {
  const sid = (await cookies()).get("sid")?.value;
  if (!sid) return null;
  try {
    const res = await fetch(`${API_URL}/auth/me`, {
      headers: { cookie: `sid=${encodeURIComponent(sid)}` },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { user: User };
    return data.user;
  } catch {
    return null;
  }
}
