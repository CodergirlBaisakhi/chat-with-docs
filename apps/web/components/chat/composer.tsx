"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import type { DocumentSummary } from "@/lib/types";

export function Composer({
  value,
  onChange,
  onSend,
  disabled,
  docs,
  scope,
  onScope,
}: {
  value: string;
  onChange: (v: string) => void;
  onSend: () => void;
  disabled: boolean;
  docs: DocumentSummary[];
  scope: string[];
  onScope: (ids: string[]) => void;
}) {
  const area = useRef<HTMLTextAreaElement>(null);
  const [open, setOpen] = useState(false);
  const picker = useRef<HTMLDivElement>(null);

  // Grow with the text, up to about 8 lines.
  useEffect(() => {
    const el = area.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 220)}px`;
  }, [value]);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (picker.current && !picker.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      if (!disabled && value.trim()) onSend();
    }
  }

  const scopeLabel =
    scope.length === 0
      ? `All documents (${docs.length})`
      : scope.length === 1
        ? docs.find((d) => d.id === scope[0])?.title ?? "1 document"
        : `${scope.length} documents`;

  return (
    <div className="rounded-2xl border border-rule bg-sheet shadow-sm focus-within:border-accent focus-within:ring-2 focus-within:ring-accent/15">
      <label htmlFor="question" className="sr-only">
        Your question
      </label>
      <textarea
        id="question"
        ref={area}
        rows={1}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        onKeyDown={onKey}
        placeholder="Ask a question about your documents…"
        className="block w-full resize-none bg-transparent px-4 pt-3.5 pb-2 text-base outline-none placeholder:text-muted/70 focus-visible:outline-none"
      />
      <div className="flex items-center gap-2 px-3 pb-3">
        <div ref={picker} className="relative min-w-0">
          <button
            type="button"
            onClick={() => setOpen((o) => !o)}
            aria-expanded={open}
            className="flex max-w-[16rem] items-center gap-1.5 truncate rounded-full border border-rule px-3 py-1 text-sm text-muted hover:border-accent hover:text-ink"
          >
            <span className="truncate">Search in: {scopeLabel}</span>
            <span aria-hidden>▾</span>
          </button>
          {open && (
            <div className="fade-up absolute bottom-full left-0 z-20 mb-2 w-72 rounded-xl border border-rule bg-sheet p-2 shadow-lg">
              <button
                type="button"
                onClick={() => {
                  onScope([]);
                  setOpen(false);
                }}
                className={`w-full rounded-md px-2.5 py-2 text-left text-sm hover:bg-paper ${scope.length === 0 ? "font-semibold" : ""}`}
              >
                All documents
              </button>
              <div className="my-1 border-t border-rule" />
              <ul className="max-h-64 overflow-y-auto">
                {docs.map((d) => (
                  <li key={d.id}>
                    <label className="flex cursor-pointer items-center gap-2.5 rounded-md px-2.5 py-2 text-sm hover:bg-paper">
                      <input
                        type="checkbox"
                        checked={scope.includes(d.id)}
                        onChange={(e) => onScope(e.target.checked ? [...scope, d.id] : scope.filter((x) => x !== d.id))}
                        className="accent-[var(--color-accent)]"
                      />
                      <span className="truncate">{d.title}</span>
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
        <button
          type="button"
          onClick={onSend}
          disabled={disabled || !value.trim()}
          aria-label="Send question"
          className="ml-auto inline-flex size-9 items-center justify-center rounded-full bg-accent text-white transition-colors hover:bg-accent-ink disabled:bg-rule disabled:text-muted"
        >
          <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
            <path d="M12 19V5M5 12l7-7 7 7" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </button>
      </div>
    </div>
  );
}
