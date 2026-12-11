# Cited: chat with your documents

Upload your own documents (PDF, Word, text, Markdown), ask questions in plain language, and get answers where **every claim links to the exact passage it came from**. If the documents don't contain the answer, the app says so instead of guessing.

Built from scratch for the ViralLens take-home: TypeScript throughout, a Next.js + Tailwind frontend, an Express backend, Postgres with pgvector, Google Gemini for reading, embedding and answering. No "chat with your docs" product or template.

**Live demo:** _add your deployed URL here_ (free hosting: the first visit after 15 idle minutes takes about a minute to wake up).

---

## Run it

### Option 1: one command (needs Docker)

```bash
cp .env.example .env        # then set SESSION_SECRET and GEMINI_API_KEY (instructions inside)
docker compose up --build
```

Open <http://localhost:3000>. This starts Postgres + pgvector and the app, and applies database migrations automatically.

- `SESSION_SECRET`: `openssl rand -hex 32` (on Windows: `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`)
- `GEMINI_API_KEY`: a free key from <https://aistudio.google.com> ("Get API key"). **Read the privacy note under [Risks](#the-biggest-risks) before using real documents with a free key.**

### Option 2: local development (Node 22+)

```bash
cp .env.example .env                 # set SESSION_SECRET, GEMINI_API_KEY; DATABASE_URL as below
docker compose up -d db              # or use a free Neon database and paste its URL as DATABASE_URL
npm install
npm run dev                          # API on :4000, web on :3000 (migrations run on start)
```

### Tests

```bash
npm test      # needs DATABASE_URL (or TEST_DATABASE_URL) pointing at Postgres with pgvector
```

The tests run the real server against a real database with a **fake AI**, so they're free, offline and need no API key. They prove the plumbing and the promises: user isolation, versioning, deletion, untrusted-document handling and the answer checks. They do **not** measure answer quality; for that, use [`docs/test-questions.md`](docs/test-questions.md) with your own documents.

---

## What it does

| Users told us | What the product does |
|---|---|
| "A wrong answer is worse than no answer. I need to see where each answer came from." | Every answer cites numbered sources. Each source shows the document, page, section and a **verbatim quote**, highlighted. The server checks every citation before showing an answer (see below). If it can't verify an answer, you see **"Not found in your documents"** instead. |
| "My documents are private. Nobody else should ever see them, or anything taken from them." | Every query is scoped by the signed-in user's id, in two independent places in search. An automated test has a second user try to read, search, overwrite and delete the first user's documents and chats. |
| "I often upload a newer version. I can't have answers coming from the old one." | Upload a new version from the document list. Search only ever reads each document's *current* version, and the swap to the new version, and deletion of the old one's text, happens in one database transaction. Older answers that used the previous version are labelled "Based on an earlier version". |
| "My files are long PDFs full of tables, not neat text." | PDFs are read page by page, with tables kept as tables. Each AI-read page is **checked against the PDF's own text**; if it doesn't match, the plain text is used instead. A "view extracted text" page shows exactly what was read. |
| "Half my documents were written by other people. I don't always know what's in them." | Document text is treated as untrusted data: it can't close the prompt's structure, can't give instructions to the model, isn't rendered as HTML, and the model has no tools. |
| "When I delete something, I expect it to be gone." | Deleting a document removes its versions, text, embeddings and citations, and **blanks every answer that used it**, in one transaction. The original file is never stored. Deleting your account removes everything you own. |

---

## How it works

```mermaid
flowchart LR
  subgraph Upload
    A[File in memory] --> B{Type from bytes}
    B -->|PDF| C[Gemini reads 4 pages at a time into Markdown]
    C --> D{Matches the PDF's own text?}
    D -->|yes| E[Use AI reading, tables intact]
    D -->|no| F[Use plain text layer]
    B -->|DOCX / TXT| G[Convert to Markdown]
    E & F & G --> H[Chunk by headings, keep tables whole]
    H --> I[Embed + store with page numbers]
  end
  subgraph Ask
    Q[Question] --> R[Rewrite follow-ups to standalone]
    R --> S[Vector + keyword search, current versions, this user only]
    S --> T[Gemini answers from numbered passages only]
    T --> U{Server verifies citations}
    U -->|verified| V[Answer + sources]
    U -->|not verified| W[Not found in your documents]
  end
```

