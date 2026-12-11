"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { DeleteAccount } from "./delete-account";

export function UserMenu({ email }: { email: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open && !deleting) return;
    const onDown = (e: MouseEvent) => {
      if (open && box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        setDeleting(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      window.removeEventListener("keydown", onKey);
    };
  }, [open, deleting]);

  async function signOut() {
    await api("/auth/logout", { method: "POST" }).catch(() => undefined);
    router.replace("/login");
    router.refresh();
  }

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Account menu"
        className="flex size-9 items-center justify-center rounded-full border border-rule bg-paper text-sm font-semibold uppercase hover:border-accent"
      >
        {email.charAt(0)}
      </button>
      {open && (
        <div role="menu" className="fade-up absolute right-0 top-11 z-50 w-64 rounded-xl border border-rule bg-sheet p-1.5 shadow-lg">
          <p className="truncate px-3 py-2 text-sm text-muted">{email}</p>
          <div className="my-1 border-t border-rule" />
          <button role="menuitem" type="button" onClick={() => void signOut()} className="w-full rounded-md px-3 py-2 text-left text-sm hover:bg-paper">
            Sign out
          </button>
          <button
            role="menuitem"
            type="button"
            onClick={() => {
              setOpen(false);
              setDeleting(true);
            }}
            className="w-full rounded-md px-3 py-2 text-left text-sm text-danger hover:bg-danger/5"
          >
            Delete account…
          </button>
        </div>
      )}

      {deleting && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-ink/40" onClick={() => setDeleting(false)} aria-hidden />
          <div role="dialog" aria-modal="true" aria-labelledby="del-title" className="fade-up relative w-full max-w-md rounded-2xl bg-sheet p-6 shadow-2xl">
            <h2 id="del-title" className="text-lg font-semibold">
              Delete your account
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-muted">
              This permanently deletes your account, every document you’ve added, everything read from them and all your chats. It can’t be undone.
            </p>
            <DeleteAccount />
            <button type="button" onClick={() => setDeleting(false)} className="mt-3 text-sm text-muted hover:text-ink">
              Cancel
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
