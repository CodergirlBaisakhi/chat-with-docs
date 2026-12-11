import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/server-auth";
import { Logo } from "@/components/logo";
import { UserMenu } from "@/components/user-menu";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  return (
    <div className="min-h-dvh flex flex-col">
      <header className="sticky top-0 z-30 h-14 shrink-0 border-b border-rule bg-sheet/95 backdrop-blur">
        <div className="flex h-full items-center px-4 sm:px-6">
          <Logo />
          <div className="ml-auto">
            <UserMenu email={user.email} />
          </div>
        </div>
      </header>
      <main className="flex flex-1 flex-col">{children}</main>
    </div>
  );
}
