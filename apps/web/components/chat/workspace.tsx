"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { ChatMessage, Citation, ConversationSummary, DocumentSummary } from "@/lib/types";
import { UploadZone } from "../upload-zone";
import { Composer } from "./composer";
import { DocumentsPanel } from "./documents-panel";
import { AssistantMessage, Thinking, UserMessage } from "./message";
import { FailedCard, ProcessingCard, ReadyCard, UploadingCard } from "./progress-cards";
import { Sidebar } from "./sidebar";
import { SourcePanel } from "./source-panel";

const EXAMPLES = [
  "What are the key dates and deadlines?",
  "What are the notice or cancellation terms?",
  "Are there any fees, penalties or limits?",
];

export function ChatWorkspace({ conversationId: initialId }: { conversationId?: string }) {
  const [conversationId, setConversationId] = useState<string | null>(initialId ?? null);
  const [title, setTitle] = useState<string | null>(null);
  const [conversations, setConversations] = useState<ConversationSummary[] | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [loadingThread, setLoadingThread] = useState(Boolean(initialId));
  const [notFound, setNotFound] = useState(false);
  const [allDocs, setAllDocs] = useState<DocumentSummary[] | null>(null);
  const [maxMb, setMaxMb] = useState(25);
  const [scope, setScope] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<{ messageId: string; citation: Citation } | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [confirmingChat, setConfirmingChat] = useState(false);
  const end = useRef<HTMLDivElement>(null);
  const [uploading, setUploading] = useState<string | null>(null);
  const [readyNotes, setReadyNotes] = useState<{ id: string; title: string; pages: number | null; newVersion: boolean }[]>([]);
  const [failedNotes, setFailedNotes] = useState<{ id: string; title: string; message: string }[]>([]);
  const wasProcessing = useRef<Map<string, DocumentSummary>>(new Map());

  const readyDocs = (allDocs ?? []).filter((d) => d.currentVersion !== null);
  const noDocs = allDocs !== null && allDocs.length === 0;
  const nothingReady = allDocs !== null && readyDocs.length === 0;

  const loadConversations = useCallback(() => {
    api<{ conversations: ConversationSummary[] }>("/conversations")
      .then((r) => setConversations(r.conversations))
      .catch(() => setConversations([]));
  }, []);

  const loadDocs = useCallback(() => {
    api<{ documents: DocumentSummary[]; maxUploadMb: number }>("/documents")
      .then((r) => {
        setAllDocs(r.documents);
        setMaxMb(r.maxUploadMb);
      })
      .catch(() => setAllDocs((d) => d ?? []));
  }, []);

  const loadThread = useCallback((id: string) => {
    return api<{ conversation: { title: string }; messages: ChatMessage[] }>(`/conversations/${id}`)
      .then((r) => {
        setMessages(r.messages);
        setTitle(r.conversation.title);
      })
      .catch(() => setNotFound(true))
      .finally(() => setLoadingThread(false));
  }, []);

  useEffect(() => {
    loadConversations();
    loadDocs();
  }, [loadConversations, loadDocs]);

  useEffect(() => {
    if (initialId) void loadThread(initialId);
  }, [initialId, loadThread]);

  // Watch documents change from "reading" to "ready" or "failed" so the main area can say so.
  useEffect(() => {
    if (!allDocs) return;
    const before = wasProcessing.current;
    const now = new Map<string, DocumentSummary>();
    for (const d of allDocs) {
      if (d.latestStatus === "processing") now.set(d.id, d);
      else if (before.has(d.id)) {
        const prev = before.get(d.id)!;
        if (d.latestStatus === "ready") {
          const note = { id: d.id, title: d.title, pages: d.pageCount, newVersion: prev.currentVersion !== null };
          setReadyNotes((n) => [...n.filter((x) => x.id !== d.id), note]);
          setTimeout(() => setReadyNotes((n) => n.filter((x) => x !== note)), 7000);
        } else if (d.latestStatus === "failed") {
          setFailedNotes((n) => [...n.filter((x) => x.id !== d.id), { id: d.id, title: d.title, message: d.latestError ?? "Something went wrong." }]);
        }
      }
    }
    // A deleted document simply disappears from `before`.
    wasProcessing.current = now;
  }, [allDocs]);

  // Keep the document list live while anything is being read.
  const processing = allDocs?.some((d) => d.latestStatus === "processing") ?? false;
  useEffect(() => {
    if (!processing) return;
    const t = setTimeout(loadDocs, 2500);
    return () => clearTimeout(t);
  }, [processing, allDocs, loadDocs]);

  // Drop search-scope choices for documents that no longer exist.
  useEffect(() => {
    if (allDocs) setScope((s) => (s.some((id) => !readyDocs.some((d) => d.id === id)) ? s.filter((id) => readyDocs.some((d) => d.id === id)) : s));
  }, [allDocs]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, pending]);

  // After a document is added, replaced or deleted: refresh the list, and the open chat
  // (answers that used a deleted document are blanked on the server).
  const documentsChanged = useCallback(() => {
    loadDocs();
    if (conversationId) void loadThread(conversationId);
    setSource(null);
  }, [loadDocs, loadThread, conversationId]);

  async function send(text = draft) {
    const question = text.trim();
    if (!question || pending || nothingReady) return;
    setPending(question);
    setDraft("");
    setError(null);
    try {
      const r = await api<{ conversation: { id: string; title: string }; messages: ChatMessage[] }>("/chat", {
        method: "POST",
        body: JSON.stringify({ question, conversationId: conversationId ?? undefined, documentIds: scope.length ? scope : undefined }),
      });
      setMessages((m) => [...m, ...r.messages]);
      if (!conversationId) {
        setConversationId(r.conversation.id);
        setTitle(r.conversation.title);
        window.history.replaceState(null, "", `/chat/${r.conversation.id}`);
      }
      loadConversations();
      // Re-read the saved chat so the screen always matches what is stored (quietly; a failure here changes nothing).
      void api<{ messages: ChatMessage[] }>(`/conversations/${r.conversation.id}`)
        .then((saved) => setMessages(saved.messages))
        .catch(() => undefined);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong. Try again.");
      setDraft(question); // give the question back so nothing is lost
    } finally {
      setPending(null);
    }
  }

  function newChat() {
    setConversationId(null);
    setTitle(null);
    setMessages([]);
    setSource(null);
    setError(null);
    setNotFound(false);
    setDrawer(false);
    setConfirmingChat(false);
    window.history.replaceState(null, "", "/chat");
  }

  async function deleteChat() {
    if (!conversationId) return;
    await api(`/conversations/${conversationId}`, { method: "DELETE" }).catch(() => undefined);
    newChat();
    loadConversations();
  }

  // Uploading can end a moment before the refreshed list arrives; hold the card briefly to avoid a flicker.
  const trackUploading = useCallback((name: string | null) => {
    if (name) setUploading(name);
    else setTimeout(() => setUploading(null), 700);
  }, []);

  // New documents live in the main area while being read, then move to the left panel when ready.
  const readingNow = (allDocs ?? []).filter((d) => d.latestStatus === "processing");
  const pendingNew = readingNow.filter((d) => d.currentVersion === null);
  const sidebarDocs = allDocs ? allDocs.filter((d) => !(d.latestStatus === "processing" && d.currentVersion === null)) : null;
  const hasProgress = Boolean(uploading) || readingNow.length > 0 || readyNotes.length > 0 || failedNotes.length > 0;

  const progressCards = hasProgress ? (
    <div className="mb-6 space-y-3">
      {uploading && <UploadingCard name={uploading} />}
      {readingNow.map((d) => (
        <ProcessingCard key={d.id} doc={d} />
      ))}
      {readyNotes.map((n) => (
        <ReadyCard key={n.id} title={n.title} pages={n.pages} newVersion={n.newVersion} />
      ))}
      {failedNotes.map((n) => (
        <FailedCard key={n.id} title={n.title} message={n.message} onDismiss={() => setFailedNotes((f) => f.filter((x) => x.id !== n.id))} />
      ))}
    </div>
  ) : null;

  const documentsNode = (
    <DocumentsPanel docs={sidebarDocs} maxMb={maxMb} pendingCount={pendingNew.length} onChanged={documentsChanged} onUploading={trackUploading} />
  );
  const empty = !loadingThread && messages.length === 0 && !pending && !notFound;

  return (
    <div className="flex h-[calc(100dvh-3.5rem)]">
      {/* Documents + chats: a column on desktop, a drawer on mobile */}
      <aside className="hidden w-80 shrink-0 border-r border-rule bg-sheet/60 md:block">
        <Sidebar documents={documentsNode} conversations={conversations} activeId={conversationId} onNew={newChat} />
      </aside>
      {drawer && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-ink/30" onClick={() => setDrawer(false)} aria-hidden />
          <div className="fade-up absolute inset-y-0 left-0 w-[88%] max-w-sm bg-sheet shadow-xl">
            <Sidebar documents={documentsNode} conversations={conversations} activeId={conversationId} onNew={newChat} onPick={() => setDrawer(false)} />
          </div>
        </div>
      )}

      <section className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-12 shrink-0 items-center gap-3 border-b border-rule px-4 sm:px-6">
          <button type="button" onClick={() => setDrawer(true)} className="rounded-md border border-rule px-2.5 py-1 text-sm md:hidden">
            Documents &amp; chats
          </button>
          <p className="hidden truncate text-sm font-medium md:block">{title ?? "New question"}</p>
          {conversationId &&
            (confirmingChat ? (
              <div className="ml-auto flex items-center gap-3 text-sm" role="alertdialog" aria-label="Delete this chat">
                <span className="text-muted">Delete this chat? This can’t be undone.</span>
                <button type="button" onClick={deleteChat} className="font-medium text-danger hover:underline">
                  Delete
                </button>
                <button type="button" onClick={() => setConfirmingChat(false)} className="text-muted hover:text-ink">
                  Cancel
                </button>
              </div>
            ) : (
              <button type="button" onClick={() => setConfirmingChat(true)} className="ml-auto text-sm text-muted hover:text-danger">
                Delete chat
              </button>
            ))}
        </div>

        <div className="flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6">
            {notFound && (
              <p className="text-muted">
                This chat doesn’t exist or was deleted.{" "}
                <button type="button" onClick={newChat} className="text-accent hover:underline">
                  Start a new one
                </button>
                .
              </p>
            )}

            {progressCards}

            {empty && noDocs && !uploading && (
              <div className="fade-up pt-4 sm:pt-12">
                <h1 className="text-center text-3xl font-semibold tracking-tight sm:text-4xl">Add a document to get started</h1>
                <p className="mx-auto mb-8 mt-3 max-w-md text-center leading-relaxed text-muted">
                  Then ask questions in plain language. Answers come only from your documents, and every claim links to the passage it came from.
                </p>
                <UploadZone onUploaded={documentsChanged} onUploading={trackUploading} maxMb={maxMb} />
                <p className="mt-3 text-center text-xs text-muted">Only you can see your documents. To read and search them, their text is sent to Google’s Gemini API.</p>
              </div>
            )}

            {empty && !noDocs && allDocs !== null && (
              <div className="fade-up pt-6 text-center sm:pt-14">
                <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">What do you need to know?</h1>
                <p className="mx-auto mt-3 max-w-md leading-relaxed text-muted">
                  Answers come only from your documents, and every claim links to the exact passage it came from.
                </p>
                {nothingReady ? (
                  <p className="mt-8 text-sm text-muted" aria-live="polite">
                    {processing ? "You can start asking as soon as it’s ready." : "None of your documents could be read. Check the panel on the left, or add another file."}
                  </p>
                ) : (
                  <div className="mt-8 flex flex-wrap justify-center gap-2">
                    {EXAMPLES.map((q) => (
                      <button key={q} type="button" onClick={() => void send(q)} className="rounded-full border border-rule bg-sheet px-4 py-2 text-sm hover:border-accent hover:text-accent">
                        {q}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {loadingThread && <p className="text-muted">Loading…</p>}

            <div className="space-y-7">
              {messages.map((m) =>
                m.role === "user" ? (
                  <UserMessage key={m.id} text={m.content} />
                ) : (
                  <AssistantMessage
                    key={m.id}
                    message={m}
                    activeMarker={source?.messageId === m.id ? source.citation.marker : null}
                    onOpen={(c) => setSource({ messageId: m.id, citation: c })}
                  />
                )
              )}
              {pending && (
                <>
                  <UserMessage text={pending} />
                  <Thinking />
                </>
              )}
            </div>
            <div ref={end} />
          </div>
        </div>

        <div className="shrink-0 px-4 pb-4 pt-2 sm:px-6">
          <div className="mx-auto w-full max-w-3xl">
            {error && (
              <p role="alert" className="mb-2 text-sm text-danger">
                {error}
              </p>
            )}
            {!noDocs && nothingReady && (
              <p className="mb-2 text-sm text-muted">You can ask once a document has been read.</p>
            )}
            <Composer
              value={draft}
              onChange={setDraft}
              onSend={() => void send()}
              disabled={Boolean(pending) || allDocs === null || nothingReady}
              docs={readyDocs}
              scope={scope}
              onScope={setScope}
            />
            <p className="mt-2 text-center text-xs text-muted">Enter to send, Shift+Enter for a new line. Always check important answers against the source.</p>
          </div>
        </div>
      </section>

      {source && <SourcePanel citation={source.citation} onClose={() => setSource(null)} />}
    </div>
  );
}
