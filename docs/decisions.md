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

## Step 2: Authentication
- **Own email + password auth, no third-party auth provider.** Fewer moving parts
  and no extra service seeing user data. Trade-off: no OAuth, no password reset yet.
- **scrypt (built into Node) for passwords.** Memory-hard and needs no native
  package, so it installs cleanly on every platform.
- **Server-side sessions, not JWTs.** Logout and account deletion take effect
  immediately. The database stores only an HMAC of each token, so a leaked
  sessions table can't be turned into working cookies.
- **Cookie: httpOnly, SameSite=Lax, Secure in production.** JavaScript can't read it,
  and it isn't sent on cross-site POSTs, which blocks CSRF on state-changing routes.
  In production the frontend will proxy `/api` to the backend so the cookie is
  first-party.
- **No account enumeration on login:** one generic error, and a dummy hash check
  when the email doesn't exist so timing is the same. Signup does say "email already
  exists"; accepted for usability.
- **Delete account** (password-confirmed) removes everything the user owns through
  foreign-key cascades. "When I delete something, it's gone" applies to accounts too.
- **Rate limiting** on signup, login and account deletion.

## Step 3: Frontend shell (built before ingestion)
- **Built the UI before ingestion** so every later feature can be tested in the
  browser like a real user would, instead of through curl.
- **Next proxies `/api/*` to Express.** The browser only ever talks to one origin, so
  the session cookie is first-party (no third-party cookie problems in production)
  and CORS is irrelevant for normal use.
- **Auth is checked on the server** in the `(app)` layout before any page renders,
  so signed-out users never see a flash of a private page.
- **Account deletion in the UI** with password and typed confirmation.
- **Design:** cool "office paper" palette, Public Sans for the interface and Newsreader
  (a serif) for any text quoted from a document, so quoted text always looks different
  from the app's own words. A highlighter yellow marks the exact passage an answer
  came from. The sign-in page shows this instead of describing it.
- **Fonts self-hosted via npm (Fontsource),** not fetched from Google at build time:
  builds work offline and in Docker, and no third party sees our users' page loads.
- **Dependencies pinned to exact versions** at least two weeks old, to reduce
  supply-chain risk from freshly published releases.

## Step 4: Upload and processing (ingestion)
- **Originals are never stored.** Files are held in memory, processed and discarded;
  only extracted text and embeddings are kept. Less to leak, less to delete.
  Trade-off: re-processing (e.g. with a better parser later) needs a re-upload, and
  a server restart mid-processing fails that upload (the user is told to re-upload).
- **PDFs: AI reading, checked against the file's own text.** Gemini transcribes pages
  4 at a time into Markdown, recovering tables, headings and scanned pages. Each page
  is then checked against the PDF's text layer: every number Gemini wrote must exist
  in the file (zero tolerance), and it must keep at least 85% of the words. If not,
  that page uses the plain text layer instead (faithful, but table layout lost).
  A transcription error can't put a number into the index that isn't in the file.
- **Scanned pages** (no text layer) can only be read by AI and can't be checked. Their
  chunks are labelled `vision_unverified`, and the UI says so.
- **Word files:** converted via HTML to Markdown so tables survive. The first row of
  each table becomes its header (Word rarely marks one).
- **Structure-aware chunking** (~500 tokens): splits at headings, never mid-table-row,
  repeats a table's header row in every chunk of it (including across pages), and
  records the heading trail and page range of each chunk. Embeddings include the
  document title and section, so a chunk is findable by where it sits, not just its words.
- **File type from the bytes,** not the extension or the browser's claim.
- **Exact duplicates rejected** (same SHA-256 as a live version): "You've already
  uploaded this file as X".
- **Versions swap atomically.** New chunks are inserted, the old version's chunks
  deleted, and `current_version_id` updated in one transaction. If an older upload
  finishes after a newer one, it is discarded, not made live.
- **While a new version is processing, the old one still answers**, and the UI says so
  plainly. Alternative considered: block answers from that document until the new
  version is ready. Rejected because a failed upload would leave the user with nothing.
- **"View extracted text" page** per document: users can see exactly what the app read.
  Addresses "documents written by other people, I don't know what's in them" and
  makes extraction mistakes visible instead of silent.
- **In-process queue (2 at a time),** no Redis. Fine for one server; noted as a
  scaling limit.
