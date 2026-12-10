# Decision log (feeds the README)

## Step 1: Foundation
- **Postgres + pgvector, no separate vector DB.** One store means user scoping,
  versioning and deletion are ordinary transactions and foreign keys. Deleting a
  document cascades everywhere; there's no second system to keep in sync.
- **Plain SQL, no ORM.** The `user_id` filter is visible in every query, which
  makes isolation easy to review.
- **Document vs. version.** `documents.current_version_id` is the single source
  of truth for what retrieval may read. A new version takes over in one step
  once it's fully processed. Chunks of superseded versions are deleted.
- **`user_id` on every chunk.** Redundant, but retrieval can filter by user
  without a join, so isolation doesn't depend on the join being written correctly.
- **Hybrid search ready.** A generated `tsvector` column sits next to the
  embedding, so exact terms (clause numbers, names) still match.
- **Sessions are stored server-side as hashed tokens,** so logout and expiry take
  effect immediately (JWTs can't be revoked).

## Step 1b: AI provider
- **Gemini for embeddings and chat (one key, free tier for development).**
  gemini-embedding-001 at 1536 dims fits the existing schema with no change.
  Gemini can also read PDF pages directly, which we'll use for table-heavy pages.
- **Risk, stated openly:** on Gemini's free tier, Google may use submitted content
  (and human reviewers may read it) to improve its products. That conflicts with
  "my documents are private." Production must use a paid key; the README says so.
- **Provider interface.** All AI calls go through `ai/index.ts`
  (`EmbeddingProvider`, `ChatProvider`), so switching provider is a one-file change.
- **Separate document and query embeddings** (`RETRIEVAL_DOCUMENT` vs `RETRIEVAL_QUERY`),
  which Gemini supports and which improves retrieval.
- **Backoff on 429/5xx,** because free-tier rate limits are low and large PDFs
  mean many embedding calls.
- **Never log prompt bodies.** They contain user documents.
