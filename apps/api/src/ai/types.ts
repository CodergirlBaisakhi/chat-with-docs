// Provider-agnostic interfaces. The rest of the app depends only on these,
// so switching from Gemini to another provider means changing ai/index.ts.

export interface EmbeddingProvider {
  readonly dimensions: number;
  /** For chunks being stored. */
  embedDocuments(texts: string[]): Promise<number[][]>;
  /** For the user's question (some models embed queries differently). */
  embedQuery(text: string): Promise<number[]>;
}

export interface ChatMessage {
  role: "user" | "assistant";
  text: string;
  /** Files sent with the message, e.g. a few PDF pages to transcribe. */
  files?: { mimeType: string; data: Uint8Array }[];
}

export interface GenerateOptions {
  system: string;
  messages: ChatMessage[];
  /** Ask the model to return JSON only. */
  json?: boolean;
  temperature?: number;
  maxOutputTokens?: number;
}

export interface ChatProvider {
  generate(opts: GenerateOptions): Promise<string>;
}
