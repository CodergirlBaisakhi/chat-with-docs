"use client";

import type { DocumentSummary } from "@/lib/types";

function Spinner() {
  return <span aria-hidden className="spinner mt-0.5 size-5 shrink-0 rounded-full border-2 border-accent/25 border-t-accent" />;
}

function Bar({ fraction }: { fraction: number | null }) {
  return (
    <div className="mt-2.5 h-1.5 overflow-hidden rounded-full bg-rule" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={fraction === null ? undefined : Math.round(fraction * 100)}>
      {fraction === null ? (
        <div className="bar-indeterminate h-full w-1/3 rounded-full bg-accent" />
      ) : (
        <div className="h-full rounded-full bg-accent transition-[width] duration-500" style={{ width: `${Math.max(4, fraction * 100)}%` }} />
      )}
    </div>
  );
}

const base = "fade-up flex gap-3 rounded-xl border px-4 py-3.5";
const card = `${base} border-rule bg-sheet`;

export function UploadingCard({ name }: { name: string }) {
  return (
    <div className={card} aria-live="polite">
      <Spinner />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">Uploading {name}</p>
        <p className="text-sm text-muted">Sending the file to the server…</p>
        <Bar fraction={null} />
      </div>
    </div>
  );
}

export function ProcessingCard({ doc }: { doc: DocumentSummary }) {
  const total = doc.latestTotal;
  const done = doc.latestDone ?? 0;
  const isNewVersion = doc.currentVersion !== null;

  let text = "Starting…";
  let fraction: number | null = null;
  if (doc.latestStage === "reading") {
    if (total && total > 0) {
      text = `Reading pages: ${Math.min(done, total)} of ${total} done. Tables are checked against the file.`;
      fraction = Math.min(done, total) / total;
    } else {
      text = "Reading the file…";
    }
  } else if (doc.latestStage === "indexing") {
    text = "Almost there: building the search index…";
  }

  return (
    <div className={card} aria-live="polite">
      <Spinner />
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">
          {isNewVersion ? `Reading version ${doc.latestVersion} of ${doc.title}` : `Reading ${doc.title}`}
        </p>
        <p className="text-sm text-muted">{text}</p>
        {isNewVersion && <p className="text-sm text-muted">Until it’s ready, answers use version {doc.currentVersion}.</p>}
        <Bar fraction={fraction} />
      </div>
    </div>
  );
}

export function ReadyCard({ title, pages, newVersion }: { title: string; pages: number | null; newVersion: boolean }) {
  return (
    <div className={`${base} border-emerald-300 bg-emerald-50`} role="status">
      <svg viewBox="0 0 24 24" className="mt-0.5 size-5 shrink-0 text-emerald-700" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
        <path d="m5 12 5 5 9-10" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <div className="min-w-0">
        <p className="truncate font-medium text-emerald-900">
          {title} is ready{pages ? ` (${pages} ${pages === 1 ? "page" : "pages"})` : ""}
        </p>
        <p className="text-sm text-emerald-800">
          {newVersion ? "Answers now use the new version." : "It’s in your documents on the left. Ask your first question below."}
        </p>
      </div>
    </div>
  );
}

export function FailedCard({ title, message, onDismiss }: { title: string; message: string; onDismiss: () => void }) {
  return (
    <div className={`${base} border-danger/30 bg-danger/5`} role="alert">
      <svg viewBox="0 0 24 24" className="mt-0.5 size-5 shrink-0 text-danger" fill="none" stroke="currentColor" strokeWidth="2.5" aria-hidden>
        <path d="M12 8v5m0 3.5v.01M10.3 3.9 2.6 17.5A2 2 0 0 0 4.3 20.5h15.4a2 2 0 0 0 1.7-3L13.7 3.9a2 2 0 0 0-3.4 0Z" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
      <div className="min-w-0 flex-1">
        <p className="truncate font-medium">Couldn’t read {title}</p>
        <p className="text-sm text-muted">{message}</p>
      </div>
      <button type="button" onClick={onDismiss} className="h-fit rounded px-2 py-1 text-sm text-muted hover:bg-paper hover:text-ink">
        Dismiss
      </button>
    </div>
  );
}
