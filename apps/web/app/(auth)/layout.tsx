import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/server-auth";
import { Logo } from "@/components/logo";

export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  if (await getCurrentUser()) redirect("/chat");

  return (
    <main className="min-h-dvh grid lg:grid-cols-[1fr_1.1fr]">
      <section className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">
          <div className="mb-10">
            <Logo href="/login" />
          </div>
          {children}
        </div>
      </section>

      {/* The product's promise, shown rather than told: an answer and the exact line it came from. */}
      <aside className="hidden lg:flex items-center justify-center bg-sheet border-l border-rule px-12">
        <figure className="max-w-md">
          <p className="text-sm text-muted">You asked</p>
          <p className="mt-1 text-xl font-medium">How much notice do I need to give if I resign?</p>

          <p className="mt-8 text-sm text-muted">Answer</p>
          <p className="mt-1 text-lg">
            Thirty days, in writing, to your line manager.
            <sup className="ml-0.5 text-accent font-semibold">1</sup>
          </p>

          <blockquote className="mt-8 border-l-2 border-accent pl-5 font-serif text-[1.075rem] leading-[1.7] text-ink/85">
            …An employee who wishes to resign must give{" "}
            <mark className="bg-mark text-ink px-0.5">no less than thirty (30) days’ written notice</mark> to
            their line manager. Notice periods may be shortened only by mutual agreement…
          </blockquote>
          <figcaption className="mt-3 pl-5 text-sm text-muted">
            <span className="text-accent font-semibold">1</span>&nbsp; Leave and Exit Policy, version 3, page 4
          </figcaption>
        </figure>
      </aside>
    </main>
  );
}
