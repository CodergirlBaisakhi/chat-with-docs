export type VersionStatus = "processing" | "ready" | "failed" | "superseded";
export type Extraction = "text" | "vision" | "vision_unverified";

export interface DocumentSummary {
  id: string;
  title: string;
  updatedAt: string;
  currentVersion: number | null;
  pageCount: number | null;
  mimeType: string | null;
  chunkCount: number;
  warnings: string[];
  latestVersion: number;
  latestStatus: VersionStatus;
  latestError: string | null;
  latestStage: "reading" | "indexing" | null;
  latestDone: number | null;
  latestTotal: number | null;
}

export interface DocumentContent {
  document: { id: string; title: string; version: number | null; filename: string | null; pageCount: number | null; warnings: string[] };
  chunks: { index: number; heading: string | null; pageStart: number | null; pageEnd: number | null; content: string; extraction: Extraction }[];
}

export type AnswerStatus = "answered" | "partial" | "not_found";

export interface Citation {
  marker: number;
  quote: string | null;
  documentId: string;
  documentTitle: string;
  pageStart: number | null;
  pageEnd: number | null;
  heading: string | null;
  content: string;
  extraction: Extraction;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  status: AnswerStatus | null;
  redacted: boolean;
  stale: boolean;
  createdAt: string;
  citations: Citation[];
}

export interface ConversationSummary {
  id: string;
  title: string;
  updatedAt: string;
}
