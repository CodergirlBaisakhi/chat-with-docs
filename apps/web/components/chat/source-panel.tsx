"use client";

import Link from "next/link";
import { useEffect } from "react";
import { pagesLabel } from "@/lib/format";
import type { Citation } from "@/lib/types";
import { DocMarkdown } from "../doc-markdown";

export function SourcePanel({ citation, onClose }: { citation: Citation; onClose: () => void }) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const where = [pagesLabel(citation.pageStart, citation.pageEnd), citation.heading].filter(Boolean).join(" · ");

  return (
    <>
      {/* Mobile: dim the chat behind the sheet */}
      <div className="fixed inset-0 z-40 bg-ink/30 lg:hidden" onClick={onClose} aria-hidden />
      <aside
        aria-label="Source"
        className="fade-up fixed inset-x-0 bottom-0 z-50 max-h-[80dvh] overflow-y-auto rounded-t-2xl bg-sheet shadow-2xl lg:static lg:z-auto lg:max-h-none lg:w-[420px] lg:shrink-0 lg:rounded-none lg:border-l lg:border-rule lg:shadow-none"
      >
        <div className="sticky top-0 flex items-center gap-3 border-b border-rule bg-sheet px-5 py-3">
          <span className="inline-flex size-6 items-center justify-center rounded bg-mark text-xs font-semibold">
            {citation.marker}
          </span>
          <span className="text-sm font-medium">Source</span>
          <button type="button" onClick={onClose} className="ml-auto rounded px-2 py-1 text-sm text-muted hover:bg-paper hover:text-ink">
            Close
          </button>
        </div>

        <div className="px-5 py-5">
          <Link href={`/documents/${citation.documentId}`} className="font-semibold hover:text-accent hover:underline">
            {citation.documentTitle}
          </Link>
          {where && <p className="mt-1 text-sm text-muted">{where}</p>}

          {citation.extraction === "vision_unverified" && (
            <p className="mt-3 rounded-md bg-amber-50 px-3 py-2 text-sm text-amber-800">
              This passage was read from a scanned page by AI and couldn’t be checked against the file. Verify it in the
              original before relying on it.
            </p>
          )}

          {citation.quote ? (
            <figure className="mt-5">
              <figcaption className="text-xs font-medium uppercase tracking-wide text-muted">Supporting text</figcaption>
              <blockquote className="mt-2 font-serif text-[1.08rem] leading-[1.7]">
                <mark className="bg-mark/80 px-0.5 text-ink [box-decoration-break:clone]">{citation.quote}</mark>
              </blockquote>
            </figure>
          ) : (
            <p className="mt-5 text-sm text-muted">
              No exact quote could be confirmed for this source. Read the passage to check the answer.
            </p>
          )}

          <details className="mt-6 group" open={!citation.quote}>
            <summary className="cursor-pointer text-sm font-medium text-accent hover:underline">
              Full passage
            </summary>
            <div className="mt-3 rounded-lg border border-rule bg-paper/60 px-4 py-1">
              <DocMarkdown>{citation.content}</DocMarkdown>
            </div>
          </details>
        </div>
      </aside>
    </>
  );
}
