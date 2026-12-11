import type pg from "pg";
import { embedder } from "../ai/index.js";
import { AiError } from "../ai/gemini.js";
import { pool, withTransaction } from "../db/pool.js";
import { chunkPages, embeddingText, type Chunk, type PageText } from "./chunk.js";
import type { Kind } from "./detect.js";
import { UserFacingError } from "./errors.js";
import { extractDocx, extractText } from "./extract-other.js";
import { extractPdf } from "./extract-pdf.js";

export interface IngestJob {
  userId: string;
  documentId: string;
  versionId: string;
  version: number;
  title: string;
  kind: Kind;
  buffer: Buffer;
}

async function extract(
  kind: Kind,
  buf: Buffer,
  onProgress: (done: number, total: number) => void
): Promise<{ pages: PageText[]; pageCount: number | null; warnings: string[] }> {
  if (kind === "pdf") return extractPdf(buf, onProgress);
  if (kind === "docx") return { pages: await extractDocx(buf), pageCount: null, warnings: [] };
  return { pages: extractText(buf), pageCount: null, warnings: [] };
}

async function insertChunks(c: pg.PoolClient, job: IngestJob, chunks: Chunk[], vectors: number[][]) {
  const COLS = 11;
  for (let i = 0; i < chunks.length; i += 50) {
    const params: unknown[] = [];
    const rows = chunks.slice(i, i + 50).map((ch, j) => {
      params.push(job.userId, job.documentId, job.versionId, ch.index, ch.pageStart, ch.pageEnd,
        ch.heading, ch.content, ch.tokenCount, JSON.stringify(vectors[i + j]), ch.extraction);
      const b = j * COLS;
      const p = (k: number) => `$${b + k}`;
      return `(${p(1)},${p(2)},${p(3)},${p(4)},${p(5)},${p(6)},${p(7)},${p(8)},${p(9)},${p(10)}::vector,${p(11)})`;
    });
    await c.query(
      `INSERT INTO chunks (user_id, document_id, version_id, chunk_index, page_start, page_end,
                           heading, content, token_count, embedding, extraction)
       VALUES ${rows.join(",")}`,
      params
    );
  }
}

/** Best effort: progress is cosmetic, so a failed update never fails the upload. */
function setProgress(versionId: string, stage: "reading" | "indexing", done: number | null = null, total: number | null = null) {
  pool
    .query(
      `UPDATE document_versions SET progress_stage = $2, progress_done = $3, progress_total = $4
        WHERE id = $1 AND status = 'processing'`,
      [versionId, stage, done, total]
    )
    .catch(() => undefined);
}

export async function processVersion(job: IngestJob): Promise<void> {
  const started = Date.now();
  try {
    setProgress(job.versionId, "reading");
    const { pages, pageCount, warnings } = await extract(job.kind, job.buffer, (done, total) =>
      setProgress(job.versionId, "reading", done, total)
    );
    setProgress(job.versionId, "indexing");
    const chunks = chunkPages(pages);
    if (!chunks.length) throw new UserFacingError("No readable text was found in this file.");

    const vectors = await embedder.embedDocuments(chunks.map((ch) => embeddingText(job.title, ch)));

    await withTransaction(async (c) => {
      // Lock the document so two versions can't go live at the same time.
      const { rows } = await c.query<{ current_version_id: string | null; current_version: number | null }>(
        `SELECT d.current_version_id, cv.version AS current_version
           FROM documents d LEFT JOIN document_versions cv ON cv.id = d.current_version_id
          WHERE d.id = $1 AND d.user_id = $2
          FOR UPDATE OF d`,
        [job.documentId, job.userId]
      );
      const doc = rows[0];
      if (!doc) return; // document deleted while processing: keep nothing

      const still = await c.query(`SELECT 1 FROM document_versions WHERE id = $1 AND status = 'processing'`, [job.versionId]);
      if (!still.rowCount) return; // version deleted while processing

      // A newer version already went live (uploaded later, finished sooner): this one is obsolete.
      if (doc.current_version !== null && doc.current_version > job.version) {
        await c.query(`UPDATE document_versions SET status = 'superseded', page_count = $2 WHERE id = $1`, [job.versionId, pageCount]);
        return;
      }

      await insertChunks(c, job, chunks, vectors);

      // Swap: the old version's chunks are deleted in the same transaction the new ones go live,
      // so no answer can ever come from both, or from the old one after this commits.
      if (doc.current_version_id) {
        // Earlier answers that leaned on the old version keep their text but are labelled as based on an earlier version.
        await c.query(
          `UPDATE messages SET stale = true
            WHERE user_id = $2 AND id IN (
              SELECT mc.message_id FROM message_citations mc
                JOIN chunks ch ON ch.id = mc.chunk_id WHERE ch.version_id = $1)`,
          [doc.current_version_id, job.userId]
        );
        // Old quotes are dropped with the old text; the citation row stays so the answer remains linked to its document.
        await c.query(
          `UPDATE message_citations SET quote = NULL WHERE chunk_id IN (SELECT id FROM chunks WHERE version_id = $1)`,
          [doc.current_version_id]
        );
        await c.query(`DELETE FROM chunks WHERE version_id = $1`, [doc.current_version_id]);
        await c.query(`UPDATE document_versions SET status = 'superseded' WHERE id = $1`, [doc.current_version_id]);
      }
      await c.query(
        `UPDATE document_versions SET status = 'ready', page_count = $2, warnings = $3, error = NULL,
                progress_stage = NULL, progress_done = NULL, progress_total = NULL WHERE id = $1`,
        [job.versionId, pageCount, warnings]
      );
      await c.query(`UPDATE documents SET current_version_id = $2, updated_at = now() WHERE id = $1`, [job.documentId, job.versionId]);
    });
    console.log(`processed version ${job.versionId}: ${pageCount ?? "n/a"} pages, ${chunks.length} chunks, ${Date.now() - started} ms`);
  } catch (err) {
    let message = "Processing failed. Try uploading the file again.";
    if (err instanceof UserFacingError) message = err.message;
    else if (err instanceof AiError && err.status === 429) message = "The AI service's rate limit was reached. Wait a minute and upload the file again.";
    else if (err instanceof AiError && err.status >= 500) message = "The AI service was busy. Upload the file again in a minute.";
    else if (err instanceof AiError && [400, 401, 403].includes(err.status)) message = "The AI service didn't accept this server's API key. The site owner needs to check GEMINI_API_KEY.";
    else console.error(`processing ${job.versionId} failed:`, err instanceof AiError ? err.message : err instanceof Error ? err.name : "unknown");
    await pool
      .query(`UPDATE document_versions SET status = 'failed', error = $2 WHERE id = $1 AND status = 'processing'`, [job.versionId, message])
      .catch(() => undefined);
  }
}

/** On boot: the original files are never stored, so interrupted jobs can't resume. */
export async function failInterruptedVersions(): Promise<void> {
  await pool.query(
    `UPDATE document_versions SET status = 'failed',
            error = 'Processing was interrupted by a server restart. Upload the file again.'
      WHERE status = 'processing'`
  );
}
