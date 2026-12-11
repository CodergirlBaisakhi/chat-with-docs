"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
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
      ? { tone: "warn", text: `Version ${d.latestVersion} failed: ${d.latestError ?? "unknown error"} Answers use version ${d.currentVersion}.` }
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

export function DocumentLibrary() {
  const [docs, setDocs] = useState<DocumentSummary[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const r = await api<{ documents: DocumentSummary[] }>("/documents");
      setDocs(r.documents);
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
      <UploadZone onUploaded={() => void load()} />

      {loadError && (
        <p role="alert" className="mt-6 text-sm text-danger">
          {loadError}
        </p>
      )}

      {docs && docs.length === 0 && (
        <p className="mt-10 text-center text-muted">No documents yet. Upload one to start asking questions.</p>
      )}

      {docs && docs.length > 0 && (
        <ul className="mt-8 divide-y divide-rule rounded-lg border border-rule bg-sheet">
          {docs.map((d) => {
            const s = status(d);
            const meta = [
              d.mimeType ? KIND[d.mimeType] ?? "File" : null,
              d.pageCount ? `${d.pageCount} ${d.pageCount === 1 ? "page" : "pages"}` : null,
              d.currentVersion ? `version ${d.currentVersion}` : null,
            ].filter(Boolean);
            return (
              <li key={d.id} className="px-5 py-4">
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
                    {s.tone === "busy" && (
                      <span className="mr-1.5 inline-block size-2 animate-pulse rounded-full bg-accent align-middle" />
                    )}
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
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
