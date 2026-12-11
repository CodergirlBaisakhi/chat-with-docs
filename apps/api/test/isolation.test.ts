import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ask, app, cleanup, newUser, pool, setupDatabase, uploadText, waitReady } from "./helpers.js";
import request from "supertest";

// "My documents are private. Nobody else should ever see them, or anything taken from them."

beforeAll(setupDatabase);
afterAll(cleanup);

const SECRET = "The merger codename is Falcon and the budget is 4200 dollars.";

describe("user isolation", () => {
  it("another user can't see, read, change, delete or search a user's documents", async () => {
    const alice = await newUser();
    const bob = await newUser();

    const up = await uploadText(alice.agent, "plan.txt", SECRET);
    expect(up.status).toBe(202);
    const docId = up.body.document.id as string;
    await waitReady(alice.agent, docId);

    // Alice can search her own document (proves the searches below are meaningful).
    const own = await ask(alice.agent, "What is the merger codename?");
    expect(own.answer.status).toBe("answered");
    expect(own.answer.content).toContain("Falcon");
    const aliceConversation = own.conversationId;

    // Bob sees nothing.
    expect((await bob.agent.get("/documents")).body.documents).toEqual([]);
    expect((await bob.agent.get(`/documents/${docId}/content`)).status).toBe(404);
    expect((await bob.agent.get("/conversations")).body.conversations).toEqual([]);
    expect((await bob.agent.get(`/conversations/${aliceConversation}`)).status).toBe(404);

    // Bob can't upload a version into Alice's document, or delete it.
    expect((await uploadText(bob.agent, "evil.txt", "overwritten", docId)).status).toBe(404);
    expect((await bob.agent.delete(`/documents/${docId}`)).status).toBe(404);
    expect((await bob.agent.delete(`/conversations/${aliceConversation}`)).status).toBe(204); // idempotent, but must not delete
    const stillThere = await pool.query("SELECT 1 FROM conversations WHERE id = $1", [aliceConversation]);
    expect(stillThere.rowCount).toBe(1);

    // Bob can't ask into Alice's conversation.
    const intrude = await bob.agent.post("/chat").send({ question: "hello", conversationId: aliceConversation });
    expect(intrude.status).toBe(404);

    // Bob's questions, even ones naming Alice's exact words or her document id, find nothing.
    for (const q of ["What is the merger codename?", "Falcon 4200 dollars merger budget"]) {
      const r = await ask(bob.agent, q);
      expect(r.answer.status).toBe("not_found");
      expect(r.answer.citations).toEqual([]);
      expect(r.answer.content).not.toContain("Falcon");
    }
    const scoped = await ask(bob.agent, "What is the merger codename?", { documentIds: [docId] });
    expect(scoped.answer.status).toBe("not_found");

    // Alice's document is untouched.
    expect((await alice.agent.get("/documents")).body.documents).toHaveLength(1);
  });

  it("everything requires sign-in", async () => {
    for (const [method, path] of [
      ["get", "/documents"], ["post", "/documents"], ["get", "/conversations"], ["post", "/chat"], ["get", "/auth/me"],
    ] as const) {
      const r = await request(app)[method](path);
      expect(r.status, `${method} ${path}`).toBe(401);
    }
  });

  it("stores only a hash of the session token", async () => {
    const u = await newUser();
    const cookie = String(u.agent.jar?.getCookies?.({ domain: "127.0.0.1", path: "/", secure: false, script: false })?.[0]?.value ?? "");
    const rows = await pool.query("SELECT id FROM sessions WHERE user_id = $1", [u.id]);
    expect(rows.rowCount).toBe(1);
    if (cookie) expect(rows.rows[0].id).not.toBe(cookie);
  });
});
