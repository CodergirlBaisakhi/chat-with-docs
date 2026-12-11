import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { ask, cleanup, newUser, pool, setupDatabase, uploadText, waitReady } from "./helpers.js";

// "I often upload a newer version of a document. I can't have answers coming from the old one."

beforeAll(setupDatabase);
afterAll(cleanup);

describe("document versions", () => {
  it("a new version replaces the old one completely", async () => {
    const { agent } = await newUser();
    const v1 = await uploadText(agent, "policy.txt", "The notice period is thirty days. Employees must write to their manager.");
    const docId = v1.body.document.id as string;
    await waitReady(agent, docId, 1);

    const before = await ask(agent, "What is the notice period?");
    expect(before.answer.content).toContain("thirty");
    const oldAnswerId = before.answer.id as string;

    const v2 = await uploadText(agent, "policy-v2.txt", "The notice period is sixty days. Employees must write to their manager.", docId);
    expect(v2.status).toBe(202);
    expect(v2.body.document.version).toBe(2);
    const done = await waitReady(agent, docId, 2);
    expect(done.latestStatus).toBe("ready");
    expect(done.currentVersion).toBe(2);
    // Progress fields are only meaningful while reading; they're cleared once ready.
    expect(done).toMatchObject({ latestStage: null, latestDone: null, latestTotal: null });

    // Only version 2's chunks exist.
    const chunks = await pool.query(
      `SELECT v.version, count(*)::int AS n FROM chunks c JOIN document_versions v ON v.id = c.version_id WHERE c.document_id = $1 GROUP BY v.version`,
      [docId]
    );
    expect(chunks.rows).toEqual([{ version: 2, n: 1 }]);

    // New answers come from version 2, and the model was never shown version 1's text.
    const after = await ask(agent, "What is the notice period?");
    expect(after.answer.content).toContain("sixty");
    expect(after.answer.content).not.toContain("thirty");

    // The earlier answer is kept but labelled as based on an earlier version.
    const thread = await agent.get(`/conversations/${before.conversationId}`);
    const old = thread.body.messages.find((m: { id: string }) => m.id === oldAnswerId);
    expect(old.stale).toBe(true);
    expect(old.citations).toEqual([]);
    // And the fresh answer is not stale.
    const fresh = (await agent.get(`/conversations/${after.conversationId}`)).body.messages.find((m: { id: string }) => m.id === after.answer.id);
    expect(fresh.stale).toBe(false);
  });

  it("rejects the same file twice, and a failed new version leaves the old one answering", async () => {
    const { agent } = await newUser();
    const text = "Parking is free for staff on weekends and public holidays.";
    const first = await uploadText(agent, "parking.txt", text);
    const docId = first.body.document.id as string;
    await waitReady(agent, docId, 1);

    const dup = await uploadText(agent, "parking-copy.txt", text);
    expect(dup.status).toBe(409);

    // An empty file can't be read: version 2 fails, version 1 keeps answering.
    const bad = await uploadText(agent, "empty.txt", "   \n  ", docId);
    expect(bad.status).toBe(202);
    const failed = await waitReady(agent, docId, 2);
    expect(failed.latestStatus).toBe("failed");
    expect(failed.currentVersion).toBe(1);
    const r = await ask(agent, "When is parking free?");
    expect(r.answer.status).toBe("answered");
    expect(r.answer.content).toContain("weekends");
  });

  it("refuses files that aren't what they claim to be", async () => {
    const { agent } = await newUser();
    const png = await agent.post("/documents").attach("file", Buffer.from([0x89, 0x50, 0x4e, 0x47, 0, 0, 0, 0]), { filename: "x.txt" });
    expect(png.status).toBe(415);
    const fakePdf = await agent.post("/documents").attach("file", Buffer.from("just text"), { filename: "x.pdf" });
    expect(fakePdf.status).toBe(415);
  });
});
