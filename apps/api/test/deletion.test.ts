import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ask, cleanup, newUser, pool, setupDatabase, uploadText, waitReady } from "./helpers.js";

// "When I delete something, I expect it to be gone."

beforeAll(setupDatabase);
afterAll(cleanup);

const count = async (sql: string, params: unknown[]) => Number((await pool.query(sql, params)).rows[0].n);

describe("deletion", () => {
  it("deleting a document removes its text, vectors, versions and every answer that used it", async () => {
    const { agent, id: userId } = await newUser();
    const keep = await uploadText(agent, "canteen.txt", "The canteen opens at eight in the morning.");
    const doomed = await uploadText(agent, "contract.txt", "The termination fee is 9500 dollars payable within ten days.");
    const keepId = keep.body.document.id as string;
    const doomedId = doomed.body.document.id as string;
    await waitReady(agent, keepId);
    await waitReady(agent, doomedId);

    const a = await ask(agent, "What is the termination fee?");
    expect(a.answer.content).toContain("9500");
    const b = await ask(agent, "When does the canteen open?");
    expect(b.answer.status).toBe("answered");

    // A second version too, so we check old versions don't linger either.
    await uploadText(agent, "contract-v2.txt", "The termination fee is 9500 dollars payable within ten days. Late fees apply.", doomedId);
    await waitReady(agent, doomedId, 2);

    // The answer stays linked to the document even though version 1's passages were replaced.
    expect(await count("SELECT count(*) n FROM message_citations WHERE document_id = $1 AND chunk_id IS NULL AND quote IS NULL", [doomedId])).toBe(1);

    const del = await agent.delete(`/documents/${doomedId}`);
    expect(del.status).toBe(204);

    // Gone from every table.
    expect(await count("SELECT count(*) n FROM documents WHERE id = $1", [doomedId])).toBe(0);
    expect(await count("SELECT count(*) n FROM document_versions WHERE document_id = $1", [doomedId])).toBe(0);
    expect(await count("SELECT count(*) n FROM chunks WHERE document_id = $1", [doomedId])).toBe(0);
    expect(await count("SELECT count(*) n FROM message_citations WHERE document_id = $1", [doomedId])).toBe(0);

    // The answer that used it is blanked in the database itself, not just hidden by the UI.
    const row = (await pool.query("SELECT content, redacted FROM messages WHERE id = $1", [a.answer.id])).rows[0];
    expect(row).toEqual({ content: "", redacted: true });
    const thread = await agent.get(`/conversations/${a.conversationId}`);
    expect(JSON.stringify(thread.body)).not.toContain("9500");

    // The unrelated document and its answer are untouched.
    const other = (await pool.query("SELECT content, redacted FROM messages WHERE id = $1", [b.answer.id])).rows[0];
    expect(other.redacted).toBe(false);
    expect(other.content).toContain("canteen");
    expect(await count("SELECT count(*) n FROM chunks WHERE document_id = $1", [keepId])).toBe(1);

    // It can no longer be found, and later answers can't mention it.
    expect((await agent.get(`/documents/${doomedId}/content`)).status).toBe(404);
    expect((await agent.delete(`/documents/${doomedId}`)).status).toBe(404);
    const after = await ask(agent, "What is the termination fee?");
    expect(after.answer.status).toBe("not_found");

    // Deleting a conversation removes its messages and citations.
    await agent.delete(`/conversations/${b.conversationId}`);
    expect(await count("SELECT count(*) n FROM messages WHERE conversation_id = $1", [b.conversationId])).toBe(0);
    void userId;
  });

  it("a document deleted while still processing never comes back", async () => {
    const { agent } = await newUser();
    const up = await uploadText(agent, "late.txt", "Delete me before I finish processing.");
    const id = up.body.document.id as string;
    await agent.delete(`/documents/${id}`);
    await new Promise((r) => setTimeout(r, 800));
    expect(await count("SELECT count(*) n FROM chunks WHERE document_id = $1", [id])).toBe(0);
    expect(await count("SELECT count(*) n FROM documents WHERE id = $1", [id])).toBe(0);
  });

  it("deleting the account removes everything the user owned", async () => {
    const { agent, id } = await newUser();
    const up = await uploadText(agent, "mine.txt", "My private note about the quarterly figures.");
    await waitReady(agent, up.body.document.id);
    await ask(agent, "What is the note about?");

    const wrong = await agent.delete("/auth/me").send({ password: "not-my-password" });
    expect(wrong.status).toBe(401);
    expect(await count("SELECT count(*) n FROM users WHERE id = $1", [id])).toBe(1);

    expect((await agent.delete("/auth/me").send({ password: "correct-horse-battery" })).status).toBe(204);
    for (const table of ["users", "sessions", "documents", "document_versions", "chunks", "conversations", "messages"]) {
      const col = table === "users" ? "id" : "user_id";
      expect(await count(`SELECT count(*) n FROM ${table} WHERE ${col} = $1`, [id]), table).toBe(0);
    }
    expect((await agent.get("/auth/me")).status).toBe(401);
  });
});
