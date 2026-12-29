import type { NextConfig } from "next"
import { securityHeaders } from "./lib/security/headers"

const nextConfig = {
  headers: securityHeaders,
  distDir: process.env["PLAYWRIGHT_DIST_DIR"] ?? ".next",
  devIndicators: false,
  poweredByHeader: false,
  reactStrictMode: true,
  turbopack: {
    root: process.cwd(),
  },
} satisfies NextConfig

export default nextConfig
