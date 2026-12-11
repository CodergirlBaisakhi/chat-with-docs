import { afterEach, describe, expect, it, vi } from "vitest";

// The real Gemini client, with the network replaced: checks the switch to the backup model.
const { geminiChat, AiError } = await import("../src/ai/gemini.js");

const ok = (text: string) => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status: 200 });
const busy = () => new Response(JSON.stringify({ error: { message: "high demand" } }), { status: 503 });
const opts = { system: "s", messages: [{ role: "user" as const, text: "q" }] };

afterEach(() => vi.unstubAllGlobals());

describe("model fallback", () => {
  it("uses the backup model when the main one is overloaded", async () => {
    const urls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      urls.push(url);
      return url.includes("gemini-flash-latest") ? ok("from backup") : busy();
    }));
    expect(await geminiChat.generate(opts)).toBe("from backup");
    expect(urls.at(-1)).toContain("gemini-flash-latest");
    expect(urls.some((u) => u.includes("gemini-3.5-flash-lite"))).toBe(true);
  });

  it("on a rate limit (429) switches to the backup without retrying the main model", async () => {
    const urls: string[] = [];
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      urls.push(url);
      return url.includes("gemini-flash-latest") ? ok("from backup") : new Response(JSON.stringify({ error: { message: "quota" } }), { status: 429 });
    }));
    expect(await geminiChat.generate(opts)).toBe("from backup");
    expect(urls).toHaveLength(2);
  });

  it("reports the main model's error if the backup fails too", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => busy()));
    await expect(geminiChat.generate(opts)).rejects.toMatchObject({ status: 503 });
  }, 60_000);

  it("doesn't fall back on errors that a different model wouldn't fix", async () => {
    const f = vi.fn(async () => new Response(JSON.stringify({ error: { message: "API key not valid" } }), { status: 400 }));
    vi.stubGlobal("fetch", f);
    await expect(geminiChat.generate(opts)).rejects.toBeInstanceOf(AiError);
    expect(f).toHaveBeenCalledTimes(1);
  });
});
