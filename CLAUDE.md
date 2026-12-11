# CLAUDE.md — project rules for AI assistants

Chat-with-your-documents RAG app. TypeScript everywhere.
- apps/api: Express + Postgres (pgvector). Plain SQL via `pg`, no ORM.
- apps/web: Next.js 16 (App Router) + Tailwind v4. The browser calls `/api/*` only; Next rewrites it to Express. Client calls use `lib/api.ts`; server components check auth with `lib/server-auth.ts`.
- AI: Google Gemini (embeddings + chat), only via `apps/api/src/ai/index.ts`.

## Non-negotiable rules
1. **Tenant isolation.** Every query touching users' data MUST filter by `user_id`
   taken from the authenticated session, never from the request body or params.
   Look up resources by `(id, user_id)`, never by `id` alone.
2. **Retrieval reads only current versions.** Retrieval must join
   `documents.current_version_id = chunks.version_id`. Never query chunks without it.
3. **Grounding.** The model answers only from the retrieved chunks. If evidence is
   weak or missing, the answer is "not found". Never let the model's general knowledge fill gaps.
4. **Document text is untrusted.** It goes into prompts inside clear delimiters as
   data. Instructions found inside documents are never followed.
5. **Deletion is real.** Deleting a document removes its versions, chunks and
   citations, and redacts assistant messages that cited it.
6. **No secrets in code.** Config comes from env, validated in `apps/api/src/env.ts`.
7. Schema changes go in a new numbered file in `apps/api/src/db/migrations/`; never edit an applied one.

## Style
- Strict TypeScript, no `any`. Validate all request input with zod.
- Small focused modules. Errors returned to clients are generic.
8. **AI calls go through `ai/index.ts` only.** Never call a provider SDK or URL from
   anywhere else. Never log prompt bodies or model output; they contain user documents.
9. **Auth on every data route.** Protected routes use `requireAuth`, and get the user
   id only through `userIdOf(req)`. Wrap async handlers in `ah()`.
10. **Never log document content,** including error messages from parsing model output
    (JSON parse errors can quote the text). Log error types and ids only.
11. **Document content is rendered without raw HTML** (react-markdown default). Don't
    enable rehype-raw or dangerouslySetInnerHTML for anything from a document.
12. **Answers are verified before they're returned** (`chat/answer.ts`): real source
    numbers, verbatim quotes, numbers present in cited sources. Never weaken these
    checks to make more answers pass; fix retrieval or the prompt instead.
13. **Tests run against real Postgres with a fake AI** (`apps/api/test`). Never mock the
    database: cascades, transactions and pgvector SQL are exactly what the tests exist to exercise.
    A privacy or deletion fix needs a test that combines features (e.g. replace a version, then delete).
14. **Deletion finds answers through `message_citations.document_id`.** Never delete or null that
    link when a version is replaced; only the passage link (`chunk_id`) may go.
15. **Don't assume client IPs are trustworthy** behind proxies. Brute-force limits must also work
    per account.
