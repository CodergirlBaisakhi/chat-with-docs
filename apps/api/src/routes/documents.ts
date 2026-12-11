import { createHash } from "node:crypto";
import { Router, type RequestHandler } from "express";
import multer from "multer";
import { z } from "zod";
import { env } from "../env.js";
import { pool, withTransaction } from "../db/pool.js";
import { ah } from "../http/async.js";
import { requireAuth, userIdOf } from "../auth/middleware.js";
import { MIME, detectKind, titleFrom } from "../ingest/detect.js";
import { enqueue } from "../ingest/queue.js";
import { processVersion } from "../ingest/pipeline.js";

export const documentsRouter = Router();
documentsRouter.use(requireAuth);

const MAX_BYTES = env.MAX_UPLOAD_MB * 1024 * 1024;

// Memory storage: the original file is never written to disk or kept after processing.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_BYTES, files: 1, fields: 5 } }).single("file");

const receiveFile: RequestHandler = (req, res, next) => {
  upload(req, res, (err: unknown) => {
    if (err instanceof multer.MulterError) {
      const tooBig = err.code === "LIMIT_FILE_SIZE";
      res.status(tooBig ? 413 : 400).json({ error: tooBig ? `Files can be up to ${env.MAX_UPLOAD_MB} MB.` : "Upload one file at a time." });
      return;
    }
    if (err) return next(err);
    next();
  });
};

const uuid = z.string().uuid();

documentsRouter.post(
  "/",
  receiveFile,
  ah(async (req, res) => {
    const userId = userIdOf(req);
    const file = req.file;
    if (!file) {
      res.status(400).json({ error: "Choose a file to upload." });
      return;
    }
    // Browsers send UTF-8 names; multer reads them as latin1.
    const filename = Buffer.from(file.originalname, "latin1").toString("utf8").slice(0, 255);
    const kind = detectKind(file.buffer, filename);
    if (!kind) {
      res.status(415).json({ error: "Upload a PDF, Word (.docx), text (.txt) or Markdown (.md) file." });
      return;
    }

    let existingId: string | undefined;
    if (req.body?.documentId !== undefined) {
      const parsed = uuid.safeParse(req.body.documentId);
      if (!parsed.success) {
        res.status(404).json({ error: "Document not found." });
        return;
      }
      existingId = parsed.data;
    }

    const sha256 = createHash("sha256").update(file.buffer).digest("hex");
    const dup = await pool.query<{ title: string }>(
      `SELECT d.title FROM document_versions v JOIN documents d ON d.id = v.document_id
        WHERE v.user_id = $1 AND v.sha256 = $2 AND (v.status = 'processing' OR v.id = d.current_version_id)
        LIMIT 1`,
      [userId, sha256]
    );
    if (dup.rows[0]) {
      res.status(409).json({ error: `You’ve already uploaded this file as “${dup.rows[0].title}”.` });
      return;
    }

    const created = await withTransaction(async (c) => {
      let documentId: string;
      let title: string;
      if (existingId) {
        const r = await c.query<{ title: string }>(
          "SELECT title FROM documents WHERE id = $1 AND user_id = $2 FOR UPDATE",
          [existingId, userId]
        );
        if (!r.rows[0]) return null;
        documentId = existingId;
        title = r.rows[0].title;
      } else {
        title = titleFrom(filename);
        const r = await c.query<{ id: string }>(
          "INSERT INTO documents (user_id, title) VALUES ($1, $2) RETURNING id",
          [userId, title]
        );
        documentId = r.rows[0]!.id;
      }
      const v = await c.query<{ id: string; version: number }>(
        `INSERT INTO document_versions (document_id, user_id, version, filename, mime_type, size_bytes, sha256)
         VALUES ($1, $2, (SELECT COALESCE(MAX(version), 0) + 1 FROM document_versions WHERE document_id = $1), $3, $4, $5, $6)
         RETURNING id, version`,
        [documentId, userId, filename, MIME[kind], file.size, sha256]
      );
      return { documentId, title, versionId: v.rows[0]!.id, version: v.rows[0]!.version };
    });
    if (!created) {
      res.status(404).json({ error: "Document not found." });
      return;
    }

    enqueue(() => processVersion({ ...created, userId, kind, buffer: file.buffer }));
    res.status(202).json({ document: { id: created.documentId, title: created.title, version: created.version } });
  })
);

