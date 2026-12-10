"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  const active = usePathname().startsWith(href);
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={`text-sm py-1 border-b-2 ${active ? "border-accent text-ink font-medium" : "border-transparent text-muted hover:text-ink"}`}
    >
      {children}
    </Link>
  );
}
