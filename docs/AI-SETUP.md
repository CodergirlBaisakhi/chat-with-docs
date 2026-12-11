# AI setup

## Tools

Claude (chat, with a shell and file tools) wrote the code step by step; I reviewed and ran each step on my machine. Work was committed step by step.

## Standing rules: `CLAUDE.md`

The repository's [`CLAUDE.md`](../CLAUDE.md) holds the rules the assistant worked under: tenant isolation on every query, retrieval reads only current versions, grounded answers only, document text is untrusted, deletion is real, no secrets in code, never log document content, never weaken the answer checks. They were written *before* the features, so the code is held to them rather than the rules being written to match the code.

## Main prompts

> _Replace this section with the prompts you actually typed, in order. These are the prompts that shaped the project:_

1. The take-home brief pasted in full, with: "we have to develop this app… let's start implementing this step by step."
2. "I don't have any OpenAI key, you should plan." (led to choosing Gemini behind a provider interface).
3. "Build the frontend now" (so every later feature is testable in a browser).
4. "Let's do the chat part and make sure the frontend looks user friendly and a little attractive."
5. "Do step 7 and step 8, do the deployment… deploy it on a free website."

The prompts *inside the product* (what the model is told when it reads PDFs and answers questions) are in code, where they can be reviewed and tested:

- Answering and citation rules: `apps/api/src/chat/answer.ts` (`ANSWER_PROMPT`)
- PDF transcription rules: `apps/api/src/ingest/extract-pdf.ts` (`TRANSCRIBE_PROMPT`)

## Where the AI was wrong, and how I caught it

Pick one for the submission; the first is the strongest.

### 1. Deleting a document left its answers behind (caught by a test on a real database)

**What the AI built.** Deletion that blanked every answer citing the deleted document, found through the `message_citations` table. A reasonable design, and it worked in the simple case.

**What was wrong.** When a document had been *replaced by a newer version* and then deleted, the old answers survived with their text, including a fee amount from the deleted contract. Replacing a version deletes the old passages, and the foreign key `ON DELETE CASCADE` silently deleted the links from old answers to those passages. By the time the document was deleted there was nothing left to find those answers by.

**How I caught it.** I wrote the deletion test so it deliberately combined the two features (answer from v1, upload v2, delete the document, then check the database directly for the answer text). It failed on the first run. The fix (migration `006`) keeps each citation tied to the *document* even after its passage is gone, clears the old quote, and the test now asserts that link exists.

**Lesson.** The AI reasoned about each feature correctly in isolation. The bug lived in the interaction between two of them, and only a test that combined them against real Postgres could show it.

### 2. A "citation check" that let a wrong number through

The first version of the answer verifier checked that source numbers existed and quotes were verbatim. Testing it with a fake model response saying "Sixty days [1]" against a source saying thirty showed the answer surviving with its quote simply dropped. I added the rule that at least one citation must have a verified quote, plus a check that every number in the answer appears in a cited source. Both are now tests in `apps/api/test/answer-checks.test.ts`.

### 3. The AI assumed uploads pass through the Next.js proxy unchanged

Sending a 20 MB file through the `/api` proxy returned an "Internal Server Error": Next silently cuts proxied request bodies at 10 MB. Found by testing a large upload instead of trusting the design; fixed with `proxyClientMaxBodySize`.

### 4. The AI assumed the proxy forwards the visitor's IP address

Rate limits are keyed on IP. Echoing the headers Next sends to the API showed it adds none, so every visitor would have looked like `127.0.0.1` and shared one limit. Fix: a per-account login limit that doesn't depend on IPs, a generous per-IP limit as a coarse brake, and a configurable proxy setting. Documented as a risk because Render's exact behaviour isn't documented.

### Also verified, not assumed

I broke the privacy filter on purpose to check the isolation test would notice. My first attempt *didn't* fail the test, because search has a second user filter when fetching the final passages (defence in depth). Removing both made the test fail with the second user receiving the first user's answer. So the test bites.
