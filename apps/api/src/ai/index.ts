// The single place that decides which AI provider the app uses.
import { geminiChat, geminiEmbedder } from "./gemini.js";
import type { ChatProvider, EmbeddingProvider } from "./types.js";

export const embedder: EmbeddingProvider = geminiEmbedder;
export const chat: ChatProvider = geminiChat;
export type * from "./types.js";