- **Next's proxy truncates bodies over 10 MB by default.** Found by testing a 20 MB
  upload through it; raised to 26 MB (just above the API's 25 MB limit).

## Step 5: Chat (retrieval + grounded answers)
- **Hybrid search, fused with reciprocal rank fusion.** Vector search finds meaning
  ("how long before I can quit"); full-text search finds exact terms (clause numbers,
  product codes, names) that embeddings often miss. Keywords use OR semantics so a
  natural-language question still matches.
- **Retrieval joins on `documents.current_version_id`,** so superseded versions are
  structurally unreachable, not just filtered out. Every query is scoped by `user_id`
  on both chunks and documents.
- **Follow-ups are rewritten into standalone questions** before searching. Earlier
  answers are never given to the model as sources, so a past mistake can't be
  repeated back as fact.
- **The model only sees numbered passages,** wrapped in tags it can't close from
  inside a document, with instructions to ignore any instructions in them.
- **Every answer is verified on the server before it's shown:**
  - citation numbers must point at real passages (others are removed; the rest
    are renumbered 1..n);
  - each quote must appear verbatim in its passage (allowing "..." elisions);
  - at least one cited source must have a verified quote;
  - every number in the answer must appear in the sources it cites.
  If any of these fail, the user sees "I couldn't find this in your documents"
  instead. Found by testing with a fake model response: without the last two rules,
  an answer saying "Sixty days [1]" survived while source 1 said thirty.
- **Three outcomes, shown differently:** answered, partly answered (labelled), and not
  found (a distinct card, never dressed up as an answer).
- **Not streamed.** The answer is checked before it's shown; streaming would
  display text that might then be withdrawn. Trade-off: a few seconds of waiting,
  covered by a clear "searching and checking sources" state.
- **Search scope picker:** ask across all documents or only selected ones.
- **Sources panel:** the verified quote highlighted in the document's serif type,
  page and section, the full passage, and a warning for scanned-page passages.
- **Known tuning risk:** the minimum similarity (0.3) and top-8 passage limit were
  chosen by judgment, not measured. Broad questions ("summarize everything") are
  answered from the 8 best passages only, and will often be "partly answered".

## Step 6: Delete, versions, tests, deployment
- **Deleting a document blanks answers, not just hides them.** The assistant message's text
  is set to empty in the database (`redacted = true, content = ''`), in the same transaction
  that deletes the document. Foreign keys remove versions, chunks and citations.
- **A citation outlives its passage.** Found by a test on real Postgres: replacing a
  version deleted the old passages and, through `ON DELETE CASCADE`, the links from old
  answers to them; deleting the document afterwards then couldn't find those answers, and
  their text survived. Citations are now `ON DELETE SET NULL` on the passage and stay tied
  to the document (migration 006); old quotes are cleared at replacement.
- **Answers from a replaced version are kept but labelled** ("Based on an earlier version"),
  not deleted: the user may still want what they were told, but must not mistake it for current.
- **Tests run the real server on real Postgres with a fake AI.** Free, offline, no keys, and
  they exercise the actual SQL (pgvector, full-text, cascades, transactions), which mocks would not.
  They test guarantees, not answer quality; that needs real documents (docs/test-questions.md).
- **Mutation check on the isolation test.** Removing one of search's two per-user filters did
  not fail the test (the second filter held: defence in depth). Removing both did. The test bites.
- **One container, one URL.** The Next app is public and forwards `/api/*` to Express on
  localhost. First-party cookies, no CORS, one free service instead of two.
- **Client IPs can't be trusted through two proxies.** Next's proxy forwards no
  `X-Forwarded-For`, and Render's behaviour isn't documented. So: a per-account login limit
  (independent of IPs), a generous per-IP limit as a coarse brake, and `TRUST_PROXY_HOPS`
  configurable. Trade-off: someone can lock a known email out for 15 minutes.
- **Small-host settings:** `INGEST_CONCURRENCY`, `MAX_UPLOAD_MB`, heap caps per process.
- **Migrations run on every start,** so a fresh deploy or `docker compose up` needs no manual step.
- **The UI discloses that text is sent to Gemini.** True in every configuration.

## Step 7: One screen instead of three pages
- **Documents and chat are one workspace.** Documents (add, status, new version, delete) live in a
  left panel above past chats; the conversation fills the middle; sources open on the right. Nobody
  has to leave the conversation to add or fix a document, and a deleted document's answers are
  refreshed in the open chat straight away.
- **The Account page is gone, but account deletion is not.** It moved into the menu under the
  user's initial (Sign out, Delete account), behind a confirmation with the password. The brief's
  "when I delete something it's gone" has to be reachable.
- **First-run flow:** with no documents, the middle of the screen is the upload area; once a
  document is being read, the chat tells the user they can ask as soon as it's ready.
- Old `/documents` and `/account` links redirect to the workspace.

## Step 8: Surviving an overloaded AI service
- **Found in use:** Gemini returned 503 "high demand" and the user saw a generic failure.
- **Fix:** after one quick retry the chat client switches to a backup model
  (`GEMINI_FALLBACK_MODEL`, default `gemini-flash-latest`; the primary is Flash-Lite because its free daily quota is far larger), also for rate limits (429),
  since limits are per model. Errors a different model wouldn't fix (bad key) don't fall back.
  Answers from the backup go through the same server-side verification, so a weaker model can
  produce more "not found", not more wrong answers.
- Users now see "The AI service is busy right now" instead of a generic message.

## Step 9: Visible progress while a document is read
- **Real progress, not a spinner.** The server records its stage (reading pages X of N, building the
  index) on the document version; the UI polls it. Progress is best-effort and cosmetic: a failed
  progress update never fails an upload.
- **New documents are shown in the main area while they're read,** with a progress bar, and move to the
  left panel when ready (a green "ready" card confirms it for a few seconds). Failures show a card with
  the reason until dismissed. New versions of existing documents keep their row in the panel and also
  get a card that says which version still answers.
- An "Uploading…" card appears immediately, before the server starts reading.
