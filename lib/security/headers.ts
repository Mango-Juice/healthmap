import type { NextConfig } from "next"
import { allowsPlaywrightLoopback, isAllowedPublicUrl } from "../../app/public-environment"

const configuredOrigins = (development: boolean): readonly string[] =>
  [process.env["NEXT_PUBLIC_SUPABASE_URL"], process.env["NEXT_PUBLIC_POSTHOG_HOST"]].flatMap(
    (value) =>
      value && isAllowedPublicUrl(value, development && allowsPlaywrightLoopback(process.env))
        ? [new URL(value).origin]
        : [],
  )

export const contentSecurityPolicy = (): string => {
  const development = process.env["NODE_ENV"] === "development"
  // NAVER Maps loads its runtime over HTTP on a local development host.
  const developmentOrigins = (...origins: readonly string[]) => (development ? origins : [])
  const mapRuntime = developmentOrigins("http://oapi.map.naver.com", "http://nrbe.map.naver.net")
  const directives: Readonly<Record<string, readonly string[]>> = {
    "default-src": ["'self'"],
    "base-uri": ["'self'"],
    "object-src": ["'none'"],
    // Next injects inline styles at runtime; eval is restricted to Next development mode.
    "script-src": [
      "'self'",
      "'unsafe-inline'",
      ...developmentOrigins("'unsafe-eval'"),
      "https://oapi.map.naver.com",
      "https://nrbe.map.naver.net",
      "https://nrbe.pstatic.net",
      ...mapRuntime,
    ],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": [
      "'self'",
      "data:",
      "https://static.naver.net",
      "https://nrbe.map.naver.net",
      "https://nrbe.pstatic.net",
      "https://map.pstatic.net",
      "https://ssl.pstatic.net",
      ...developmentOrigins("http://static.naver.net", "http://nrbe.map.naver.net"),
    ],
    "connect-src": [
      "'self'",
      "https://oapi.map.naver.com",
      "https://nrbe.map.naver.net",
      "https://kr-col-ext.nelo.navercorp.com",
      ...mapRuntime,
      ...configuredOrigins(development),
    ],
    "font-src": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'self'"],
  }
  return Object.entries(directives)
    .map(([name, values]) => `${name} ${values.join(" ")}`)
    .join("; ")
}

export const securityHeaders: NonNullable<NextConfig["headers"]> = () => [
  {
    source: "/:path*",
    headers: [
      { key: "Content-Security-Policy", value: contentSecurityPolicy() },
      {
        key: "Permissions-Policy",
        value: "geolocation=(self), camera=(), microphone=(), payment=()",
      },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
    ],
  },
]
