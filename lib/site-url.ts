import { parsePlaywrightPublicEnvironment } from "../app/public-environment"

export const getSiteUrl = (): string | null => {
  const { siteUrl } = parsePlaywrightPublicEnvironment({
    NEXT_PUBLIC_PLAYWRIGHT_TEST: process.env["NEXT_PUBLIC_PLAYWRIGHT_TEST"],
    NEXT_PUBLIC_SITE_URL: process.env["NEXT_PUBLIC_SITE_URL"],
    NEXT_PUBLIC_TEST_ALLOW_HTTP_LOOPBACK: process.env["NEXT_PUBLIC_TEST_ALLOW_HTTP_LOOPBACK"],
  })
  if (siteUrl === null) return null
  const url = new URL(siteUrl)
  url.hash = ""
  url.search = ""
  if (!url.pathname.endsWith("/")) url.pathname += "/"
  return url.toString()
}

// Only production builds with a valid canonical URL may advertise indexable pages.
export const getIndexableSiteUrl = (): string | null =>
  process.env["NODE_ENV"] === "production" &&
  process.env["NEXT_PUBLIC_PLAYWRIGHT_TEST"] !== "1" &&
  (process.env["VERCEL_ENV"] ?? "production") === "production"
    ? getSiteUrl()
    : null
