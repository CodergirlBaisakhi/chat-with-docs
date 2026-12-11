"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { DocumentContent as Content } from "@/lib/types";
import { DocMarkdown } from "./doc-markdown";

function pages(start: number | null, end: number | null) {
  if (start === null) return null;
  return start === end ? `Page ${start}` : `Pages ${start}–${end}`;
}

export function DocumentContent({ id }: { id: string }) {
  const [data, setData] = useState<Content | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api<Content>(`/documents/${id}/content`)
      .then(setData)
      .catch((err) => setError(err instanceof ApiError ? err.message : "Couldn’t load this document."));
  }, [id]);

  if (error) return <p role="alert" className="text-danger">{error}</p>;
  if (!data) return <p className="text-muted">Loading…</p>;

  const { document: d, chunks } = data;
  return (
    <>
      <Link href="/chat" className="text-sm text-muted hover:text-ink">
        ← Back to your documents and chats
      </Link>
      <h1 className="mt-3 text-2xl font-semibold tracking-tight">{d.title}</h1>
      <p className="mt-2 text-muted">
        {[d.filename, d.pageCount ? `${d.pageCount} pages` : null, d.version ? `version ${d.version}` : null]
          .filter(Boolean)
          .join(", ")}
      </p>
      <p className="mt-4 max-w-prose text-sm text-muted leading-relaxed">
        This is exactly what was read from the file, split into the passages that answers are drawn from. If
        something important is missing or wrong here, answers about it will be too.
      </p>
      {d.warnings.length > 0 && (
        <ul className="mt-4 space-y-1 text-sm text-amber-700">
          {d.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}

      <ol className="mt-8 space-y-4">
        {chunks.map((c) => (
          <li key={c.index} className="rounded-lg border border-rule bg-sheet px-5 py-4">
            <p className="flex flex-wrap gap-x-3 text-xs font-medium uppercase tracking-wide text-muted">
              <span>Passage {c.index + 1}</span>
              {pages(c.pageStart, c.pageEnd) && <span>{pages(c.pageStart, c.pageEnd)}</span>}
              {c.heading && <span className="normal-case tracking-normal">{c.heading}</span>}
            </p>
            {c.extraction === "vision_unverified" && (
              <p className="mt-2 text-sm text-amber-700">
                Read from a scanned page by AI, with no text in the file to check against.
              </p>
            )}
            <DocMarkdown>{c.content}</DocMarkdown>
          </li>
        ))}
      </ol>
    </>
  );
}
