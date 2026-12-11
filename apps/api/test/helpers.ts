import { randomUUID } from "node:crypto";
import request from "supertest";
import { vi } from "vitest";
import { fakeChat, fakeEmbedder } from "./fake-ai.js";

// Replace the real AI with the fake before anything imports it.
vi.mock("../src/ai/index.js", () => ({ embedder: fakeEmbedder, chat: fakeChat }));

const { createApp } = await import("../src/app.js");
const { pool } = await import("../src/db/pool.js");
const { runMigrations } = await import("../src/db/run-migrations.js");

export { pool };
export const app = createApp();

export async function setupDatabase() {
  await runMigrations();
}

const createdUsers: string[] = [];

/** A signed-in agent (keeps its session cookie) for a brand-new user. */
export async function newUser() {
  const email = `test-${randomUUID()}@example.test`;
  const agent = request.agent(app);
  const res = await agent.post("/auth/signup").send({ email, password: "correct-horse-battery" });
  if (res.status !== 201) throw new Error(`signup failed: ${res.status} ${JSON.stringify(res.body)}`);
  createdUsers.push(res.body.user.id);
  return { agent, email, id: res.body.user.id as string };
}

/** Remove everything the tests created. Foreign keys cascade to all of a user's data. */
export async function cleanup() {
  if (createdUsers.length) await pool.query("DELETE FROM users WHERE id = ANY($1::uuid[])", [createdUsers]);
  await pool.end();
}

export async function uploadText(agent: request.Agent, name: string, text: string, documentId?: string) {
  const req = agent.post("/documents").attach("file", Buffer.from(text), { filename: name, contentType: "text/plain" });
  if (documentId) req.field("documentId", documentId);
  return req;
}

/** Wait until the newest version of a document is ready (or failed). */
export async function waitReady(agent: request.Agent, documentId: string, version?: number) {
  for (let i = 0; i < 100; i++) {
    const r = await agent.get("/documents");
    const d = r.body.documents.find((x: { id: string }) => x.id === documentId);
    if (d && d.latestStatus !== "processing" && (version === undefined || d.latestVersion >= version)) return d;
    await new Promise((res) => setTimeout(res, 100));
  }
  throw new Error("document never finished processing");
}

export async function ask(agent: request.Agent, question: string, extra: Record<string, unknown> = {}) {
  const r = await agent.post("/chat").send({ question, ...extra });
  if (r.status !== 200) throw new Error(`chat failed: ${r.status} ${JSON.stringify(r.body)}`);
  const answer = r.body.messages.at(-1);
  return { conversationId: r.body.conversation.id as string, answer, body: r.body };
}
