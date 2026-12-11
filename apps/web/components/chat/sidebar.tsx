"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { timeAgo } from "@/lib/format";
import type { ConversationSummary } from "@/lib/types";

/** Left panel: documents on top, past chats below. */
export function Sidebar({
  documents,
  conversations,
  activeId,
  onNew,
  onPick,
}: {
  documents: ReactNode;
  conversations: ConversationSummary[] | null;
  activeId: string | null;
  onNew: () => void;
  onPick?: () => void;
}) {
  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="max-h-[52%] shrink-0 overflow-y-auto border-b border-rule">{documents}</div>

      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex items-center gap-2 px-4 pb-1 pt-3">
          <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">Chats</h2>
          <button type="button" onClick={onNew} className="ml-auto rounded-md border border-rule bg-sheet px-2.5 py-1 text-xs font-medium hover:border-accent hover:text-accent">
            + New
          </button>
        </div>
        <ul className="flex-1 overflow-y-auto px-2 pb-4">
          {conversations === null && <li className="px-2 py-2 text-sm text-muted">Loading…</li>}
          {conversations?.length === 0 && <li className="px-2 py-2 text-sm text-muted">Your questions will appear here.</li>}
          {conversations?.map((c) => (
            <li key={c.id}>
              <Link
                href={`/chat/${c.id}`}
                onClick={onPick}
                aria-current={c.id === activeId ? "page" : undefined}
                className={`block rounded-md px-2.5 py-2 text-sm ${c.id === activeId ? "bg-accent/10 text-ink" : "text-ink/85 hover:bg-paper"}`}
              >
                <span className="block truncate">{c.title}</span>
                <span className="block text-xs text-muted">{timeAgo(c.updatedAt)}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
