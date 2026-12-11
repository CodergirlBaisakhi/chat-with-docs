import { Router } from "express";
import rateLimit from "express-rate-limit";
import { z } from "zod";
import { AiError } from "../ai/gemini.js";
import { pool, withTransaction } from "../db/pool.js";
import { ah } from "../http/async.js";
import { requireAuth, userIdOf } from "../auth/middleware.js";
import { answerQuestion, standaloneQuestion } from "../chat/answer.js";
import { retrieve } from "../chat/retrieval.js";

export const chatRouter = Router();
chatRouter.use(requireAuth);

const uuid = z.string().uuid();

const askLimiter = rateLimit({
  windowMs: 60 * 1000,
  limit: 20,
  keyGenerator: (req) => req.auth?.userId ?? "anonymous",
  standardHeaders: "draft-7",
  legacyHeaders: false,
  message: { error: "You’re asking questions very quickly. Wait a moment and try again." },
});

type CitationRow = {
  message_id: string; marker: number; quote: string | null; document_id: string; title: string;
  page_start: number | null; page_end: number | null; heading: string | null; content: string; extraction: string;
};

function citationDto(r: CitationRow) {
  return {
    marker: r.marker, quote: r.quote, documentId: r.document_id, documentTitle: r.title,
    pageStart: r.page_start, pageEnd: r.page_end, heading: r.heading, content: r.content, extraction: r.extraction,
  };
}

async function loadMessages(conversationId: string, userId: string) {
  const messages = (
    await pool.query<{ id: string; role: string; content: string; status: string | null; redacted: boolean; stale: boolean; created_at: Date }>(
      `SELECT id, role, content, status, redacted, stale, created_at FROM messages
        WHERE conversation_id = $1 AND user_id = $2 ORDER BY created_at, id`,
      [conversationId, userId]
    )
  ).rows;
  const citations = (
    await pool.query<CitationRow>(
      `SELECT mc.message_id, mc.marker, mc.quote, d.id AS document_id, d.title,
              c.page_start, c.page_end, c.heading, c.content, c.extraction
         FROM message_citations mc
         JOIN messages m ON m.id = mc.message_id
         JOIN chunks c ON c.id = mc.chunk_id
         JOIN documents d ON d.id = mc.document_id
        WHERE m.conversation_id = $1 AND m.user_id = $2 AND c.user_id = $2
        ORDER BY mc.marker`,
      [conversationId, userId]
    )
  ).rows;
  return messages.map((m) => ({
    id: m.id, role: m.role, content: m.redacted ? "" : m.content, status: m.status, redacted: m.redacted, stale: m.stale,
    createdAt: m.created_at, citations: citations.filter((c) => c.message_id === m.id).map(citationDto),
  }));
}

chatRouter.get(
  "/conversations",
  ah(async (req, res) => {
    const { rows } = await pool.query(
      `SELECT id, title, updated_at AS "updatedAt" FROM conversations
        WHERE user_id = $1 ORDER BY updated_at DESC LIMIT 100`,
      [userIdOf(req)]
    );
    res.json({ conversations: rows });
  })
);

chatRouter.get(
  "/conversations/:id",
  ah(async (req, res) => {
    const userId = userIdOf(req);
    const id = uuid.safeParse(req.params.id);
    const conv = id.success
      ? (await pool.query<{ id: string; title: string }>("SELECT id, title FROM conversations WHERE id = $1 AND user_id = $2", [id.data, userId])).rows[0]
      : undefined;
    if (!conv) {
      res.status(404).json({ error: "Chat not found." });
      return;
    }
    res.json({ conversation: conv, messages: await loadMessages(conv.id, userId) });
  })
);

chatRouter.delete(
  "/conversations/:id",
  ah(async (req, res) => {
    const id = uuid.safeParse(req.params.id);
    if (id.success) {
      await pool.query("DELETE FROM conversations WHERE id = $1 AND user_id = $2", [id.data, userIdOf(req)]);
    }
    res.status(204).end();
  })
);

const askSchema = z.object({
  question: z.string().trim().min(1).max(2000),
  conversationId: uuid.optional(),
  documentIds: z.array(uuid).max(100).optional(),
});