type DocumentRow = {
  id: string;
  title: string;
  updated_at: Date;
  current_version: number | null;
  page_count: number | null;
  mime_type: string | null;
  chunk_count: number;
  warnings: string[] | null;
  latest_version: number;
  latest_status: "processing" | "ready" | "failed" | "superseded";
  latest_error: string | null;
  latest_stage: "reading" | "indexing" | null;
  latest_done: number | null;
  latest_total: number | null;
};

documentsRouter.get(
  "/",
  ah(async (req, res) => {
    const { rows } = await pool.query<DocumentRow>(
      `SELECT d.id, d.title, d.updated_at,
              cv.version AS current_version, cv.page_count, cv.mime_type, cv.warnings,
              (SELECT count(*) FROM chunks c WHERE c.version_id = d.current_version_id)::int AS chunk_count,
              lv.version AS latest_version, lv.status AS latest_status, lv.error AS latest_error,
              lv.progress_stage AS latest_stage, lv.progress_done AS latest_done, lv.progress_total AS latest_total
         FROM documents d
         LEFT JOIN document_versions cv ON cv.id = d.current_version_id
         JOIN LATERAL (
           SELECT version, status, error, progress_stage, progress_done, progress_total FROM document_versions v
            WHERE v.document_id = d.id ORDER BY version DESC LIMIT 1
         ) lv ON true
        WHERE d.user_id = $1
        ORDER BY d.updated_at DESC`,
      [userIdOf(req)]
    );
    res.json({
      maxUploadMb: env.MAX_UPLOAD_MB,
      documents: rows.map((r) => ({
        id: r.id,
        title: r.title,
        updatedAt: r.updated_at,
        currentVersion: r.current_version,
        pageCount: r.page_count,
        mimeType: r.mime_type,
        chunkCount: r.chunk_count,
        warnings: r.warnings ?? [],
        latestVersion: r.latest_version,
        latestStatus: r.latest_status,
        latestError: r.latest_error,
        latestStage: r.latest_stage,
        latestDone: r.latest_done,
        latestTotal: r.latest_total,
      })),
    });
  })
);

/** What the app actually extracted from the current version: lets users check its reading. */
documentsRouter.get(
  "/:id/content",
  ah(async (req, res) => {
    const userId = userIdOf(req);
    const id = uuid.safeParse(req.params.id);
    if (!id.success) {
      res.status(404).json({ error: "Document not found." });
      return;
    }
    const doc = await pool.query<{ title: string; version: number | null; filename: string | null; page_count: number | null; warnings: string[] | null; current_version_id: string | null }>(
      `SELECT d.title, d.current_version_id, cv.version, cv.filename, cv.page_count, cv.warnings
         FROM documents d LEFT JOIN document_versions cv ON cv.id = d.current_version_id
        WHERE d.id = $1 AND d.user_id = $2`,
      [id.data, userId]
    );
    const d = doc.rows[0];
    if (!d) {
      res.status(404).json({ error: "Document not found." });
      return;
    }
    const chunks = d.current_version_id
      ? (
          await pool.query(
            `SELECT chunk_index AS index, heading, page_start AS "pageStart", page_end AS "pageEnd", content, extraction
               FROM chunks WHERE version_id = $1 AND user_id = $2 ORDER BY chunk_index`,
            [d.current_version_id, userId]
          )
        ).rows
      : [];
    res.json({
      document: { id: id.data, title: d.title, version: d.version, filename: d.filename, pageCount: d.page_count, warnings: d.warnings ?? [] },
      chunks,
    });
  })
);

/**
 * Real deletion. In one transaction:
 *  1. answers that cited this document are blanked (their text is removed, not just hidden),
 *  2. the document is deleted; foreign keys remove its versions, chunks and citations.
 * The original file was never stored, so there is nothing else to remove.
 */
documentsRouter.delete(
  "/:id",
  ah(async (req, res) => {
    const userId = userIdOf(req);
    const id = uuid.safeParse(req.params.id);
    if (!id.success) {
      res.status(404).json({ error: "Document not found." });
      return;
    }
    const deleted = await withTransaction(async (c) => {
      const owned = await c.query("SELECT 1 FROM documents WHERE id = $1 AND user_id = $2 FOR UPDATE", [id.data, userId]);
      if (!owned.rowCount) return false;
      await c.query(
        `UPDATE messages SET redacted = true, content = ''
          WHERE user_id = $2 AND id IN (SELECT message_id FROM message_citations WHERE document_id = $1)`,
        [id.data, userId]
      );
      await c.query("DELETE FROM documents WHERE id = $1 AND user_id = $2", [id.data, userId]);
      return true;
    });
    if (!deleted) {
      res.status(404).json({ error: "Document not found." });
      return;
    }
    res.status(204).end();
  })
);