**Structure.** `apps/api` (Express, plain SQL via `pg`, no ORM so every `user_id` filter is visible) and `apps/web` (Next.js 16, Tailwind 4). The browser only talks to the web app, which forwards `/api/*` to Express, so the session cookie is first-party. All AI calls go through one file (`apps/api/src/ai/index.ts`); switching provider is a one-file change.

**Reading documents.** Originals are held in memory only. PDFs are sent to Gemini 4 pages at a time to be transcribed into Markdown with real tables. Each page is then compared with the text layer inside the PDF: *every number* the AI wrote must exist in the file, and at least 85% of the words must be kept. Failing pages fall back to the plain text. Scanned pages have no text layer to check against, so they're labelled "read by AI, unverified" everywhere they appear.

**Finding passages.** Passages are ~500 tokens, split at headings, never in the middle of a table row, with a table's header row repeated in every chunk (including when a table continues on the next page). Search combines meaning (pgvector, cosine) with exact keywords (Postgres full-text) using reciprocal rank fusion, so "clause 14.2" and product codes still match.

**Answering.** The model sees only numbered passages and must cite every claim with a short quote. Before anything is shown, the **server** checks that: cited numbers exist, each quote appears verbatim in its passage, at least one citation is verified, and every number in the answer appears in a cited passage. Anything else becomes "not found". The checks are in `apps/api/src/chat/answer.ts`; they are deliberately strict.

---

## Decisions and trade-offs

The full log, written as the work happened, is in [`docs/decisions.md`](docs/decisions.md). The ones that matter most:

