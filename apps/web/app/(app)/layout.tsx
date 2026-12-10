import Link from "next/link";
import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/server-auth";
import { NavLink } from "@/components/nav-link";
import { SignOutButton } from "@/components/sign-out-button";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  return (
    <div className="min-h-dvh flex flex-col">
      <header className="bg-sheet border-b border-rule">
        <div className="mx-auto max-w-5xl px-6 h-14 flex items-center gap-8">
          <Link href="/documents" className="font-semibold tracking-tight">
            Cited
          </Link>
          <nav className="flex gap-6">
            <NavLink href="/documents">Documents</NavLink>
            <NavLink href="/account">Account</NavLink>
          </nav>
          <div className="ml-auto flex items-center gap-5">
            <span className="hidden sm:inline text-sm text-muted">{user.email}</span>
            <SignOutButton />
          </div>
        </div>
      </header>
      <main className="flex-1 mx-auto w-full max-w-5xl px-6 py-10">{children}</main>
    </div>
  );
}
