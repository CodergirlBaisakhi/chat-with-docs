"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, ApiError } from "@/lib/api";

export function DeleteAccount() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [confirmText, setConfirmText] = useState("");

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const password = new FormData(e.currentTarget).get("password");
    setPending(true);
    setError(null);
    try {
      await api("/auth/me", { method: "DELETE", body: JSON.stringify({ password }) });
      router.replace("/signup");
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Couldn't delete the account. Try again.");
      setPending(false);
    }
  }

  return (
    <form onSubmit={onSubmit} className="mt-6 max-w-sm space-y-5">
      <div>
        <label htmlFor="confirm" className="block text-sm font-medium">
          Type <span className="font-semibold">delete my account</span> to confirm
        </label>
        <input
          id="confirm"
          value={confirmText}
          onChange={(e) => setConfirmText(e.target.value)}
          autoComplete="off"
          className="mt-1.5 w-full rounded-md border border-rule bg-sheet px-3 py-2.5"
        />
      </div>
      <div>
        <label htmlFor="del-password" className="block text-sm font-medium">
          Password
        </label>
        <input
          id="del-password"
          name="password"
          type="password"
          autoComplete="current-password"
          required
          className="mt-1.5 w-full rounded-md border border-rule bg-sheet px-3 py-2.5"
        />
      </div>
      {error && (
        <p role="alert" className="text-sm text-danger">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={pending || confirmText.trim().toLowerCase() !== "delete my account"}
        className="rounded-md bg-danger px-4 py-2.5 font-medium text-white disabled:opacity-40"
      >
        {pending ? "Deleting…" : "Delete account"}
      </button>
    </form>
  );
}
