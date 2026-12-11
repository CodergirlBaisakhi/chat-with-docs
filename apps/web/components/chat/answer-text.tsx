"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";
import type { Citation } from "@/lib/types";

/** Renders the model's Markdown answer, turning [n] markers into clickable source chips. */
export function AnswerText({
  text,
  citations,
  onOpen,
}: {
  text: string;
  citations: Citation[];
  onOpen: (c: Citation) => void;
}) {
  const withLinks = text.replace(/\[(\d+)\](?!\()/g, "[$1](#cite-$1)");
  return (
    <div className="leading-relaxed [&_p]:my-2.5 [&_ul]:my-2.5 [&_ul]:list-disc [&_ul]:pl-5 [&_ol]:my-2.5 [&_ol]:list-decimal [&_ol]:pl-5 [&_li]:my-1 [&_strong]:font-semibold">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          a: ({ href, children }) => {
            const m = href?.match(/^#cite-(\d+)$/);
            if (!m) return <span>{children}</span>; // never render links from model output
            const c = citations.find((x) => x.marker === Number(m[1]));
            return (
              <button
                type="button"
                disabled={!c}
                onClick={() => c && onOpen(c)}
                title={c ? `${c.documentTitle}` : "This source is no longer available"}
                className="mx-0.5 inline-flex h-[1.35em] min-w-[1.35em] -translate-y-[0.1em] items-center justify-center rounded px-1 align-middle text-[0.72rem] font-semibold bg-mark/70 text-ink hover:bg-mark disabled:bg-rule disabled:text-muted"
              >
                {m[1]}
              </button>
            );
          },
          img: () => null,
        }}
      >
        {withLinks}
      </ReactMarkdown>
    </div>
  );
}
