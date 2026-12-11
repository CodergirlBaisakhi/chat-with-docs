"use client";

import { useRef, useState, type DragEvent } from "react";
import { api, ApiError } from "@/lib/api";

const ACCEPT = ".pdf,.docx,.txt,.md";

export function UploadZone({ onUploaded, onUploading, maxMb }: { onUploaded: () => void; onUploading?: (name: string | null) => void; maxMb: number }) {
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
        onUploaded();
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
    <div>
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragging(true);
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={onDrop}
        className={`rounded-lg border-2 border-dashed px-6 py-10 text-center transition-colors ${
          dragging ? "border-accent bg-accent/5" : "border-rule bg-sheet"
        }`}
      >
        {busy ? (
          <p className="font-medium" aria-live="polite">
            Uploading {busy}…
          </p>
        ) : (
          <>
            <p className="font-medium">Drop files here, or</p>
            <button
              type="button"
              onClick={() => input.current?.click()}
              className="mt-3 rounded-md bg-accent px-4 py-2 font-medium text-white hover:bg-accent-ink"
            >
              Choose files
            </button>
            <p className="mt-3 text-sm text-muted">PDF, Word (.docx), text or Markdown. Up to {maxMb} MB each.</p>
          </>
        )}
        <input
          ref={input}
          type="file"
          accept={ACCEPT}
          multiple
          className="sr-only"
          onChange={(e) => {
            const files = Array.from(e.target.files ?? []);
            if (files.length) void uploadFiles(files);
          }}
        />
      </div>
      {errors.length > 0 && (
        <ul role="alert" className="mt-3 space-y-1 text-sm text-danger">
          {errors.map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      )}
    </div>
  );
}
