import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  poweredByHeader: false,
  reactStrictMode: true,
  // Workspace packages ship TypeScript source.
  transpilePackages: ["@agilesaas/*"],
  // Trace from the monorepo root so standalone output includes workspace packages.
  outputFileTracingRoot: path.join(here, "../.."),
  serverExternalPackages: ["pg", "@electric-sql/pglite"],
};

export default nextConfig;
