import fs from "node:fs";
import type { NextConfig } from "next";

if (process.env.VERCEL === "1" && !fs.existsSync("demo/demo.db")) {
  throw new Error("demo/demo.db is missing. Run `npm run demo:build` locally and commit it.");
}

// Next.js copies any file it thinks a route might read. Without this, the
// writer's own scripts in data/ would end up inside the build.
const PRIVATE_FILES = ["./data/*.db*", "./.env*"];

const nextConfig: NextConfig = {
  serverExternalPackages: ["better-sqlite3"],
  outputFileTracingExcludes: {
    "/*": PRIVATE_FILES,
    "/api/**": PRIVATE_FILES,
    "next-server": PRIVATE_FILES,
  },
  outputFileTracingIncludes: {
    "/api/**": ["./demo/demo.db", "./node_modules/better-sqlite3/prebuilds/linux-*.node"],
  },
  turbopack: {
    root: process.cwd(),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
