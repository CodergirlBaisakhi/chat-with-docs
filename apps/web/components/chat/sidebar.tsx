"use client";

import Link from "next/link";
import { timeAgo } from "@/lib/format";
import type { ConversationSummary } from "@/lib/types";

export function ChatList({
  conversations,
  activeId,
  onNew,
  onPick,
}: {
  conversations: ConversationSummary[] | null;
  activeId: string | null;
  onNew: () => void;
  onPick?: () => void;
}) {
  return (
    <div className="flex h-full flex-col">
      <div className="p-3">
        <button
          type="button"
          onClick={onNew}
          className="flex w-full items-center justify-center gap-2 rounded-lg border border-rule bg-sheet px-3 py-2 text-sm font-medium hover:border-accent hover:text-accent"
        >
          <span aria-hidden className="text-base leading-none">+</span> New question
        </button>
      </div>
      <p className="px-4 pb-1 pt-2 text-xs font-medium uppercase tracking-wide text-muted">Recent</p>
      <ul className="flex-1 overflow-y-auto px-2 pb-4">
        {conversations === null && <li className="px-2 py-2 text-sm text-muted">Loading…</li>}
        {conversations?.length === 0 && <li className="px-2 py-2 text-sm text-muted">Your questions will appear here.</li>}
        {conversations?.map((c) => (
          <li key={c.id}>
            <Link
              href={`/chat/${c.id}`}
              onClick={onPick}
              aria-current={c.id === activeId ? "page" : undefined}
              className={`block rounded-md px-2.5 py-2 text-sm ${
                c.id === activeId ? "bg-accent/10 text-ink" : "text-ink/85 hover:bg-paper"
              }`}
            >
              <span className="block truncate">{c.title}</span>
              <span className="block text-xs text-muted">{timeAgo(c.updatedAt)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
