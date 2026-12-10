import type { Metadata } from "next";
// Self-hosted from npm: no request to Google Fonts at build or run time.
// Public Sans for the interface, Newsreader for anything quoted from a document.
import "@fontsource-variable/public-sans";
import "@fontsource-variable/newsreader";
import "./globals.css";

export const metadata: Metadata = {
  title: "Cited",
  description: "Ask questions about your documents and see exactly where each answer came from.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
