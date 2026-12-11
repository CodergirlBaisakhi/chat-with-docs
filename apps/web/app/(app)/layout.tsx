import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/server-auth";
import { Logo } from "@/components/logo";
import { NavLink } from "@/components/nav-link";
import { SignOutButton } from "@/components/sign-out-button";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  return (
    <div className="min-h-dvh flex flex-col">
      <header className="sticky top-0 z-30 h-14 shrink-0 bg-sheet/95 backdrop-blur border-b border-rule">
        <div className="h-full px-4 sm:px-6 flex items-center gap-6 sm:gap-8">
          <Logo />
          <nav className="flex gap-5 sm:gap-6">
            <NavLink href="/chat">Ask</NavLink>
            <NavLink href="/documents">Documents</NavLink>
            <NavLink href="/account">Account</NavLink>
          </nav>
          <div className="ml-auto flex items-center gap-5">
            <span className="hidden md:inline text-sm text-muted">{user.email}</span>
            <SignOutButton />
          </div>
        </div>
      </header>
      <main className="flex-1 flex flex-col">{children}</main>
    </div>
  );
}
