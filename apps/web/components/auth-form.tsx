"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { api, ApiError } from "@/lib/api";

const copy = {
  login: {
    title: "Sign in",
    lede: "Ask questions about your documents and check every answer against its source.",
    button: "Sign in",
    pending: "Signing in…",
    switchText: "New here?",
    switchLink: "Create an account",
    switchHref: "/signup",
  },
  signup: {
    title: "Create your account",
    lede: "Your documents stay private to your account. Nobody else can see them or anything taken from them.",
    button: "Create account",
    pending: "Creating account…",
    switchText: "Already have an account?",
    switchLink: "Sign in",
    switchHref: "/login",
  },
} as const;

export function AuthForm({ mode }: { mode: "login" | "signup" }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const t = copy[mode];

  async function onSubmit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = new FormData(e.currentTarget);
    setPending(true);
    setError(null);
    try {
      await api(`/auth/${mode}`, {
        method: "POST",
        body: JSON.stringify({ email: form.get("email"), password: form.get("password") }),
      });
      router.replace("/documents");
      router.refresh();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong. Try again.");
      setPending(false);
    }
  }

  return (
    <>
      <h1 className="text-3xl font-semibold tracking-tight">{t.title}</h1>
      <p className="mt-3 text-muted leading-relaxed">{t.lede}</p>

      <form onSubmit={onSubmit} className="mt-8 space-y-5" noValidate>
        <div>
          <label htmlFor="email" className="block text-sm font-medium">
            Email
          </label>
          <input
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            required
            className="mt-1.5 w-full rounded-md border border-rule bg-sheet px-3 py-2.5 text-base"
          />
        </div>
        <div>
          <label htmlFor="password" className="block text-sm font-medium">
            Password
          </label>
          <input
            id="password"
            name="password"
            type="password"
            autoComplete={mode === "login" ? "current-password" : "new-password"}
            minLength={8}
            required
            aria-describedby={mode === "signup" ? "password-hint" : undefined}
            className="mt-1.5 w-full rounded-md border border-rule bg-sheet px-3 py-2.5 text-base"
          />
          {mode === "signup" && (
            <p id="password-hint" className="mt-1.5 text-sm text-muted">
              At least 8 characters.
            </p>
          )}
        </div>

        {error && (
          <p role="alert" className="text-sm text-danger">
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={pending}
          className="w-full rounded-md bg-accent px-4 py-2.5 font-medium text-white hover:bg-accent-ink disabled:opacity-60"
        >
          {pending ? t.pending : t.button}
        </button>
      </form>

      <p className="mt-6 text-sm text-muted">
        {t.switchText}{" "}
        <Link href={t.switchHref} className="font-medium text-accent hover:underline">
          {t.switchLink}
        </Link>
      </p>
    </>
  );
}