chatRouter.post(
  "/chat",
  askLimiter,
  ah(async (req, res) => {
    const userId = userIdOf(req);
    const parsed = askSchema.safeParse(req.body);
    if (!parsed.success) {
      res.status(400).json({ error: "Type a question (up to 2,000 characters)." });
      return;
    }
    const { question, conversationId, documentIds } = parsed.data;

    let history: { role: "user" | "assistant"; text: string }[] = [];
    if (conversationId) {
      const owned = await pool.query("SELECT 1 FROM conversations WHERE id = $1 AND user_id = $2", [conversationId, userId]);
      if (!owned.rowCount) {
        res.status(404).json({ error: "Chat not found." });
        return;
      }
      history = (
        await pool.query<{ role: "user" | "assistant"; content: string }>(
          `SELECT role, content FROM messages
            WHERE conversation_id = $1 AND user_id = $2 AND NOT redacted
            ORDER BY created_at DESC, id DESC LIMIT 6`,
          [conversationId, userId]
        )
      ).rows.reverse().map((m) => ({ role: m.role, text: m.content }));
    }

    let result;
    try {
      const standalone = await standaloneQuestion(history, question);
      // Search with the user's own words as well as the rewrite: a cut-off or drifting rewrite must not lose the real question.
      const searchQuery = standalone === question ? question : `${question}\n${standalone}`;
      const passages = await retrieve(userId, searchQuery, documentIds);
      result = await answerQuestion(standalone, passages);
    } catch (err) {
      const busy = err instanceof AiError && err.status === 429;
      const overloaded = err instanceof AiError && err.status >= 500;
      const badKey = err instanceof AiError && [401, 403].includes(err.status);
      console.error("answer failed:", err instanceof AiError ? err.message : err instanceof Error ? err.name : "unknown");
      res.status(busy ? 429 : 502).json({
        error: busy
          ? "The AI service’s rate limit was reached. Wait a minute and ask again."
          : overloaded
            ? "The AI service is busy right now. Wait a few seconds and ask again."
            : badKey
            ? "The AI service didn’t accept this server’s API key. The site owner needs to check GEMINI_API_KEY."
            : "Couldn’t get an answer right now. Please try again.",
      });
      return;
    }

    // Save the exchange only once an answer exists, so a failure leaves nothing half-written.
    let saved: { id: string; title: string };
    try {
      saved = await withTransaction(async (c) => {
      let convId = conversationId;
      let title: string;
      if (!convId) {
        title = question.length > 70 ? `${question.slice(0, 67).trimEnd()}…` : question;
        convId = (await c.query<{ id: string }>("INSERT INTO conversations (user_id, title) VALUES ($1, $2) RETURNING id", [userId, title])).rows[0]!.id;
      } else {
        title = (await c.query<{ title: string }>("UPDATE conversations SET updated_at = now() WHERE id = $1 RETURNING title", [convId])).rows[0]!.title;
      }
      // clock_timestamp() so the question always sorts before its answer.
      await c.query(
        `INSERT INTO messages (conversation_id, user_id, role, content, created_at) VALUES ($1, $2, 'user', $3, clock_timestamp())`,
        [convId, userId, question]
      );
      const assistantId = (
        await c.query<{ id: string }>(
          `INSERT INTO messages (conversation_id, user_id, role, content, status, created_at)
           VALUES ($1, $2, 'assistant', $3, $4, clock_timestamp()) RETURNING id`,
          [convId, userId, result.answer, result.status]
        )
      ).rows[0]!.id;
      for (const cit of result.citations) {
        await c.query(
          `INSERT INTO message_citations (message_id, chunk_id, document_id, marker, quote) VALUES ($1, $2, $3, $4, $5)`,
          [assistantId, cit.passage.chunkId, cit.passage.documentId, cit.marker, cit.quote]
        );
      }
      return { id: convId, title };
      });
    } catch (err) {
      // A cited document was deleted or replaced while the answer was being written.
      if ((err as { code?: string }).code === "23503") {
        res.status(409).json({ error: "A document changed while I was answering. Please ask again." });
        return;
      }
      throw err;
    }

    res.json({ conversation: saved, messages: (await loadMessages(saved.id, userId)).slice(-2) });
  })
);
