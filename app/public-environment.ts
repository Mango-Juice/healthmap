type PublicEnvironment = Readonly<Record<string, string | undefined>>

const isLoopbackHostname = (hostname: string): boolean =>
  hostname === "localhost" || hostname === "::1" || /^127(?:[.]\d{1,3}){3}$/.test(hostname)

export const isAllowedPublicUrl = (value: string, allowHttpLoopback: boolean): boolean => {
  const url = URL.parse(value)
  if (url === null || url.username || url.password || !url.hostname) return false
  return (
    url.protocol === "https:" ||
    (allowHttpLoopback && url.protocol === "http:" && isLoopbackHostname(url.hostname))
  )
}

export const parsePublicEnvironment = (
  environment: PublicEnvironment,
  allowHttpLoopback = false,
) => {
  const invalid: string[] = []
  const read = (name: string): string | null => environment[name]?.trim() || null
  const readUrl = (name: string): string | null => {
    const value = read(name)
    if (value === null || isAllowedPublicUrl(value, allowHttpLoopback)) return value
    invalid.push(name)
    return null
  }
  const readEndpoint = (keyName: string, urlName: string) => {
    const key = read(keyName)
    const url = key === null ? null : readUrl(urlName)
    return key === null || url === null ? null : { key, url }
  }
  return {
    catalog: readEndpoint("NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY", "NEXT_PUBLIC_SUPABASE_URL"),
    analytics: readEndpoint("NEXT_PUBLIC_POSTHOG_KEY", "NEXT_PUBLIC_POSTHOG_HOST"),
    siteUrl: readUrl("NEXT_PUBLIC_SITE_URL"),
    invalid,
  }
}

/** Only local development with an explicit opt-in may read a loopback database. */
export const parseCatalogEnvironment = (environment: PublicEnvironment) =>
  parsePublicEnvironment(
    environment,
    environment["NODE_ENV"] === "development" &&
      environment["HEALTHMAP_ALLOW_LOCAL_DISCOVERY"] === "1",
  )

export const allowsPlaywrightLoopback = (environment: PublicEnvironment): boolean =>
  environment["NEXT_PUBLIC_PLAYWRIGHT_TEST"] === "1" &&
  environment["NEXT_PUBLIC_TEST_ALLOW_HTTP_LOOPBACK"] === "1"

/** Only the browser tests may use a loopback site or analytics address. */
export const parseSiteEnvironment = (environment: PublicEnvironment) =>
  parsePublicEnvironment(environment, allowsPlaywrightLoopback(environment))
