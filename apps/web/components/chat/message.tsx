"use client";

import { pagesLabel } from "@/lib/format";
import type { ChatMessage, Citation } from "@/lib/types";
import { AnswerText } from "./answer-text";

export function UserMessage({ text }: { text: string }) {
  return (
    <div className="fade-up flex justify-end">
      <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-accent px-4 py-2.5 text-white">{text}</p>
    </div>
  );
}

export function Thinking() {
  return (
    <div className="fade-up flex items-center gap-3 text-muted" aria-live="polite">
      <span className="flex gap-1" aria-hidden>
        <span className="typing-dot size-1.5 rounded-full bg-accent" />
        <span className="typing-dot size-1.5 rounded-full bg-accent" />
        <span className="typing-dot size-1.5 rounded-full bg-accent" />
      </span>
      Searching your documents and checking sources…
    </div>
  );
}

export function AssistantMessage({
  message,
  activeMarker,
  onOpen,
}: {
  message: ChatMessage;
  activeMarker: number | null;
  onOpen: (c: Citation) => void;
}) {
  if (message.redacted) {
    return (
      <p className="fade-up rounded-lg border border-dashed border-rule px-4 py-3 text-sm text-muted">
        This answer was removed because a document it was based on was deleted.
      </p>
    );
  }

  if (message.status === "not_found") {
    return (
      <div className="fade-up flex gap-3 rounded-xl border border-rule bg-sheet px-4 py-3.5">
        <svg viewBox="0 0 24 24" className="mt-0.5 size-5 shrink-0 text-muted" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden>
          <circle cx="11" cy="11" r="7" />
          <path d="m20 20-3.5-3.5M8.5 11h5" strokeLinecap="round" />
        </svg>
        <div>
          <p className="font-medium">Not found in your documents</p>
          <p className="mt-1 text-sm text-muted">{message.content}</p>
        </div>
      </div>
    );
  }

  const markers = new Set([...message.content.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1])));
  const missing = [...markers].some((n) => !message.citations.some((c) => c.marker === n));

  return (
    <div className="fade-up">
      {message.stale && (
        <p className="mb-2 inline-block rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
          Based on an earlier version of a document. Ask again for an up-to-date answer.
        </p>
      )}
      {message.status === "partial" && (
        <p className="mb-2 inline-block rounded-full bg-amber-50 px-2.5 py-0.5 text-xs font-medium text-amber-800">
          Partly answered by your documents
        </p>
      )}
      <AnswerText text={message.content} citations={message.citations} onOpen={onOpen} />

      {message.citations.length > 0 && (
        <div className="mt-4">
          <p className="text-xs font-medium uppercase tracking-wide text-muted">Sources</p>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {message.citations.map((c) => (
              <li key={c.marker}>
                <button
                  type="button"
                  onClick={() => onOpen(c)}
                  className={`group h-full w-full rounded-lg border px-3 py-2.5 text-left transition-colors hover:border-accent ${
                    activeMarker === c.marker ? "border-accent bg-accent/5" : "border-rule bg-sheet"
                  }`}
                >
                  <span className="flex items-center gap-2 text-sm">
                    <span className="inline-flex size-5 shrink-0 items-center justify-center rounded bg-mark/70 text-[0.7rem] font-semibold">
                      {c.marker}
                    </span>
                    <span className="truncate font-medium">{c.documentTitle}</span>
                    {pagesLabel(c.pageStart, c.pageEnd) && (
                      <span className="ml-auto shrink-0 text-muted">{pagesLabel(c.pageStart, c.pageEnd)}</span>
                    )}
                  </span>
                  {c.quote && (
                    <span className="mt-1.5 line-clamp-2 font-serif text-[0.95rem] leading-snug text-ink/80">
                      “{c.quote}”
                    </span>
                  )}
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {missing && !message.stale && (
        <p className="mt-3 text-sm text-muted">
          Some sources for this answer are no longer available because a document was updated or deleted.
        </p>
      )}
    </div>
  );
}
