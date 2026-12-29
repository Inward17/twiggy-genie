import type { NextConfig } from "next";

const backend = process.env.BACKEND_URL ?? "http://127.0.0.1:8000";

const nextConfig: NextConfig = {
  devIndicators: false, // the development badge covers the Home tab
  turbopack: {
    rules: { "*.css": { loaders: ["@tailwindcss/turbopack"], as: "*.css" } },
  },
  headers: async () => [{ source: "/dishes/:file", headers: [{ key: "Cache-Control", value: "public, max-age=604800" }] }],
  // One public address for the app, the API and the MCP server, so the session cookie stays first-party.
  rewrites: async () => [
    { source: "/api/:path*", destination: `${backend}/api/:path*` },
    { source: "/mcp", destination: `${backend}/mcp` },
  ],
};

export default nextConfig;
