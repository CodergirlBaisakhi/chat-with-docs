"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { DocumentSummary } from "@/lib/types";
import { UploadZone } from "./upload-zone";

const KIND: Record<string, string> = {
  "application/pdf": "PDF",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "Word",
  "text/plain": "Text",
};

function status(d: DocumentSummary): { tone: "busy" | "ok" | "warn" | "error"; text: string } {
  if (d.latestStatus === "processing") {
    return d.currentVersion
      ? { tone: "busy", text: `Reading version ${d.latestVersion}. Until it’s ready, answers use version ${d.currentVersion}.` }
      : { tone: "busy", text: "Reading the document…" };
  }
  if (d.latestStatus === "failed") {
    return d.currentVersion
      ? { tone: "warn", text: `Version ${d.latestVersion} failed: ${d.latestError ?? "unknown error"} Answers still use version ${d.currentVersion}.` }
      : { tone: "error", text: d.latestError ?? "Processing failed." };
  }
  return { tone: "ok", text: "Ready" };
}

const TONE = {
  busy: "text-accent",
  ok: "text-emerald-700",
  warn: "text-amber-700",
  error: "text-danger",
};

function DocumentRow({ d, onChanged }: { d: DocumentSummary; onChanged: () => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState<"upload" | "delete" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const s = status(d);
  const processing = d.latestStatus === "processing";
  const meta = [
    d.mimeType ? KIND[d.mimeType] ?? "File" : null,
    d.pageCount ? `${d.pageCount} ${d.pageCount === 1 ? "page" : "pages"}` : null,
    d.currentVersion ? `version ${d.currentVersion}` : null,
  ].filter(Boolean);

  async function uploadVersion(file: File) {
    setBusy("upload");
    setError(null);
    const form = new FormData();
    form.append("documentId", d.id); // before the file, so it's known when the file arrives
    form.append("file", file);
    try {
      await api("/documents", { method: "POST", body: form });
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
    <li className="px-5 py-4">
      <div className="flex flex-wrap items-baseline gap-x-4 gap-y-1">
        {d.currentVersion ? (
          <Link href={`/documents/${d.id}`} className="font-medium hover:text-accent hover:underline">
            {d.title}
          </Link>
        ) : (
          <span className="font-medium">{d.title}</span>
        )}
        {meta.length > 0 && <span className="text-sm text-muted">{meta.join(", ")}</span>}
        <span className={`ml-auto text-sm ${TONE[s.tone]}`} aria-live="polite">
          {s.tone === "busy" && <span className="mr-1.5 inline-block size-2 animate-pulse rounded-full bg-accent align-middle" />}
          {s.text}
        </span>
      </div>

      {d.latestStatus === "ready" && d.warnings.length > 0 && (
        <ul className="mt-2 space-y-1 text-sm text-amber-700">
          {d.warnings.map((w) => (
            <li key={w}>{w}</li>
          ))}
        </ul>
      )}

      {confirming ? (
        <div role="alertdialog" aria-label={`Delete ${d.title}`} className="fade-up mt-3 rounded-lg border border-danger/30 bg-danger/5 px-4 py-3">
          <p className="text-sm">
            Delete <span className="font-semibold">{d.title}</span>? This permanently removes the document, the text read from it,
            and every answer in your chats that used it. It can’t be undone.
          </p>
          <div className="mt-3 flex gap-3">
            <button
              type="button"
              onClick={() => void remove()}
              disabled={busy === "delete"}
              className="rounded-md bg-danger px-3 py-1.5 text-sm font-medium text-white disabled:opacity-60"
            >
              {busy === "delete" ? "Deleting…" : "Delete permanently"}
            </button>
            <button type="button" onClick={() => setConfirming(false)} disabled={busy === "delete"} className="rounded-md border border-rule bg-sheet px-3 py-1.5 text-sm">
              Keep it
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => input.current?.click()}
            disabled={processing || busy !== null}
            title={processing ? "Wait until the current version has been read" : undefined}
            className="rounded-md border border-rule bg-sheet px-3 py-1.5 text-sm hover:border-accent hover:text-accent disabled:opacity-50 disabled:hover:border-rule disabled:hover:text-ink"
          >
            {busy === "upload" ? "Uploading…" : d.currentVersion ? "Upload a new version" : "Try another file"}
          </button>
          <button
            type="button"
            onClick={() => setConfirming(true)}
            disabled={busy !== null}
            className="rounded-md border border-rule bg-sheet px-3 py-1.5 text-sm text-muted hover:border-danger hover:text-danger"
          >
            Delete
          </button>
          <input
            ref={input}
            type="file"
            accept=".pdf,.docx,.txt,.md"
            className="sr-only"
            aria-label={`New version of ${d.title}`}
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void uploadVersion(f);
            }}
          />
        </div>
      )}
      {error && (
        <p role="alert" className="mt-2 text-sm text-danger">
          {error}
        </p>
      )}
    </li>
  );
}

export function DocumentLibrary() {
  const [docs, setDocs] = useState<DocumentSummary[] | null>(null);
  const [maxMb, setMaxMb] = useState(25);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api<{ documents: DocumentSummary[]; maxUploadMb: number }>("/documents");
      setDocs(r.documents);
      setMaxMb(r.maxUploadMb);
      setLoadError(null);
    } catch (err) {
      setLoadError(err instanceof ApiError ? err.message : "Couldn’t load your documents.");
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  // Poll while anything is processing.
  const processing = docs?.some((d) => d.latestStatus === "processing") ?? false;
  useEffect(() => {
    if (!processing) return;
    const t = setTimeout(() => void load(), 2500);
    return () => clearTimeout(t);
  }, [processing, docs, load]);

  return (
    <>
      <UploadZone onUploaded={() => void load()} maxMb={maxMb} />

      {loadError && (
        <p role="alert" className="mt-6 text-sm text-danger">
          {loadError}
        </p>
      )}

      {docs && docs.length === 0 && <p className="mt-10 text-center text-muted">No documents yet. Upload one to start asking questions.</p>}

      {docs && docs.length > 0 && (
        <ul className="mt-8 divide-y divide-rule rounded-lg border border-rule bg-sheet">
          {docs.map((d) => (
            <DocumentRow key={d.id} d={d} onChanged={() => void load()} />
          ))}
        </ul>
      )}
    </>
  );
}
