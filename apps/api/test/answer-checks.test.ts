import { describe, expect, it, vi } from "vitest";
import { fakeChat, fakeEmbedder } from "./fake-ai.js";

// A wrong answer is worse than no answer: these are the server's checks on what the model returns.
vi.mock("../src/ai/index.js", () => ({ embedder: fakeEmbedder, chat: fakeChat }));
const { chat } = await import("../src/ai/index.js");
const { answerQuestion } = await import("../src/chat/answer.js");
const { chunkPages } = await import("../src/ingest/chunk.js");
const { isFaithful } = await import("../src/ingest/extract-pdf.js");

const P = (content: string) => ({
  chunkId: "c", documentId: "d", documentTitle: "Policy", heading: null, pageStart: 4, pageEnd: 4,
  content, extraction: "text" as const, tokenCount: 10,
});
const passages = [P("Employees must give no less than thirty (30) days’ written notice to their line manager."), P("Lunch is from 12 to 2.")];

async function run(modelReturns: unknown) {
  vi.spyOn(chat, "generate").mockResolvedValueOnce(JSON.stringify(modelReturns));
  return answerQuestion("q", passages);
}

describe("answer verification", () => {
  it("accepts a grounded answer with a verbatim quote", async () => {
    const r = await run({ status: "answered", answer: "30 days, in writing [1].", citations: [{ source: 1, quote: "no less than thirty (30) days’ written notice" }] });
    expect(r.status).toBe("answered");
    expect(r.citations[0]?.quote).toBeTruthy();
  });
  it("rejects an invented quote", async () => {
    expect((await run({ status: "answered", answer: "Sixty days [1].", citations: [{ source: 1, quote: "sixty days notice" }] })).status).toBe("not_found");
  });
  it("rejects a number that isn't in the cited source", async () => {
    expect((await run({ status: "answered", answer: "45 days [1].", citations: [{ source: 1, quote: "written notice" }] })).status).toBe("not_found");
  });
  it("rejects an answer with no citations", async () => {
    expect((await run({ status: "answered", answer: "It is 90 days.", citations: [] })).status).toBe("not_found");
  });
  it("drops citations to sources that don't exist and renumbers the rest", async () => {
    const r = await run({ status: "answered", answer: "Lunch [2], notice [1], bogus [7].", citations: [{ source: 1, quote: "written notice" }, { source: 2, quote: "Lunch is from 12 to 2" }] });
    expect(r.answer).toBe("Lunch [1], notice [2], bogus .");
  });
  it("allows quotes with ellipses", async () => {
    const r = await run({ status: "answered", answer: "Thirty days to the manager [1].", citations: [{ source: 1, quote: "must give … written notice to their line manager" }] });
    expect(r.status).toBe("answered");
  });
  it("says not found when nothing was retrieved", async () => {
    expect((await answerQuestion("q", [])).status).toBe("not_found");
  });
});

describe("table handling", () => {
  it("repeats a table's header in every chunk, including across pages", () => {
    const rows = Array.from({ length: 400 }, (_, i) => `| Item ${i} | ${i * 10} |`).join("\n");
    const chunks = chunkPages([
      { page: 1, markdown: `## Fees\n\n| Item | Cost |\n|---|---|\n${rows}`, extraction: "text" },
      { page: 2, markdown: "| Item 400 | 4000 |\n| Item 401 | 4010 |", extraction: "text" },
    ]);
    expect(chunks.length).toBeGreaterThan(2);
    for (const c of chunks) expect(c.content).toContain("| Item | Cost |");
    expect(chunks.at(-1)?.pageEnd).toBe(2);
  });
});

describe("PDF reading faithfulness check", () => {
  it("keeps faithful transcriptions, rejects invented numbers and dropped text", () => {
    expect(isFaithful("| a | 30 days |\n|---|---|", "a 30 days")).toBe(true);
    expect(isFaithful("notice is 31 days and more words here", "notice is 30 days and more words here")).toBe(false);
    expect(isFaithful("notice", "notice is thirty days and the employee must write to the manager")).toBe(false);
  });
});
