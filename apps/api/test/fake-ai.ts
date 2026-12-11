// A deterministic stand-in for Gemini so tests are free, fast and offline.
import type { ChatProvider, EmbeddingProvider } from "../src/ai/types.js";

const DIMS = 1536;

function hash(word: string): number {
  let h = 2166136261;
  for (const ch of word) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  return Math.abs(h) % DIMS;
}

/** Bag-of-words vector: texts sharing words are close, so retrieval behaves sensibly. */
function vectorFor(text: string): number[] {
  const v = new Array<number>(DIMS).fill(0);
  for (const w of text.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? []) v[hash(w)]! += 1;
  const norm = Math.sqrt(v.reduce((s, x) => s + x * x, 0)) || 1;
  return v.map((x) => x / norm);
}

export const fakeEmbedder: EmbeddingProvider = {
  dimensions: DIMS,
  embedDocuments: async (texts) => texts.map(vectorFor),
  embedQuery: async (text) => vectorFor(text),
};

/**
 * Answers the way a well-behaved model would: quotes the first source sentence and cites it.
 * `lastAnswerPrompt` lets tests check what the model was actually shown.
 */
export const calls = { answer: 0, lastAnswerPrompt: "" };

export const fakeChat: ChatProvider = {
  async generate({ system, messages }) {
    const last = messages.at(-1)?.text ?? "";
    if (system.includes("ONLY the numbered sources")) {
      calls.answer++;
      calls.lastAnswerPrompt = last;
      const m = /<source id="1"[^>]*>\n([\s\S]*?)\n<\/source>/.exec(last);
      if (!m) return JSON.stringify({ status: "not_found", answer: "none", citations: [] });
      const sentence = m[1]!.split(/(?<=[.!?])\s/)[0]!.replace(/^#+\s.*\n+/, "").trim();
      return JSON.stringify({ status: "answered", answer: `${sentence} [1]`, citations: [{ source: 1, quote: sentence }] });
    }
    // Question rewriting for follow-ups: return the question unchanged.
    return last;
  },
};
