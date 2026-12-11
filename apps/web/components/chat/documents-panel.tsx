"use client";

import Link from "next/link";
import { useRef, useState, type DragEvent } from "react";
import { api, ApiError } from "@/lib/api";
import type { DocumentSummary } from "@/lib/types";

const KIND: Record<string, string> = {
  "application/pdf": "PDF",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Word",
  "text/plain": "Text",
};

function line(d: DocumentSummary): { tone: "busy" | "ok" | "warn" | "error"; text: string } {
  if (d.latestStatus === "processing") {
    return { tone: "busy", text: d.currentVersion ? `Reading version ${d.latestVersion}… (version ${d.currentVersion} still answers)` : "Reading…" };
  }
  if (d.latestStatus === "failed") {
    return d.currentVersion
      ? { tone: "warn", text: `Version ${d.latestVersion} failed: ${d.latestError ?? "unknown error"} Version ${d.currentVersion} still answers.` }
      : { tone: "error", text: d.latestError ?? "Couldn’t read this file." };
  }
  const meta = [
    d.mimeType ? KIND[d.mimeType] ?? "File" : null,
    d.pageCount ? `${d.pageCount} ${d.pageCount === 1 ? "page" : "pages"}` : null,
    d.currentVersion && d.currentVersion > 1 ? `version ${d.currentVersion}` : null,
  ].filter(Boolean);
  return { tone: "ok", text: meta.join(" · ") || "Ready" };
}

const DOT = { busy: "bg-accent animate-pulse", ok: "bg-emerald-600", warn: "bg-amber-500", error: "bg-danger" };
const TEXT = { busy: "text-accent", ok: "text-muted", warn: "text-amber-700", error: "text-danger" };

