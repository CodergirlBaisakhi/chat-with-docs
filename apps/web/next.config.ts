import path from "node:path";
import type { NextConfig } from "next";

// Baked in at build time (rewrites are compiled into the build). In the single-container
// deployment the API always runs next to the web app on this address.
const API_URL = process.env.API_URL ?? "http://localhost:4000";

const config: NextConfig = {
  // A small self-contained server for Docker (copies only the files it needs).
  output: "standalone",
  outputFileTracingRoot: path.join(process.cwd(), "../.."),
  poweredByHeader: false,

  // The browser only ever talks to this app. /api/* is forwarded to Express,
  // so the session cookie is first-party in dev and in production.
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_URL}/:path*` }];
  },

  // Documents and chat used to be separate pages; old links land on the single workspace.
  async redirects() {
    return [
      { source: "/documents", destination: "/chat", permanent: false },
      { source: "/account", destination: "/chat", permanent: false },
    ];
  },

  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "Referrer-Policy", value: "same-origin" },
          { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },

  experimental: {
    // The proxy silently truncates bodies over 10 MB by default, which breaks large PDFs.
    // Slightly above the API's own limit so the API returns the friendly error.
    proxyClientMaxBodySize: "26mb",
    // Processing happens after the upload returns, but give slow uploads room.
    proxyTimeout: 120_000,
  },
};

export default config;
