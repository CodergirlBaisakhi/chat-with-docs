import { env } from "../env.js";
import type { ChatProvider, EmbeddingProvider, GenerateOptions } from "./types.js";

const BASE = "https://generativelanguage.googleapis.com/v1beta";

/** Must match chunks.embedding vector(1536) in the schema. */
export const EMBEDDING_DIMENSIONS = 1536;
const MAX_EMBED_BATCH = 100;
const MAX_RETRIES = 4;

export class AiError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** POST to Gemini with exponential backoff on rate limits (429) and server errors. */
async function call<T>(path: string, body: unknown, maxRetries = MAX_RETRIES): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    const res = await fetch(`${BASE}/${path}`, {
      method: "POST",
      // Key goes in a header, not the URL, so it never ends up in logs.
      headers: { "Content-Type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
      body: JSON.stringify(body),
    });
    if (res.ok) return (await res.json()) as T;

    const retryable = res.status === 429 || res.status >= 500;
    if (retryable && attempt < maxRetries) {
      await sleep(1000 * 2 ** attempt + Math.random() * 500);
      continue;
    }
    // Log only Google's short error message, never the request body (it holds document text).
    const detail = await res
      .json()
      .then((j: { error?: { message?: string } }) => j.error?.message?.slice(0, 200) ?? "")
      .catch(() => "");
    throw new AiError(`Gemini ${path.split(":")[1] ?? path} failed (${res.status}) ${detail}`, res.status);
  }
}

/** Unit-length vectors; recommended when truncating Gemini embeddings below 3072 dims. */
function normalize(v: number[]): number[] {
  let sum = 0;
  for (const x of v) sum += x * x;
  const norm = Math.sqrt(sum);
  return norm === 0 ? v : v.map((x) => x / norm);
}

type TaskType = "RETRIEVAL_DOCUMENT" | "RETRIEVAL_QUERY";
type EmbedResponse = { embeddings: { values: number[] }[] };

async function embed(texts: string[], taskType: TaskType): Promise<number[][]> {
  const model = `models/${env.GEMINI_EMBED_MODEL}`;
  const out: number[][] = [];
  for (let i = 0; i < texts.length; i += MAX_EMBED_BATCH) {
    const batch = texts.slice(i, i + MAX_EMBED_BATCH);
    const data = await call<EmbedResponse>(`${model}:batchEmbedContents`, {
      requests: batch.map((text) => ({
        model,
        content: { parts: [{ text }] },
        taskType,
        outputDimensionality: EMBEDDING_DIMENSIONS,
      })),
    });
    if (data.embeddings?.length !== batch.length) {
      throw new AiError("Embedding count mismatch", 502);
    }
    for (const e of data.embeddings) {
      if (e.values.length !== EMBEDDING_DIMENSIONS) {
        throw new AiError(`Expected ${EMBEDDING_DIMENSIONS} dims, got ${e.values.length}`, 502);
      }
      out.push(normalize(e.values));
    }
  }
  return out;
}

export const geminiEmbedder: EmbeddingProvider = {
  dimensions: EMBEDDING_DIMENSIONS,
  embedDocuments: (texts) => embed(texts, "RETRIEVAL_DOCUMENT"),
  embedQuery: async (text) => {
    const [v] = await embed([text], "RETRIEVAL_QUERY");
    if (!v) throw new AiError("No embedding returned", 502);
    return v;
  },
};

type GenerateResponse = {
  candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
  promptFeedback?: { blockReason?: string };
};

function isBusy(err: unknown): boolean {
  return err instanceof AiError && (err.status === 429 || err.status >= 500);
}

export const geminiChat: ChatProvider = {
  async generate({ system, messages, json, temperature = 0.1, maxOutputTokens = 4096 }: GenerateOptions) {
    const body = {
      systemInstruction: { parts: [{ text: system }] },
      contents: messages.map((m) => ({
        role: m.role === "assistant" ? "model" : "user",
        parts: [
          { text: m.text },
          ...(m.files ?? []).map((f) => ({
            inlineData: { mimeType: f.mimeType, data: Buffer.from(f.data).toString("base64") },
          })),
        ],
      })),
      generationConfig: {
        temperature,
        maxOutputTokens,
        ...(json ? { responseMimeType: "application/json" } : {}),
      },
    };

    const fallback = env.GEMINI_FALLBACK_MODEL;
    const canFallBack = fallback !== "" && fallback !== env.GEMINI_CHAT_MODEL;
    let data: GenerateResponse;
    try {
      // With a backup available, fail over at once: a daily quota won't clear in a second, and retries would spend more of it.
      data = await call<GenerateResponse>(`models/${env.GEMINI_CHAT_MODEL}:generateContent`, body, canFallBack ? 0 : MAX_RETRIES);
    } catch (err) {
      if (!canFallBack || !isBusy(err)) throw err;
      console.warn(`chat model busy (${(err as AiError).status}); using fallback model`);
      try {
        data = await call<GenerateResponse>(`models/${fallback}:generateContent`, body);
      } catch {
        throw err; // report the main model's error, which is the one the owner configured
      }
    }
    if (data.promptFeedback?.blockReason) {
      throw new AiError(`Request blocked by safety filter: ${data.promptFeedback.blockReason}`, 400);
    }
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    if (!text.trim()) {
      throw new AiError(`Empty response (finishReason: ${data.candidates?.[0]?.finishReason ?? "unknown"})`, 502);
    }
    return text;
  },
};