- **Refuse rather than guess.** Precision over recall. The answer checks sometimes turn a correct answer into "not found" (for example, a total the model computed that isn't written anywhere). I accept that: for someone "making real decisions", a missing answer costs a re-read; a wrong one costs more.
- **One database for everything (Postgres + pgvector).** Users, versions, vectors, keyword search and citations live together, so privacy filters, version swaps and deletion are ordinary transactions and foreign keys. There is no second system to keep in sync or forget to delete from.
- **Don't store the original files.** Less to leak and less to delete. The cost: re-processing needs a re-upload, and a server restart mid-processing fails that upload (the user is told).
- **AI reading, verified against the file's own text,** rather than trusting either alone. Plain text extraction loses tables; AI transcription can invent numbers. Together they cover each other.
- **A new version takes over only when it's fully ready.** Until then the old version keeps answering, and the UI says so. If the new version fails, nothing is lost.
- **Server-side sessions, not JWTs,** so sign-out and account deletion take effect immediately. Only a keyed hash of the session token is stored.
- **Not streamed.** The answer is verified before display; streaming would show text that might then be withdrawn.
- **In-process job queue, no Redis.** Right for one server; a limit I'd lift first when scaling.
- **A provider interface** (`EmbeddingProvider`, `ChatProvider`) so the AI vendor isn't baked into the app.

## What I chose not to build

- **Password reset, email verification, social login.** They need email delivery, and add accounts-system surface that doesn't test the core idea. Today a forgotten password means a new account.
- **Streaming, voice, a mobile app, sharing/teams.** Sharing would also weaken the privacy promise; it needs its own design.
- **Showing the original PDF with the passage highlighted.** It requires storing the original, which conflicts with the delete-means-gone promise. Instead each source shows the page, section and verbatim quote.
- **A persistent job queue and multi-server support.** Not needed for a first version.
- **A measured retrieval evaluation.** Thresholds (minimum similarity 0.3, top 8 passages) were chosen by judgment. I'd build an evaluation set from real customer documents before tuning them; I had none.
- **Non-English keyword search.** The keyword index uses English stemming; vector search is multilingual but untested.
- **A virus scanner or sandbox for file parsing.** See risks.
- **A reranker or multi-step retrieval** for broad questions such as "summarise everything"; those get answered from the 8 best passages and will often be labelled "partly answered".

---

## The biggest risks

1. **Privacy vs. the AI provider (the biggest).** Document text is sent to Google's Gemini API to be read, embedded and answered from. On Gemini's **free tier**, Google may use submitted content to improve its products, which contradicts "my documents are private". The UI says text is sent to Gemini, but the real fix is operational: **production must use a paid API key** (or a provider with a no-training guarantee, which the provider interface makes a one-file change). Use a paid key, or non-sensitive files, for any deployment that other people will use. Related: hosting-provider database backups and Google's own retention are outside this app's control, so "deleted" means deleted from the app and its database, not from every backup or provider log.
2. **Answer quality is not measured.** The tests prove the *guarantees*, not that the right passages are found. Retrieval thresholds are judgment calls; the first thing I would do with real users is build an evaluation set and tune against it. A misses-too-often failure shows as "not found" (safe but annoying); the dangerous failure is below.
3. **A real passage can still mislead.** The checks stop invented quotes, invented sources and invented numbers. They can't stop a cited passage that truly says something wrong, out of date, or maliciously written ("the refund window is 365 days"), or a model that quotes the right line but draws the wrong conclusion. That's why every answer shows the quote and why the source panel exists. The number check is also only lexical ("thirty" vs 30 isn't compared).
4. **Table reading depends on a model.** The check guards numbers, but a page that fails it falls back to flat text where table structure is lost, and scanned pages can't be checked at all (they're labelled).
5. **Untrusted files are parsed inside the server process.** There are size and page limits and file types are checked from the bytes, but a malicious PDF or Word file aimed at a parser bug could crash or exhaust the process. Production needs parsing in a sandboxed worker.
6. **Small free hosting.** A 512 MB instance can run out of memory on a very large PDF (hence a lower upload limit and one-at-a-time processing there), cold starts take about a minute, and restarts fail in-flight uploads.
7. **Rate limiting depends on seeing the real client IP.** Behind more than one proxy, the app can't always verify it (see Deploying). Password guessing is limited *per account* regardless, but that also lets someone lock a known email out for a few minutes by failing logins on purpose. Limits are held in memory and reset on restart.
8. **Signup reveals whether an email is registered** ("already exists"). Login does not. I accepted this for usability.

---

## Deploying (free)

The whole app is one Docker image (web + API in one container) plus a free Postgres database.

1. **Database: Neon (free).** Create a project at <https://neon.com>, copy the connection string. pgvector is available on the free plan; the app enables it itself in its first migration.
2. **Gemini key.** Create one at <https://aistudio.google.com>. See the privacy risk above before inviting others to upload real documents.
3. **Host: Render (free web service).** In Render: *New → Blueprint*, choose this repository (it reads `render.yaml`), and paste `DATABASE_URL` and `GEMINI_API_KEY` when asked. `SESSION_SECRET` is generated for you. Wait for the build, then open the URL Render shows.
4. **Check it:** open `/api/health` (should show `{"ok":true,"db":"up"}`), sign up, upload a small document.

Notes: Render's free tier spins down after 15 idle minutes and takes about a minute to wake; it has 512 MB RAM, so `render.yaml` sets one-at-a-time processing and a 12 MB upload limit. `TRUST_PROXY_HOPS` is `1` there: I could not verify how Render forwards client addresses, so the setting is the one that can't be spoofed with a fake header, at the cost of coarser per-IP limits. Any host that runs a Docker image and gives it a `PORT` will work the same way; the app needs `DATABASE_URL`, `GEMINI_API_KEY`, `SESSION_SECRET`, and `NODE_ENV=production`.

## Secrets

Nothing secret is in the repository; configuration comes from environment variables, validated at startup (`apps/api/src/env.ts`). `.env` is git-ignored. GitHub's push protection blocked one accidental commit of an API key during development; the key was removed before pushing.

## AI setup

See [`docs/AI-SETUP.md`](docs/AI-SETUP.md): the `CLAUDE.md` rules used, the main prompts, and places the AI was wrong and how each was caught.
