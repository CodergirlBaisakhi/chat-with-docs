import type { NextConfig } from "next";

const API_URL = process.env.API_URL ?? "http://localhost:4000";

const config: NextConfig = {
  // The browser only ever talks to this app. /api/* is forwarded to Express,
  // so the session cookie is first-party in dev and in production.
  async rewrites() {
    return [{ source: "/api/:path*", destination: `${API_URL}/:path*` }];
  },
  experimental: {
    // The proxy silently truncates bodies over 10 MB by default, which breaks large PDFs.
    // Slightly above the API's own 25 MB limit so the API returns the friendly error.
    proxyClientMaxBodySize: "26mb",
    // Processing happens after the upload returns, but give slow uploads room.
    proxyTimeout: 120_000,
  },
};

export default config;
