import { embedder } from "../ai/index.js";
import { withTransaction } from "../db/pool.js";
import type { Extraction } from "../ingest/chunk.js";

export interface Passage {
  chunkId: string;
  documentId: string;
  documentTitle: string;
  heading: string | null;
  pageStart: number | null;
  pageEnd: number | null;
  content: string;
  extraction: Extraction;
  tokenCount: number;
}

const CANDIDATES = 30; // from each search method
const RRF_K = 60; // standard reciprocal rank fusion constant
const MAX_PASSAGES = 8;
const MAX_CONTEXT_TOKENS = 6000;
/** Below this cosine similarity a passage needs a keyword match to count as relevant. */
const MIN_SIMILARITY = 0.3;

/** "What's the notice period?" -> "what | s | the | notice | period" (OR semantics; stopwords drop out). */
function keywordQuery(q: string): string | null {
  const words = q.toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  return words.length ? [...new Set(words)].slice(0, 30).join(" | ") : null;
}

/**
 * Hybrid search over the user's CURRENT document versions only.
 * Meaning (vector) and exact terms (full-text) are ranked separately and fused (RRF),
 * so clause numbers and names match even when embeddings miss them.
 */
export async function retrieve(userId: string, query: string, documentIds?: string[]): Promise<Passage[]> {
  const vector = JSON.stringify(await embedder.embedQuery(query));
  const keywords = keywordQuery(query);
  const scoped = documentIds && documentIds.length > 0;

  return withTransaction(async (c) => {
    // Keep HNSW returning enough rows after the per-user filter (pgvector 0.8+; ignored otherwise).
    await c.query("SET LOCAL hnsw.ef_search = 100");
    // iterative_scan needs pgvector 0.8+. A savepoint keeps an unknown setting from aborting the transaction.
    await c.query("SAVEPOINT iterative");
    try {
      await c.query("SET LOCAL hnsw.iterative_scan = 'relaxed_order'");
    } catch {
      await c.query("ROLLBACK TO SAVEPOINT iterative");
    }

    // Joining on current_version_id is what guarantees old versions are never searched.
    const base = `FROM chunks c JOIN documents d ON d.current_version_id = c.version_id
                  WHERE c.user_id = $1 AND d.user_id = $1 ${scoped ? "AND d.id = ANY($3::uuid[])" : ""}`;

    const vectorRows = (
      await c.query<{ id: string; similarity: number }>(
        `SELECT c.id, 1 - (c.embedding <=> $2::vector) AS similarity ${base}
          ORDER BY c.embedding <=> $2::vector LIMIT ${CANDIDATES}`,
        scoped ? [userId, vector, documentIds] : [userId, vector]
      )
    ).rows;

    const keywordRows = keywords
      ? (
          await c.query<{ id: string }>(
            `SELECT c.id ${base} AND c.tsv @@ to_tsquery('english', $2)
              ORDER BY ts_rank_cd(c.tsv, to_tsquery('english', $2)) DESC LIMIT ${CANDIDATES}`,
            scoped ? [userId, keywords, documentIds] : [userId, keywords]
          )
        ).rows
      : [];

    const scores = new Map<string, number>();
    const keywordHit = new Set(keywordRows.map((r) => r.id));
    vectorRows.forEach((r, rank) => {
      if (r.similarity < MIN_SIMILARITY && !keywordHit.has(r.id)) return;
      scores.set(r.id, (scores.get(r.id) ?? 0) + 1 / (RRF_K + rank + 1));
    });
    keywordRows.forEach((r, rank) => scores.set(r.id, (scores.get(r.id) ?? 0) + 1 / (RRF_K + rank + 1)));

    const ranked = [...scores.entries()].sort((a, b) => b[1] - a[1]).map(([id]) => id).slice(0, MAX_PASSAGES * 2);
    if (!ranked.length) return [];

    const rows = (
      await c.query<{ id: string; document_id: string; title: string; heading: string | null; page_start: number | null; page_end: number | null; content: string; extraction: Extraction; token_count: number }>(
        `SELECT c.id, c.document_id, d.title, c.heading, c.page_start, c.page_end, c.content, c.extraction, c.token_count
           FROM chunks c JOIN documents d ON d.id = c.document_id
          WHERE c.id = ANY($1::uuid[]) AND c.user_id = $2`,
        [ranked, userId]
      )
    ).rows;
    const byId = new Map(rows.map((r) => [r.id, r]));

    const passages: Passage[] = [];
    let tokens = 0;
    for (const id of ranked) {
      const r = byId.get(id);
      if (!r) continue;
      if (passages.length >= MAX_PASSAGES || tokens + r.token_count > MAX_CONTEXT_TOKENS) break;
      tokens += r.token_count;
      passages.push({
        chunkId: r.id, documentId: r.document_id, documentTitle: r.title, heading: r.heading,
        pageStart: r.page_start, pageEnd: r.page_end, content: r.content, extraction: r.extraction, tokenCount: r.token_count,
      });
    }
    return passages;
  });
}
