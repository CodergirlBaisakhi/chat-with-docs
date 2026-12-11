"use client";

import Link from "next/link";
import { useCallback, useEffect, useRef, useState } from "react";
import { api, ApiError } from "@/lib/api";
import type { ChatMessage, Citation, ConversationSummary, DocumentSummary } from "@/lib/types";
import { Composer } from "./composer";
import { AssistantMessage, Thinking, UserMessage } from "./message";
import { ChatList } from "./sidebar";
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
  const [docs, setDocs] = useState<DocumentSummary[] | null>(null);
  const [scope, setScope] = useState<string[]>([]);
  const [draft, setDraft] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [source, setSource] = useState<{ messageId: string; citation: Citation } | null>(null);
  const [drawer, setDrawer] = useState(false);
  const end = useRef<HTMLDivElement>(null);

  const loadConversations = useCallback(() => {
    api<{ conversations: ConversationSummary[] }>("/conversations")
      .then((r) => setConversations(r.conversations))
      .catch(() => setConversations([]));
  }, []);

  useEffect(() => {
    loadConversations();
    api<{ documents: DocumentSummary[] }>("/documents")
      .then((r) => setDocs(r.documents.filter((d) => d.currentVersion !== null)))
      .catch(() => setDocs([]));
  }, [loadConversations]);

  useEffect(() => {
    if (!initialId) return;
    api<{ conversation: { title: string }; messages: ChatMessage[] }>(`/conversations/${initialId}`)
      .then((r) => {
        setMessages(r.messages);
        setTitle(r.conversation.title);
      })
      .catch(() => setNotFound(true))
      .finally(() => setLoadingThread(false));
  }, [initialId]);

  useEffect(() => {
    end.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages.length, pending]);

  async function send(text = draft) {
    const question = text.trim();
    if (!question || pending) return;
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
    window.history.replaceState(null, "", "/chat");
  }

  async function deleteChat() {
    if (!conversationId || !window.confirm("Delete this conversation? This can’t be undone.")) return;
    await api(`/conversations/${conversationId}`, { method: "DELETE" }).catch(() => undefined);
    newChat();
    loadConversations();
  }

  const empty = !loadingThread && messages.length === 0 && !pending;
  const noDocs = docs !== null && docs.length === 0;

  return (
    <div className="flex h-[calc(100dvh-3.5rem)]">
      {/* Conversation list: column on desktop, drawer on mobile */}
      <aside className="hidden w-64 shrink-0 border-r border-rule bg-sheet/60 md:block">
        <ChatList conversations={conversations} activeId={conversationId} onNew={newChat} />
      </aside>
      {drawer && (
        <div className="fixed inset-0 z-40 md:hidden">
          <div className="absolute inset-0 bg-ink/30" onClick={() => setDrawer(false)} aria-hidden />
          <div className="fade-up absolute inset-y-0 left-0 w-72 bg-sheet shadow-xl">
            <ChatList conversations={conversations} activeId={conversationId} onNew={newChat} onPick={() => setDrawer(false)} />
          </div>
        </div>
      )}

      <section className="flex min-w-0 flex-1 flex-col">
        <div className="flex h-12 shrink-0 items-center gap-3 border-b border-rule px-4 sm:px-6">
          <button type="button" onClick={() => setDrawer(true)} className="rounded-md border border-rule px-2.5 py-1 text-sm md:hidden">
            Chats
          </button>
          <p className="truncate text-sm font-medium">{title ?? "New question"}</p>
          {conversationId && (
            <button type="button" onClick={deleteChat} className="ml-auto text-sm text-muted hover:text-danger">
              Delete chat
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto">
          <div className="mx-auto w-full max-w-3xl px-4 sm:px-6 py-8">
            {notFound && (
              <p className="text-muted">
                This chat doesn’t exist or was deleted.{" "}
                <button type="button" onClick={newChat} className="text-accent hover:underline">
                  Start a new one
                </button>
                .
              </p>
            )}

            {empty && !notFound && (
              <div className="fade-up pt-6 sm:pt-14 text-center">
                <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight">What do you need to know?</h1>
                <p className="mx-auto mt-3 max-w-md text-muted leading-relaxed">
                  Answers come only from your documents, and every claim links to the exact passage it came from.
                </p>
                {noDocs ? (
                  <div className="mt-8">
                    <Link href="/documents" className="inline-block rounded-md bg-accent px-4 py-2.5 font-medium text-white hover:bg-accent-ink">
                      Upload your first document
                    </Link>
                  </div>
                ) : (
                  <div className="mt-8 flex flex-wrap justify-center gap-2">
                    {EXAMPLES.map((q) => (
                      <button
                        key={q}
                        type="button"
                        onClick={() => void send(q)}
                        disabled={!docs}
                        className="rounded-full border border-rule bg-sheet px-4 py-2 text-sm hover:border-accent hover:text-accent"
                      >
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

        <div className="shrink-0 px-4 sm:px-6 pb-4 pt-2">
          <div className="mx-auto w-full max-w-3xl">
            {error && (
              <p role="alert" className="mb-2 text-sm text-danger">
                {error}
              </p>
            )}
            <Composer
              value={draft}
              onChange={setDraft}
              onSend={() => void send()}
              disabled={Boolean(pending) || noDocs}
              docs={docs ?? []}
              scope={scope}
              onScope={setScope}
            />
            <p className="mt-2 text-center text-xs text-muted">
              Enter to send, Shift+Enter for a new line. Always check important answers against the source.
            </p>
          </div>
        </div>
      </section>

      {source && <SourcePanel citation={source.citation} onClose={() => setSource(null)} />}
    </div>
  );
}
