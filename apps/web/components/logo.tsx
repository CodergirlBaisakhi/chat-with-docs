import Link from "next/link";

/** The wordmark carries the product's one visual idea: a highlighter stroke. */
export function Logo({ href = "/chat" }: { href?: string }) {
  return (
    <Link href={href} className="relative inline-block font-semibold tracking-tight text-lg">
      <span aria-hidden className="absolute inset-x-[-3px] bottom-[3px] h-[0.55em] -skew-x-6 rounded-sm bg-mark" />
      <span className="relative">Cited</span>
    </Link>
  );
}