function Row({ d, onChanged }: { d: DocumentSummary; onChanged: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<"upload" | "delete" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const s = line(d);
  const processing = d.latestStatus === "processing";

  async function uploadVersion(file: File) {
    setBusy("upload");
    setError(null);
    const form = new FormData();
    form.append("documentId", d.id);
    form.append("file", file);
    try {
      await api("/documents", { method: "POST", body: form });
      setOpen(false);
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Upload failed.");
    } finally {
      setBusy(null);
      if (input.current) input.current.value = "";
    }
  }

  async function remove() {
    setBusy("delete");
    setError(null);
    try {
      await api(`/documents/${d.id}`, { method: "DELETE" });
      onChanged();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn’t delete the document.");
      setBusy(null);
      setConfirming(false);
    }
  }

  return (
    <li className="px-3 py-2.5">
      <div className="flex items-start gap-2.5">
        <span aria-hidden className={`mt-[0.45rem] size-2 shrink-0 rounded-full ${DOT[s.tone]}`} />
        <div className="min-w-0 flex-1">
          {d.currentVersion ? (
            <Link href={`/documents/${d.id}`} title="See what was read from this document" className="block truncate text-sm font-medium hover:text-accent hover:underline">
              {d.title}
            </Link>
          ) : (
            <p className="truncate text-sm font-medium">{d.title}</p>
          )}
          <p className={`text-xs leading-snug ${TEXT[s.tone]}`} aria-live="polite">
            {s.text}
          </p>
          {d.latestStatus === "ready" &&
            d.warnings.map((w) => (
              <p key={w} className="mt-1 text-xs leading-snug text-amber-700">
                {w}
              </p>
            ))}
        </div>
        <button
          type="button"
          onClick={() => {
            setOpen((o) => !o);
            setConfirming(false);
          }}
          aria-expanded={open}
          aria-label={`Options for ${d.title}`}
          className="rounded px-1.5 text-lg leading-none text-muted hover:bg-paper hover:text-ink"
        >
          ⋯
        </button>
      </div>

      {open && !confirming && (
        <div className="fade-up ml-[1.125rem] mt-2 flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => input.current?.click()}
            disabled={processing || busy !== null}
            title={processing ? "Wait until the current version has been read" : undefined}
            className="rounded-md border border-rule bg-sheet px-2.5 py-1 text-xs hover:border-accent hover:text-accent disabled:opacity-50"
          >
            {busy === "upload" ? "Uploading…" : d.currentVersion ? "Upload new version" : "Try another file"}
          </button>
          <button type="button" onClick={() => setConfirming(true)} className="rounded-md border border-rule bg-sheet px-2.5 py-1 text-xs text-muted hover:border-danger hover:text-danger">
            Delete
          </button>
        </div>
      )}
      <input ref={input} type="file" accept=".pdf,.docx,.txt,.md" className="sr-only" aria-label={`New version of ${d.title}`} onChange={(e) => e.target.files?.[0] && void uploadVersion(e.target.files[0])} />

      {confirming && (
        <div role="alertdialog" aria-label={`Delete ${d.title}`} className="fade-up ml-[1.125rem] mt-2 rounded-lg border border-danger/30 bg-danger/5 p-3">
          <p className="text-xs leading-relaxed">
            Delete <span className="font-semibold">{d.title}</span> permanently? Its text and every answer that used it are removed. This can’t be undone.
          </p>
          <div className="mt-2.5 flex gap-2">
            <button type="button" onClick={() => void remove()} disabled={busy === "delete"} className="rounded-md bg-danger px-2.5 py-1 text-xs font-medium text-white disabled:opacity-60">
              {busy === "delete" ? "Deleting…" : "Delete"}
            </button>
            <button type="button" onClick={() => setConfirming(false)} disabled={busy === "delete"} className="rounded-md border border-rule bg-sheet px-2.5 py-1 text-xs">
              Keep it
            </button>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="ml-[1.125rem] mt-2 text-xs text-danger">
          {error}
        </p>
      )}
    </li>
  );
}

export function DocumentsPanel({
  docs,
  maxMb,
  pendingCount,
  onChanged,
  onUploading,
}: {
  docs: DocumentSummary[] | null;
  maxMb: number;
  /** Documents still being read for the first time: shown in the main area until they're ready. */
  pendingCount: number;
  onChanged: () => void;
  onUploading?: (name: string | null) => void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  const [errors, setErrors] = useState<string[]>([]);

  async function uploadFiles(files: File[]) {
    setErrors([]);
    const problems: string[] = [];
    for (const file of files) {
      setBusy(file.name);
      onUploading?.(file.name);
      const form = new FormData();
      form.append("file", file);
      try {
        await api("/documents", { method: "POST", body: form });
        onChanged();
      } catch (err) {
        problems.push(`${file.name}: ${err instanceof ApiError ? err.message : "Upload failed."}`);
      }
    }
    setBusy(null);
    onUploading?.(null);
    setErrors(problems);
    if (input.current) input.current.value = "";
  }

  function onDrop(e: DragEvent) {
    e.preventDefault();
    setDragging(false);
    const files = Array.from(e.dataTransfer.files);
    if (files.length) void uploadFiles(files);
  }

  return (
    <section
      aria-label="Documents"
      onDragOver={(e) => {
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={onDrop}
      className={dragging ? "bg-accent/5 outline-2 -outline-offset-2 outline-dashed outline-accent" : ""}
    >
      <div className="flex items-center gap-2 px-4 pb-1 pt-3">
        <h2 className="text-xs font-semibold uppercase tracking-wide text-muted">Your documents</h2>
        <button
          type="button"
          onClick={() => input.current?.click()}
          disabled={busy !== null}
          title={`PDF, Word, text or Markdown, up to ${maxMb} MB each. You can also drop files here.`}
          className="ml-auto rounded-md bg-accent px-2.5 py-1 text-xs font-medium text-white hover:bg-accent-ink disabled:opacity-60"
        >
          {busy ? "Uploading…" : "+ Add"}
        </button>
        <input ref={input} type="file" accept=".pdf,.docx,.txt,.md" multiple className="sr-only" aria-label="Add documents" onChange={(e) => e.target.files?.length && void uploadFiles(Array.from(e.target.files))} />
      </div>

      {errors.length > 0 && (
        <ul role="alert" className="space-y-1 px-4 pb-2 text-xs text-danger">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}

      {docs === null && <p className="px-4 py-2 text-sm text-muted">Loading…</p>}
      {docs?.length === 0 && (
        <p className="px-4 py-2 text-sm text-muted">
          {pendingCount > 0 ? "Your new document appears here once it’s been read." : "Nothing here yet. Add a PDF, Word or text file, or drop it on this panel."}
        </p>
      )}
      {docs && docs.length > 0 && (
        <ul className="divide-y divide-rule/70">
          {docs.map((d) => (
            <Row key={d.id} d={d} onChanged={onChanged} />
          ))}
        </ul>
      )}
    </section>
  );
}
